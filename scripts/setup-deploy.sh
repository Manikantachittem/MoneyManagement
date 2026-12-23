#!/usr/bin/env bash
# Creates the dev and qa test projects, and lets the Deploy workflow publish to them and to production
# without a key to store. Run it once in Google Cloud Shell as the owner of the production project.
# It is safe to run again: it skips what is already there.
set -euo pipefail

PRODUCTION=moneymanagement-233c1
PRODUCTION_NUMBER=327779918178
TEST_PROJECTS=("$PRODUCTION-dev" "$PRODUCTION-qa") # The same names as in .firebaserc.
REPOSITORY_ID=1482470997 # Manikantachittem/MoneyManagement. Unlike the name, nobody else can ever take it over.
POOL=github
PROVIDER=moneymanagement

# Only runs started by hand in this repository are let in, and only main may reach production.
MAPPING='google.subject=assertion.sub,attribute.environment=assertion.environment'
CONDITION="assertion.repository_id == '$REPOSITORY_ID' && assertion.event_name == 'workflow_dispatch' && (assertion.environment != 'production' || assertion.ref == 'refs/heads/main')"

export CLOUDSDK_CORE_DISABLE_PROMPTS=1
todo=()

# New projects and accounts can take a little while to be recognised everywhere.
retry() {
  local try
  for try in 1 2 3 4 5 6; do
    if "$@" > /dev/null; then return 0; fi
    echo "  Not ready yet, trying again ($try of 6)..."
    sleep 10
  done
  echo "This step kept failing: $*" >&2
  return 1
}

# api PROJECT METHOD URL [JSON]
api() {
  curl -sS --fail-with-body -X "$2" "$3" -H "Authorization: Bearer $(gcloud auth print-access-token)" \
    -H "x-goog-user-project: $1" -H 'Content-Type: application/json' ${4:+-d "$4"}
}

enable_services() {
  retry gcloud services enable --project="$1" iam.googleapis.com iamcredentials.googleapis.com sts.googleapis.com \
    cloudresourcemanager.googleapis.com serviceusage.googleapis.com firebase.googleapis.com \
    firebasehosting.googleapis.com firebaserules.googleapis.com firestore.googleapis.com identitytoolkit.googleapis.com
}

firebase=https://firebase.googleapis.com/v1beta1
has_firebase() { api "$1" GET "$firebase/projects/$1" 2> /dev/null | jq -e .projectId; }
has_app() { api "$1" GET "$firebase/projects/$1/webApps" 2> /dev/null | jq -e '.apps | length > 0'; }

create_test_project() {
  local project=$1 location
  echo "Test project $project"
  if ! gcloud projects describe "$project" > /dev/null 2>&1; then
    gcloud projects create "$project" --name="My money ${project##*-}"
  fi
  enable_services "$project"

  if ! has_firebase "$project" > /dev/null; then
    if ! api "$project" POST "$firebase/projects/$project:addFirebase" '{}' > /dev/null || ! retry has_firebase "$project"; then
      echo "Couldn't add Firebase to $project. Add it at https://console.firebase.google.com (Create a project > Add Firebase to Google Cloud project), then run this again." >&2
      exit 1
    fi
  fi
  if ! has_app "$project" > /dev/null; then
    api "$project" POST "$firebase/projects/$project/webApps" '{"displayName":"My money"}' > /dev/null
    retry has_app "$project"
  fi
  if ! api "$project" GET "https://firebasehosting.googleapis.com/v1beta1/projects/$project/sites" | jq -e '.sites | length > 0' > /dev/null; then
    api "$project" POST "https://firebasehosting.googleapis.com/v1beta1/projects/$project/sites?siteId=$project" '{}' > /dev/null ||
      todo+=("Turn on Hosting: https://console.firebase.google.com/project/$project/hosting")
  fi
  if ! gcloud firestore databases describe --database='(default)' --project="$project" > /dev/null 2>&1; then
    location=$(gcloud firestore databases describe --database='(default)' --project="$PRODUCTION" --format='value(locationId)')
    gcloud firestore databases create --database='(default)' --location="$location" --project="$project" > /dev/null ||
      todo+=("Create the database, in production mode, in $location: https://console.firebase.google.com/project/$project/firestore")
  fi
  todo+=("Turn on Email/Password and Google sign-in: https://console.firebase.google.com/project/$project/authentication/providers")
}

# allow_deploys PROJECT ENVIRONMENT
allow_deploys() {
  local project=$1 environment=$2 account="github-deploy@$1.iam.gserviceaccount.com" role
  echo "Letting GitHub deploy to $environment"
  gcloud iam service-accounts describe "$account" --project="$project" > /dev/null 2>&1 ||
    gcloud iam service-accounts create github-deploy --display-name="GitHub deploy" --project="$project"
  # Enough to publish the site and the database rules, and nothing else.
  for role in roles/firebasehosting.admin roles/firebaserules.admin roles/serviceusage.serviceUsageConsumer; do
    retry gcloud projects add-iam-policy-binding "$project" --member="serviceAccount:$account" --role="$role" --condition=None
  done
  retry gcloud iam service-accounts add-iam-policy-binding "$account" --project="$project" \
    --role=roles/iam.workloadIdentityUser \
    --member="principalSet://iam.googleapis.com/projects/$PRODUCTION_NUMBER/locations/global/workloadIdentityPools/$POOL/attribute.environment/$environment"
}

echo "Trusting this GitHub repository"
enable_services "$PRODUCTION"
if ! gcloud iam workload-identity-pools describe "$POOL" --location=global --project="$PRODUCTION" > /dev/null 2>&1; then
  gcloud iam workload-identity-pools create "$POOL" --location=global --project="$PRODUCTION" --display-name="GitHub"
fi
action=create-oidc
if gcloud iam workload-identity-pools providers describe "$PROVIDER" \
  --location=global --workload-identity-pool="$POOL" --project="$PRODUCTION" > /dev/null 2>&1; then
  action=update-oidc
fi
retry gcloud iam workload-identity-pools providers "$action" "$PROVIDER" \
  --location=global --workload-identity-pool="$POOL" --project="$PRODUCTION" \
  --issuer-uri="https://token.actions.githubusercontent.com" \
  --attribute-mapping="$MAPPING" --attribute-condition="$CONDITION"

allow_deploys "$PRODUCTION" production
for project in "${TEST_PROJECTS[@]}"; do
  create_test_project "$project"
  allow_deploys "$project" "${project##*-}"
done

echo
echo "Done. Now open each of these links and do what it says:"
printf -- '- %s\n' "${todo[@]}"
echo "Then wait about 5 minutes before the first deploy."
