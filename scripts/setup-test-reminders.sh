#!/usr/bin/env bash
# Lets the Payment reminders workflow read and write the databases of the test sites (dev and qa), without a key to store.
# Run it once in Google Cloud Shell as the owner of the projects, after scripts/setup-deploy.sh.
# It changes nothing in production, and it is safe to run again.
set -euo pipefail

PRODUCTION=moneymanagement-233c1
PRODUCTION_NUMBER=327779918178
POOL=github # Made by setup-deploy.sh, and only lets in this repository.
FIREBASERC="$(dirname "$0")/../.firebaserc"
export CLOUDSDK_CORE_DISABLE_PROMPTS=1

# New accounts can take a little while to be recognised everywhere.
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

while read -r environment project; do
  if [ "$project" = "$PRODUCTION" ]; then
    echo "Stopped: $environment uses the production project in .firebaserc." >&2
    exit 1
  fi
  echo "Setting up test reminders on $environment ($project)"
  account="reminder-tests@$project.iam.gserviceaccount.com"
  gcloud iam service-accounts describe "$account" --project="$project" > /dev/null 2>&1 ||
    gcloud iam service-accounts create reminder-tests --display-name="Test reminders" --project="$project"
  retry gcloud projects add-iam-policy-binding "$project" --member="serviceAccount:$account" --role=roles/datastore.user --condition=None
  retry gcloud iam service-accounts add-iam-policy-binding "$account" --project="$project" \
    --role=roles/iam.workloadIdentityUser \
    --member="principalSet://iam.googleapis.com/projects/$PRODUCTION_NUMBER/locations/global/workloadIdentityPools/$POOL/attribute.environment/$environment-reminders"
done < <(jq -er '.projects | del(.default, .production) | to_entries[] | "\(.key) \(.value)"' "$FIREBASERC")

echo
echo "Done. Wait about 5 minutes, then start Payment reminders on GitHub for dev or qa."
