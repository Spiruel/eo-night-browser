#!/usr/bin/env bash
# Deploy the fallback proxy (same code as cloudflare-worker/worker.js) to Cloud Run.
# Settings keep it scale-to-zero and capped, so idle cost is $0.
set -euo pipefail
PROJECT="${PROJECT:?set PROJECT to the GCP project id}"
REGION="${REGION:-us-west1}" # Oregon, beside USGS's S3 bucket (us-west-2); tier-1 pricing
here="$(cd "$(dirname "$0")" && pwd)"
cp "$here/../cloudflare-worker/worker.js" "$here/worker.js"
trap 'rm -f "$here/worker.js"' EXIT

gcloud run deploy nightsight-usgs-proxy \
  --project "$PROJECT" \
  --region "$REGION" \
  --source "$here" \
  --allow-unauthenticated \
  --cpu 1 \
  --memory 512Mi \
  --concurrency 80 \
  --min-instances 0 \
  --max-instances 2 \
  --timeout 60 \
  --no-cpu-boost \
  --quiet
