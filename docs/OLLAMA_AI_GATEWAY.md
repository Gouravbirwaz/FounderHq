# Self-Hosted Ollama & AI Gateway Architecture Guide

This document describes the self-hosted **Ollama** inference service and the standalone **AI Gateway** microservice (`ai-gateway`, port `8006`) integrated into FounderHQ.

---

## 1. Architecture Overview

```text
Frontend (Next.js :3000) / Backend (FastAPI :8000) / Agentic Service (:8004)
                                │
                                ▼  HTTP (AI_GATEWAY_URL=http://ai-gateway:8006)
                      AI Gateway (:8006)
         ┌──────────────────────┼──────────────────────┐
         ▼                      ▼                      ▼
  Concurrency Queue      Redis Cache (:6379)    PostgreSQL (:5432)
  (Semaphore = 1)        (Low-temp responses)   (Tasks & Metrics)
         │                                             ▲
         ▼  OLLAMA_BASE_URL=http://ollama:11434        │
   Ollama (:11434)  ◄─────── RabbitMQ (:5672) ─────────┘
   (Persistent Volume)       (ai.exchange / ai_inference_queue)
```

### Key Responsibilities
* **`ollama` (`:11434`)**: Official `ollama/ollama:latest` container with persistent `ollama_models` volume (`OLLAMA_KEEP_ALIVE=-1`, `OLLAMA_MAX_LOADED_MODELS=1`, `OLLAMA_NUM_PARALLEL=1`).
* **`ai-gateway` (`:8006`)**: Centralized provider abstraction (`ollama` / `gemini` / `hybrid`), prompt/JSON validation, bounded concurrency queue protecting 4 GB VRAM, automatic CPU fallback on VRAM OOM, Redis response caching, PostgreSQL task & audit logging, RabbitMQ async worker, SSE task streaming, and health/metrics endpoints.
* **`agentic-service` (`:8004`)**: Routes all LLM calls (`gemini_client.py`, `supervisor.py`, `executors.py`, `calling_agents.py`, `copilot.py`) through `ai_gateway_client.py` while keeping RabbitMQ `research_worker.py`, `ToolService`, `PromptService`, MongoDB persistence, and SSE endpoints intact.
* **`backend-python` (`:8000`) & `frontend-nextjs` (`:3000`)**: `ai_diligence_service.py` and `/api/cold-email/generate-template` route through `AI_GATEWAY_URL`.

---

## 2. Local Deployment (Windows + WSL2 + RTX 2050 4 GB VRAM)

### Step 1: Configure Environment Variables
Review `.env.ai.example` and add the variables you need to your root `.env` file. By default:
* `AI_PROVIDER=ollama`
* `OLLAMA_BASE_URL=http://ollama:11434`
* `AI_MODEL_DEFAULT=qwen2.5:1.5b`
* `AI_MAX_CONCURRENT_INFERENCE=1`

### Step 2: Start Containers

All FounderHQ services (PostgreSQL, MongoDB, RabbitMQ, Redis, Ollama, AI Gateway, Agentic Service, Backend, Frontend, and companion microservices) are orchestrated in a single `docker-compose.yml`:

```powershell
docker compose up -d --build
```

* **Enabling NVIDIA GPU passthrough (WSL2 Docker Desktop + NVIDIA Container Toolkit):**
  Uncomment the `deploy.resources.reservations.devices` block under `ollama` in `docker-compose.yml`, then run `docker compose up -d ollama`.
* **CPU-compatible fallback:**
  The default `docker-compose.yml` runs cleanly on CPU-only machines without requiring the NVIDIA Container Toolkit.

### Step 3: Download Models Once (Persistent Volume)
Models are stored in the `ollama_models` Docker volume and are **not** re-downloaded on container restart:

```powershell
.\scripts\init-ollama-models.ps1
```
Or on Linux/WSL2 bash:
```bash
bash scripts/init-ollama-models.sh
```

This pulls:
* `qwen2.5:1.5b` (default fast JSON & agent model)
* `llama3.2:1b` (ultra-lightweight fallback)
* `qwen2.5:3b` (higher-quality chat/reasoning model; uses partial CPU/GPU offloading if VRAM is constrained)

---

## 3. Health & Monitoring Endpoints

* **Quick liveness**: `GET http://localhost:8006/health`
* **Detailed telemetry**: `GET http://localhost:8006/api/v1/gateway/health`
  * Ollama connectivity, latency, available models, and currently loaded models (`size_vram_bytes` vs `size_bytes`)
  * NVIDIA GPU memory/utilization (when `nvidia-smi` is accessible)
  * System RAM usage
  * Active inference count, queued request count, rejected requests
  * Total / successful / failed / cached request counts & average latency / tokens per second
  * PostgreSQL, Redis, and RabbitMQ worker status
* **Model routing**: `GET http://localhost:8006/api/v1/gateway/models`
* **Admin platform matrix**: `GET http://localhost:8000/api/v1/admin/health-matrix` now probes both `ai-gateway` and `ollama`.

---

## 4. Async Inference Workflow (RabbitMQ + PostgreSQL + SSE)

1. Submit a task: `POST http://localhost:8006/api/v1/gateway/tasks`
2. Gateway creates a `task_id` in PostgreSQL (`ai_inference_tasks`) and publishes to RabbitMQ `ai.exchange` (`ai_inference_queue`, with DLX `ai.dlx` / `ai_dlq`).
3. Worker acquires a concurrency slot, calls Ollama, updates PostgreSQL + Redis, and optionally POSTs to `callback_url`.
4. Client polls `GET /api/v1/gateway/tasks/{task_id}` or streams SSE `GET /api/v1/gateway/tasks/{task_id}/events`.

---

## 5. Running Benchmarks

Once Ollama is running and models are pulled:

```bash
python ai-gateway/benchmarks/benchmark_ollama.py --concurrency 1 2 5 10
```

To benchmark end-to-end through the AI Gateway queue:
```bash
python ai-gateway/benchmarks/benchmark_ollama.py --target gateway --concurrency 1 2 5 10
```

Reports are written to `ai-gateway/benchmarks/results/benchmark_report.md` and `benchmark_report.json`.

---

## 6. Migrating to a Dedicated Remote GPU Server

To move inference to a remote GPU host without modifying FounderHQ agents:
1. Run Ollama on the remote GPU server (exposed securely via VPN/TLS/reverse proxy on port `11434`).
2. Update `OLLAMA_BASE_URL=https://gpu-node.internal:11434` (and optionally upgrade `AI_MODEL_DEFAULT`, `AI_MAX_CONCURRENT_INFERENCE`, and `AI_DEFAULT_NUM_CTX` in `.env`).
3. Restart `ai-gateway`.

---

## 7. Troubleshooting

* **`docker compose` fails with GPU/nvidia error**: Keep the `deploy.resources.reservations.devices` block commented out in `docker-compose.yml` for CPU mode, or ensure Docker Desktop WSL2 integration and NVIDIA drivers (`>= 532.x`) are active.
* **VRAM OOM on `qwen2.5:3b`**: `ai-gateway` automatically retries with `num_ctx=1536` and `num_gpu=0` (CPU fallback). To force CPU offloading permanently, set `AI_OLLAMA_NUM_GPU=0` or switch `AI_MODEL_CHAT=qwen2.5:1.5b`.
* **Research worker agent timeouts**: Multi-agent research serializes onto the GPU queue. Increase `AGENT_TIMEOUT_SECONDS=240` and `AI_QUEUE_TIMEOUT_SECONDS=180` if running 7–9 agents on CPU.
* **Hybrid mode**: Set `AI_PROVIDER=hybrid`, `GEMINI_API_KEY=<key>`, and `AI_TASK_PROVIDER_OVERRIDES={"research_supervisor_plan":"gemini","founderhq_copilot":"gemini"}` to keep lightweight tasks on local Ollama while routing complex planning/tool-calling to Gemini.
