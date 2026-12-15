"""
FounderHQ Local Ollama & AI Gateway Benchmark Suite

Tests lightweight models (qwen2.5:1.5b, llama3.2:1b, qwen2.5:3b) across:
  - Concurrency levels: 1, 2, 5, 10
  - Workloads: short prompt, long prompt, structured JSON response

Measures and records ONLY real observed metrics:
  - Total response time (mean, min, p50, p95, max)
  - Time to first token (TTFT ms, via streaming)
  - Tokens per second (eval_count / eval_duration)
  - GPU VRAM consumption (nvidia-smi + Ollama /api/ps)
  - System RAM consumption (psutil)
  - Request failures and concurrent throughput

Usage:
  python benchmarks/benchmark_ollama.py
  python benchmarks/benchmark_ollama.py --models qwen2.5:1.5b llama3.2:1b --concurrency 1 2 5 10
  python benchmarks/benchmark_ollama.py --target gateway --gateway-url http://localhost:8006
"""
import argparse
import asyncio
import json
import os
import shutil
import statistics
import subprocess
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional

import httpx
import psutil

DEFAULT_MODELS = ["qwen2.5:1.5b", "llama3.2:1b", "qwen2.5:3b"]
DEFAULT_CONCURRENCY = [1, 2, 5, 10]

SHORT_PROMPT = (
    "In 2 concise sentences, explain why B2B SaaS startups track net revenue retention (NRR)."
)

LONG_PROMPT = (
    "You are a startup strategy analyst. Analyze the following venture scenario and summarize "
    "the top 3 execution risks, 3 competitive differentiators, and a 30-day validation plan.\n\n"
    + (
        "Context: A seed-stage startup in Bengaluru is building an automated compliance and GST "
        "reconciliation platform for mid-market D2C brands and export manufacturers. Current manual "
        "workflows take finance teams 18 hours per week across spreadsheets, ERP exports, and "
        "vendor portals. Incumbents focus on large enterprises with 6-month onboarding cycles. "
    )
    * 6
)

JSON_PROMPT = (
    "Evaluate a B2B AI invoice automation startup targeting mid-market logistics firms. "
    "Respond ONLY with valid JSON containing keys: "
    '"market_summary" (string), "estimated_tam" (string), '
    '"top_risks" (array of 2 strings), "confidence" (number between 0 and 1).'
)

WORKLOADS = {
    "short_prompt": {"prompt": SHORT_PROMPT, "json_mode": False, "max_tokens": 180},
    "long_prompt": {"prompt": LONG_PROMPT, "json_mode": False, "max_tokens": 350},
    "structured_json": {"prompt": JSON_PROMPT, "json_mode": True, "max_tokens": 280},
}


def sample_gpu_vram_mb() -> Optional[Dict[str, int]]:
    nvsmi = shutil.which("nvidia-smi")
    if not nvsmi:
        return None
    try:
        proc = subprocess.run(
            [nvsmi, "--query-gpu=memory.used,memory.total", "--format=csv,noheader,nounits"],
            capture_output=True,
            text=True,
            timeout=2,
            check=False,
        )
        if proc.returncode == 0 and proc.stdout.strip():
            first = proc.stdout.strip().splitlines()[0]
            used, total = [int(float(x.strip())) for x in first.split(",")[:2]]
            return {"used_mb": used, "total_mb": total}
    except Exception:
        pass
    return None


async def sample_ollama_vram_mb(client: httpx.AsyncClient, ollama_url: str) -> Optional[float]:
    try:
        resp = await client.get(f"{ollama_url}/api/ps", timeout=3.0)
        if resp.status_code == 200:
            models = resp.json().get("models") or []
            if models:
                total_vram = sum(int(m.get("size_vram") or 0) for m in models)
                return round(total_vram / (1024 * 1024), 1)
    except Exception:
        pass
    return None


def percentile(values: List[float], pct: float) -> float:
    if not values:
        return 0.0
    ordered = sorted(values)
    idx = int(round((pct / 100.0) * (len(ordered) - 1)))
    return ordered[max(0, min(len(ordered) - 1, idx))]


async def run_single_ollama_stream(
    client: httpx.AsyncClient,
    ollama_url: str,
    model: str,
    workload_cfg: Dict[str, Any],
    timeout_s: float,
) -> Dict[str, Any]:
    payload: Dict[str, Any] = {
        "model": model,
        "messages": [{"role": "user", "content": workload_cfg["prompt"]}],
        "stream": True,
        "keep_alive": -1,
        "options": {
            "temperature": 0.2,
            "num_predict": workload_cfg["max_tokens"],
            "num_ctx": 3072,
        },
    }
    if workload_cfg["json_mode"]:
        payload["format"] = "json"

    t0 = time.perf_counter()
    ttft_ms: Optional[float] = None
    chunks: List[str] = []
    eval_count = 0
    eval_duration_ns = 0

    try:
        async with client.stream(
            "POST", f"{ollama_url}/api/chat", json=payload, timeout=timeout_s
        ) as resp:
            if resp.status_code != 200:
                body = await resp.aread()
                return {
                    "ok": False,
                    "latency_ms": (time.perf_counter() - t0) * 1000,
                    "error": f"HTTP {resp.status_code}: {body.decode('utf-8', 'ignore')[:200]}",
                }
            async for line in resp.aiter_lines():
                if not line:
                    continue
                data = json.loads(line)
                content = (data.get("message") or {}).get("content") or ""
                if content and ttft_ms is None:
                    ttft_ms = (time.perf_counter() - t0) * 1000
                if content:
                    chunks.append(content)
                if data.get("done"):
                    eval_count = int(data.get("eval_count") or 0)
                    eval_duration_ns = int(data.get("eval_duration") or 0)

        latency_ms = (time.perf_counter() - t0) * 1000
        full_text = "".join(chunks).strip()
        if workload_cfg["json_mode"]:
            json.loads(full_text)

        tps = (
            round(eval_count / (eval_duration_ns / 1e9), 2)
            if eval_duration_ns > 0 and eval_count > 0
            else None
        )
        return {
            "ok": True,
            "latency_ms": round(latency_ms, 2),
            "ttft_ms": round(ttft_ms, 2) if ttft_ms is not None else None,
            "tokens": eval_count,
            "tokens_per_sec": tps,
        }
    except Exception as exc:
        return {
            "ok": False,
            "latency_ms": round((time.perf_counter() - t0) * 1000, 2),
            "error": str(exc),
        }


async def run_single_gateway_call(
    client: httpx.AsyncClient,
    gateway_url: str,
    model: str,
    workload_cfg: Dict[str, Any],
    timeout_s: float,
) -> Dict[str, Any]:
    endpoint = (
        f"{gateway_url}/api/v1/gateway/generate-json"
        if workload_cfg["json_mode"]
        else f"{gateway_url}/api/v1/gateway/generate"
    )
    payload = {
        "prompt": workload_cfg["prompt"],
        "task_name": "benchmark",
        "model": model,
        "temperature": 0.2,
        "max_tokens": workload_cfg["max_tokens"],
        "use_cache": False,
        "timeout_seconds": timeout_s,
    }
    t0 = time.perf_counter()
    try:
        resp = await client.post(endpoint, json=payload, timeout=timeout_s + 30.0)
        latency_ms = round((time.perf_counter() - t0) * 1000, 2)
        if resp.status_code != 200:
            return {"ok": False, "latency_ms": latency_ms, "error": f"HTTP {resp.status_code}: {resp.text[:200]}"}
        data = resp.json()
        return {
            "ok": True,
            "latency_ms": latency_ms,
            "ttft_ms": data.get("ttft_ms"),
            "tokens": int(data.get("completion_tokens") or 0),
            "tokens_per_sec": data.get("tokens_per_sec"),
        }
    except Exception as exc:
        return {"ok": False, "latency_ms": round((time.perf_counter() - t0) * 1000, 2), "error": str(exc)}


async def benchmark_case(
    *,
    target: str,
    ollama_url: str,
    gateway_url: str,
    model: str,
    workload_name: str,
    concurrency: int,
    timeout_s: float,
) -> Dict[str, Any]:
    workload_cfg = WORKLOADS[workload_name]
    ram_before = psutil.virtual_memory().used / (1024 * 1024)
    gpu_before = sample_gpu_vram_mb()

    async with httpx.AsyncClient() as client:
        # Warm up model once so measurements reflect steady-state + record load
        t_start = time.perf_counter()
        if target == "gateway":
            tasks = [
                run_single_gateway_call(client, gateway_url, model, workload_cfg, timeout_s)
                for _ in range(concurrency)
            ]
        else:
            tasks = [
                run_single_ollama_stream(client, ollama_url, model, workload_cfg, timeout_s)
                for _ in range(concurrency)
            ]
        results = await asyncio.gather(*tasks)
        wall_seconds = max(0.001, time.perf_counter() - t_start)
        ollama_vram_mb = await sample_ollama_vram_mb(client, ollama_url)

    ram_after = psutil.virtual_memory().used / (1024 * 1024)
    gpu_after = sample_gpu_vram_mb()

    successes = [r for r in results if r.get("ok")]
    failures = [r for r in results if not r.get("ok")]
    latencies = [r["latency_ms"] for r in successes]
    ttfts = [r["ttft_ms"] for r in successes if r.get("ttft_ms") is not None]
    tps_vals = [r["tokens_per_sec"] for r in successes if r.get("tokens_per_sec")]
    total_tokens = sum(int(r.get("tokens") or 0) for r in successes)

    return {
        "model": model,
        "workload": workload_name,
        "concurrency": concurrency,
        "requests_total": concurrency,
        "requests_succeeded": len(successes),
        "requests_failed": len(failures),
        "errors": [f.get("error") for f in failures[:3]],
        "wall_time_s": round(wall_seconds, 2),
        "throughput_req_per_s": round(len(successes) / wall_seconds, 3),
        "aggregate_tokens_per_s": round(total_tokens / wall_seconds, 2) if total_tokens else None,
        "latency_mean_ms": round(statistics.mean(latencies), 2) if latencies else None,
        "latency_p50_ms": round(percentile(latencies, 50), 2) if latencies else None,
        "latency_p95_ms": round(percentile(latencies, 95), 2) if latencies else None,
        "ttft_mean_ms": round(statistics.mean(ttfts), 2) if ttfts else None,
        "model_tokens_per_sec_mean": round(statistics.mean(tps_vals), 2) if tps_vals else None,
        "ollama_vram_mb": ollama_vram_mb,
        "gpu_vram_used_mb": (gpu_after or gpu_before or {}).get("used_mb"),
        "gpu_vram_total_mb": (gpu_after or gpu_before or {}).get("total_mb"),
        "system_ram_used_mb": round(ram_after, 1),
        "system_ram_delta_mb": round(ram_after - ram_before, 1),
    }


def render_markdown_report(report: Dict[str, Any]) -> str:
    lines = [
        "# FounderHQ Local LLM Benchmark Report",
        "",
        f"- **Timestamp (UTC)**: {report['timestamp']}",
        f"- **Target**: {report['target']} ({report['target_url']})",
        f"- **Tested Models**: {', '.join(report['models_tested']) or 'None'}",
        f"- **Skipped Models (not pulled in Ollama)**: {', '.join(report['models_skipped']) or 'None'}",
        "",
        "| Model | Workload | Concurrency | Success | Mean Latency (ms) | P95 Latency (ms) | Mean TTFT (ms) | Model tok/s | Throughput (req/s) | Ollama VRAM (MB) | System RAM (MB) |",
        "|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|",
    ]
    for row in report["results"]:
        lines.append(
            f"| `{row['model']}` | {row['workload']} | {row['concurrency']} | "
            f"{row['requests_succeeded']}/{row['requests_total']} | "
            f"{row['latency_mean_ms'] if row['latency_mean_ms'] is not None else 'N/A'} | "
            f"{row['latency_p95_ms'] if row['latency_p95_ms'] is not None else 'N/A'} | "
            f"{row['ttft_mean_ms'] if row['ttft_mean_ms'] is not None else 'N/A'} | "
            f"{row['model_tokens_per_sec_mean'] if row['model_tokens_per_sec_mean'] is not None else 'N/A'} | "
            f"{row['throughput_req_per_s']} | "
            f"{row['ollama_vram_mb'] if row['ollama_vram_mb'] is not None else (row['gpu_vram_used_mb'] or 'N/A')} | "
            f"{row['system_ram_used_mb']} |"
        )
    return "\n".join(lines) + "\n"


async def main() -> None:
    parser = argparse.ArgumentParser(description="Benchmark local Ollama models for FounderHQ.")
    parser.add_argument("--target", choices=["ollama", "gateway"], default="ollama")
    parser.add_argument("--ollama-url", default=os.getenv("OLLAMA_BASE_URL", "http://localhost:11434"))
    parser.add_argument("--gateway-url", default=os.getenv("AI_GATEWAY_URL", "http://localhost:8006"))
    parser.add_argument("--models", nargs="+", default=DEFAULT_MODELS)
    parser.add_argument("--concurrency", nargs="+", type=int, default=DEFAULT_CONCURRENCY)
    parser.add_argument("--timeout", type=float, default=120.0)
    parser.add_argument("--output-dir", default=str(Path(__file__).resolve().parent / "results"))
    args = parser.parse_args()

    ollama_url = args.ollama_url.rstrip("/")
    gateway_url = args.gateway_url.rstrip("/")

    # Discover pulled models in Ollama so we only test models actually installed
    available_models: List[str] = []
    try:
        async with httpx.AsyncClient(timeout=5.0) as client:
            tags_resp = await client.get(f"{ollama_url}/api/tags")
            if tags_resp.status_code == 200:
                available_models = [m.get("name") for m in (tags_resp.json().get("models") or []) if m.get("name")]
    except Exception as exc:
        print(f"[Benchmark] Could not reach Ollama at {ollama_url}: {exc}")

    models_to_run = [m for m in args.models if m in available_models]
    skipped = [m for m in args.models if m not in available_models]

    if not models_to_run:
        print(
            "[Benchmark] No requested models are installed in Ollama yet. "
            f"Requested={args.models}, Installed={available_models}. "
            "Run scripts/init-ollama-models.ps1 (or .sh) first."
        )
        return

    all_results: List[Dict[str, Any]] = []
    for model in models_to_run:
        print(f"\n=== Benchmarking model: {model} ===")
        # Warm-up call before timed runs
        async with httpx.AsyncClient() as client:
            await run_single_ollama_stream(client, ollama_url, model, WORKLOADS["short_prompt"], args.timeout)

        for workload_name in WORKLOADS:
            for conc in args.concurrency:
                print(f"  -> workload={workload_name}, concurrency={conc}...")
                res = await benchmark_case(
                    target=args.target,
                    ollama_url=ollama_url,
                    gateway_url=gateway_url,
                    model=model,
                    workload_name=workload_name,
                    concurrency=conc,
                    timeout_s=args.timeout,
                )
                all_results.append(res)
                print(
                    f"     ok={res['requests_succeeded']}/{res['requests_total']}, "
                    f"mean={res['latency_mean_ms']}ms, ttft={res['ttft_mean_ms']}ms, "
                    f"tok/s={res['model_tokens_per_sec_mean']}, vram={res['ollama_vram_mb']}MB"
                )

    out_dir = Path(args.output_dir)
    out_dir.mkdir(parents=True, exist_ok=True)
    report = {
        "timestamp": datetime.now(timezone.utc).isoformat(),
        "target": args.target,
        "target_url": gateway_url if args.target == "gateway" else ollama_url,
        "models_tested": models_to_run,
        "models_skipped": skipped,
        "results": all_results,
    }
    json_path = out_dir / "benchmark_report.json"
    md_path = out_dir / "benchmark_report.md"
    json_path.write_text(json.dumps(report, indent=2), encoding="utf-8")
    md_path.write_text(render_markdown_report(report), encoding="utf-8")
    print(f"\nSaved benchmark reports:\n- {json_path}\n- {md_path}")


if __name__ == "__main__":
    asyncio.run(main())
