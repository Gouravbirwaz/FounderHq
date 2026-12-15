param(
    [string]$ContainerName = "founderhq-ollama",
    [string[]]$Models = @("qwen2.5:1.5b", "llama3.2:1b", "qwen2.5:3b")
)

Write-Host "Checking Ollama container '$ContainerName'..." -ForegroundColor Cyan
$running = docker ps --filter "name=$ContainerName" --format "{{.Names}}"
if (-not $running) {
    Write-Error "Container '$ContainerName' is not running. Start Docker Compose first."
    exit 1
}

foreach ($model in $Models) {
    Write-Host "`nPulling model '$model' into persistent volume..." -ForegroundColor Yellow
    docker exec $ContainerName ollama pull $model
    if ($LASTEXITCODE -ne 0) {
        Write-Warning "Failed to pull $model (continuing)."
    }
}

Write-Host "`nInstalled Ollama models:" -ForegroundColor Green
docker exec $ContainerName ollama list
