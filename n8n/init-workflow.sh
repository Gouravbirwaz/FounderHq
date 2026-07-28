#!/bin/sh
set -e

# Import workflow if json file exists
if [ -f /home/node/n8n-workflow.json ]; then
  echo "Importing initial n8n workflow..."
  n8n import:workflow --input=/home/node/n8n-workflow.json || true
fi

# Start n8n using standard entrypoint
exec /docker-entrypoint.sh "$@"
