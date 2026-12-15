#!/usr/bin/env bash
set -euo pipefail

CONTAINER_NAME="${OLLAMA_CONTAINER:-founderhq-ollama}"
MODELS=("qwen2.5:1.5b" "llama3.2:1b" "qwen2.5:3b")

if ! docker ps --format '{{.Names}}' | grep -q "^${CONTAINER_NAME}$"; then
  echo "Error: Container '${CONTAINER_NAME}' is not running. Start Docker Compose first." >&2
  exit 1
fi

for model in "${MODELS[@]}"; do
  echo "Pulling model '${model}' into persistent volume..."
  docker exec "${CONTAINER_NAME}" ollama pull "${model}" || echo "Warning: Failed to pull ${model}"
done

echo ""
echo "Installed Ollama models:"
docker exec "${CONTAINER_NAME}" ollama list
