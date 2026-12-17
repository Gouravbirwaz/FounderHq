# Native Windows startup script using background processes, PID tracking, and log redirection
Clear-Host
$Host.UI.RawUI.WindowTitle = "FounderHQ - Services Runner"

echo "======================================================="
echo "Starting FounderHQ Microservices (Windows)"
echo "======================================================="

$pids = @()
$RootDir = Get-Location

# Microservices configuration
$services = @(
    @{ name = "AI Gateway"; dir = "ai-gateway"; port = 8006; type = "python"; app = "main:app" },
    @{ name = "Agentic Service"; dir = "agentic-service"; port = 8004; type = "python"; app = "main:app" },
    @{ name = "Recommendation Service"; dir = "recommendation-service"; port = 8003; type = "python"; app = "main:app" },
    @{ name = "Fundraising Service"; dir = "fundraising-service"; port = 8007; type = "python"; app = "main:app" },
    @{ name = "Market Service"; dir = "market-service"; port = 8008; type = "python"; app = "main:app" },
    @{ name = "Core Backend"; dir = "backend-python"; port = 8000; type = "python"; app = "main:app" },
    @{ name = "Huddle Service"; dir = "huddle-feature\server"; port = 5001; type = "node"; file = "index.js" },
    @{ name = "Fundraise Sockets"; dir = "fundraise-ws\server"; port = 5002; type = "node"; file = "index.js" },
    @{ name = "Frontend Web"; dir = "frontend-nextjs"; port = 3000; type = "npm"; args = "run dev" },
    @{ name = "Admin Panel"; dir = "admin-panel"; port = 3001; type = "npm"; args = "run dev" }
)

# Cleanup function to stop all background processes
function Stop-Servers {
    echo "`nStopping all servers..."
    foreach ($p in $pids) {
        Stop-Process -Id $p -ErrorAction SilentlyContinue
    }
    Write-Host "All services stopped." -ForegroundColor Green
    exit
}

# Set environment variables for cross-service imports and default config
$env:PYTHONPATH = "$RootDir;$RootDir\backend-python"
$env:PYTHONIOENCODING = "utf-8"
$env:MONGO_URL = "mongodb://localhost:27017/?directConnection=true"
$env:DB_NAME = "founderhq"
$env:JWT_SECRET = "founderhq-super-secret-key-2024"
$env:AGENTIC_SERVICE_URL = "http://localhost:8004"
$env:AI_GATEWAY_URL = "http://localhost:8006"
$env:HUDDLE_SERVICE_URL = "http://127.0.0.1:5001"
$env:FUNDRAISE_WS_URL = "http://127.0.0.1:5002"
$env:FUNDRAISING_SERVICE_URL = "http://127.0.0.1:8007"
$env:MARKET_SERVICE_URL = "http://127.0.0.1:8008"
if (-not $env:OLLAMA_BASE_URL) { $env:OLLAMA_BASE_URL = "http://localhost:11434" }

# Start Microservices
foreach ($service in $services) {
    $name = $service.name
    $workingDir = Join-Path $RootDir $service.dir
    $port = $service.port
    
    echo "Starting $name on Port $port..."

    # Determine the executable path and arguments
    $executable = ""
    $arguments = ""
    
    if ($service.type -eq "python") {
        $executable = "python"
        $uvicornApp = $service.app
        $arguments = "-m uvicorn $uvicornApp --host 0.0.0.0 --port $port --reload"
    } elseif ($service.type -eq "node") {
        $executable = "node"
        $arguments = $service.file
    } elseif ($service.type -eq "npm") {
        $executable = "npm.cmd"
        $arguments = $service.args
    }

    # Run background process with log redirection
    $logFile = Join-Path $workingDir "service.log"
    $errFile = Join-Path $workingDir "service_error.log"
    
    $process = Start-Process -FilePath $executable -ArgumentList $arguments -WorkingDirectory $workingDir -PassThru -NoNewWindow -RedirectStandardOutput $logFile -RedirectStandardError $errFile
    
    if ($process) {
        $pids += $process.Id
        Start-Sleep -Seconds 2 # Small delay to stabilize and avoid port race conditions
    } else {
        Write-Host "Error: Failed to start $name" -ForegroundColor Red
    }
}

echo "`nAll services are starting in the background. Logs are in each service directory."
echo "- Frontend Web (App): http://localhost:3000"
echo "- Admin Panel: http://localhost:3001"
echo "- Core Backend Server: http://127.0.0.1:8000"
echo "- Fundraising Service: http://127.0.0.1:8007"
echo "- Market Service: http://127.0.0.1:8008"
echo "- AI Gateway: http://127.0.0.1:8006"
echo "- Agentic Service: http://127.0.0.1:8004"
echo "- Recommendation Service: http://127.0.0.1:8003"
echo "- Huddle Service: http://127.0.0.1:5001"
echo "- Fundraise Sockets: http://127.0.0.1:5002"

echo "`nWaiting for servers. Press Ctrl+C to stop all services."

# Keep script running to allow Ctrl+C cleanup
try {
    while ($true) { Start-Sleep -Seconds 1 }
} finally {
    Stop-Servers
}
