#!/usr/bin/env bash
# Sets up the test projects (dev and qa), and lets the Deploy workflow publish to them and to production
# without a key to store. Run it once in Google Cloud Shell as the owner of the projects.
# The projects are the ones in .firebaserc. It creates those that don't exist, and for one that does,
# shows what is in it and asks first. It is safe to run again: it skips what is already there.
set -euo pipefail

PRODUCTION=moneymanagement-233c1
PRODUCTION_NUMBER=327779918178
FIREBASERC="$(dirname "$0")/../.firebaserc"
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
APP="My money" # deploy.yml finds the app by this name too.
has_firebase() { api "$1" GET "$firebase/projects/$1" 2> /dev/null | jq -e .projectId; }
has_app() { api "$1" GET "$firebase/projects/$1/webApps" 2> /dev/null | jq -e --arg name "$APP" 'any(.apps[]?; .displayName == $name)'; }

# show LABEL COMMAND...: a failed check must not look like an empty project.
show() {
  local label=$1 found
  shift
  if found=$("$@" 2> /dev/null); then
    echo "  $label: $(paste -sd ' ' <<< "${found:-none}")"
  else
    echo "  $label: couldn't check (often because it was never turned on)"
  fi
}
# These only read. They go through the production project, so nothing has to be turned on in the other one.
find_sites() { api "$PRODUCTION" GET "https://firebasehosting.googleapis.com/v1beta1/projects/$1/sites" | jq -r '.sites[]?.defaultUrl'; }
find_apps() { api "$PRODUCTION" GET "$firebase/projects/$1:searchApps" | jq -r '.apps[]? | .displayName // .appId'; }
find_logins() {
  api "$PRODUCTION" POST "https://identitytoolkit.googleapis.com/v1/projects/$1/accounts:query" '{"returnUserInfo":false}' |
    jq -r '.recordsCount // 0'
}
find_collections() {
  api "$PRODUCTION" POST "https://firestore.googleapis.com/v1/projects/$1/databases/(default)/documents:listCollectionIds" '{"pageSize":20}' |
    jq -r '.collectionIds[]?'
}
find_services() {
  gcloud services list --enabled --project="$1" --billing-project="$PRODUCTION" --format='value(config.name)' | sed 's/\.googleapis\.com$//'
}

# Creates the project, or gets a yes to use the existing one. Changes nothing in an existing project.
claim_project() {
  local project=$1 environment=$2 state output answer
  if ! state=$(gcloud projects describe "$project" --format='value(lifecycleState)' 2> /dev/null); then
    echo "Creating the project $project for $environment"
    if ! output=$(gcloud projects create "$project" --name="My money $environment" 2>&1); then
      echo "$output" >&2
      if grep -qi quota <<< "$output"; then
        cat >&2 << END

Stopped: your Google account can't create any more projects.
Use a project you already have for $environment instead: put its ID next to "$environment" in .firebaserc,
on GitHub too, and run this again. "gcloud projects list" shows your projects.
Deleting an old project doesn't make room straight away. Google keeps counting it for about 30 days.
END
      else
        echo "Stopped: couldn't create $project. If the name is taken, put another one in .firebaserc." >&2
      fi
      exit 1
    fi
    return
  fi
  if [ "$state" != ACTIVE ]; then
    echo "Stopped: $project is being deleted. Restore it, or put another project in .firebaserc." >&2
    exit 1
  fi
  # Set up by an earlier run, so it was already agreed to.
  if gcloud iam service-accounts describe "github-deploy@$project.iam.gserviceaccount.com" --project="$project" > /dev/null 2>&1; then
    return
  fi

  echo
  echo "$project already exists. This is what it has:"
  show "Name" gcloud projects describe "$project" --format='value(name)'
  show "Created" gcloud projects describe "$project" --format='value(createTime.date())'
  show "Websites" find_sites "$project"
  show "Firebase apps" find_apps "$project"
  show "Logins" find_logins "$project"
  show "Database collections" find_collections "$project"
  show "Google services turned on" find_services "$project"
  echo "Using it for $environment replaces its website and its database rules at the first deploy."
  echo "Its data and logins stay, and the test version of My money would share them."
  read -r -p "To use it for $environment, type its ID ($project). Press Enter to stop: " answer || true
  if [ "$answer" != "$project" ]; then
    echo "Stopped. $project was not changed." >&2
    exit 1
  fi
}

set_up_test_project() {
  local project=$1 location
  echo "Setting up $project"
  enable_services "$project"

  if ! has_firebase "$project" > /dev/null; then
    if ! api "$project" POST "$firebase/projects/$project:addFirebase" '{}' > /dev/null || ! retry has_firebase "$project"; then
      echo "Couldn't add Firebase to $project. Add it at https://console.firebase.google.com (Create a project > Add Firebase to Google Cloud project), then run this again." >&2
      exit 1
    fi
  fi
  if ! has_app "$project" > /dev/null; then
    api "$project" POST "$firebase/projects/$project/webApps" "{\"displayName\":\"$APP\"}" > /dev/null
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

# Every environment in .firebaserc other than production is a test environment.
mapfile -t environments < <(jq -er '.projects | del(.default, .production) | keys[]' "$FIREBASERC")
project_of() { jq -er --arg name "$1" '.projects[$name]' "$FIREBASERC"; }
if [ "$(project_of production)" != "$PRODUCTION" ] ||
  jq -e '[.projects | del(.default) | .[]] | length != (unique | length)' "$FIREBASERC" > /dev/null; then
  echo "Stopped: in .firebaserc, production must be $PRODUCTION and every environment needs a project of its own." >&2
  exit 1
fi

# Settle all the projects first, so a no or a full quota stops this before anything is half set up.
for environment in "${environments[@]}"; do
  claim_project "$(project_of "$environment")" "$environment"
done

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
for environment in "${environments[@]}"; do
  project=$(project_of "$environment")
  set_up_test_project "$project"
  allow_deploys "$project" "$environment"
done

echo
echo "Done. Now open each of these links and do what it says:"
printf -- '- %s\n' "${todo[@]}"
echo "Then wait about 5 minutes before the first deploy."
