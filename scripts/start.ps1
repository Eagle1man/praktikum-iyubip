# Praktikum: start local dev services (backend + frontend)
# ASCII-only output/messages by design: PS 5.1 reads UTF-8 without BOM as ANSI.
[CmdletBinding()]
param()

Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"

$root = Split-Path -Parent $PSScriptRoot
$backendDir = Join-Path $root "backend"
$frontendDir = Join-Path $root "frontend"
$runDir = Join-Path $root ".run"
$backendPidFile = Join-Path $runDir "backend.pid"
$frontendPidFile = Join-Path $runDir "frontend.pid"
$venvPython = Join-Path $backendDir ".venv\Scripts\python.exe"
$errors = @()

function Write-Step([string]$Message) {
    Write-Host "[start] $Message" -ForegroundColor Cyan
}

function Write-Ok([string]$Message) {
    Write-Host "[start] $Message" -ForegroundColor Green
}

function Write-Warn([string]$Message) {
    Write-Host "[start] WARN: $Message" -ForegroundColor Yellow
}

function Write-Fail([string]$Message) {
    Write-Host "[start] ERROR: $Message" -ForegroundColor Red
}

function Test-PidAlive([int]$ProcessId) {
    try {
        $p = Get-Process -Id $ProcessId -ErrorAction Stop
        return $null -ne $p
    } catch {
        return $false
    }
}

function Get-ListeningProcessId([int]$Port) {
    try {
        $conn = Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction Stop | Select-Object -First 1
        if ($null -ne $conn) { return [int]$conn.OwningProcess }
    } catch {
        # Get-NetTCPConnection may be unavailable; fall back to netstat parsing.
        try {
            $lines = netstat -ano -p tcp | Select-String -Pattern "LISTENING"
            foreach ($line in $lines) {
                $parts = ($line.ToString() -replace '\s+', ' ').Trim().Split(' ')
                if ($parts.Count -ge 5) {
                    $local = $parts[1]
                    $procId = $parts[4]
                    if ($local -match "[:\.]$Port$") {
                        return [int]$procId
                    }
                }
            }
        } catch {
            return $null
        }
    }
    return $null
}

function Read-PidFile([string]$Path) {
    if (-not (Test-Path $Path)) { return $null }
    try {
        $raw = (Get-Content -Path $Path -ErrorAction Stop | Select-Object -First 1)
        if ($null -eq $raw) { return $null }
        $value = $raw.ToString().Trim()
        if ($value -match '^\d+$') { return [int]$value }
    } catch {
        return $null
    }
    return $null
}

function Start-ManagedProcess {
    param(
        [string]$Name,
        [string]$FilePath,
        [string[]]$Arguments,
        [string]$WorkingDirectory,
        [string]$PidFile,
        [int]$Port
    )

    $existingPid = Read-PidFile -Path $PidFile
    if ($null -ne $existingPid -and (Test-PidAlive -ProcessId $existingPid)) {
        Write-Warn "$Name already running (PID $existingPid from $PidFile). Skipping."
        return $true
    }

    $portOwner = Get-ListeningProcessId -Port $Port
    if ($null -ne $portOwner) {
        Write-Warn "$Name port $Port is already in use (PID $portOwner). Skipping start; use stop.ps1 or inspect the process."
        return $true
    }

    if (-not (Test-Path $PidFile)) {
        # no-op: will be created below
    } else {
        # stale PID file
        Remove-Item -Path $PidFile -Force -ErrorAction SilentlyContinue
    }

    Write-Step "Starting $Name on port $Port"
    $proc = Start-Process -FilePath $FilePath -ArgumentList $Arguments -WorkingDirectory $WorkingDirectory -PassThru
    if ($null -eq $proc) {
        Write-Fail "$Name failed to start (no process object returned)."
        return $false
    }

    Set-Content -Path $PidFile -Value $proc.Id -Encoding ASCII
    Write-Ok "$Name started (PID $($proc.Id)). PID file: $PidFile"
    return $true
}

Write-Step "Project root: $root"

if (-not (Test-Path $runDir)) {
    New-Item -ItemType Directory -Path $runDir -Force | Out-Null
    Write-Ok "Created runtime directory: $runDir"
}

# --- Backend ---
if (Test-Path $venvPython) {
    $backendOk = Start-ManagedProcess -Name "backend" -FilePath $venvPython `
        -Arguments @("-m", "uvicorn", "app.main:app", "--host", "127.0.0.1", "--port", "8000") `
        -WorkingDirectory $backendDir -PidFile $backendPidFile -Port 8000
    if (-not $backendOk) { $errors += "backend" }
} else {
    Write-Fail "Backend venv not found: $venvPython. Run .\scripts\install.ps1 first."
    $errors += "backend"
}

# --- Frontend ---
$frontendPackage = Join-Path $frontendDir "package.json"
if (Test-Path $frontendPackage) {
    $npmCmd = Get-Command npm.cmd -ErrorAction SilentlyContinue
    $npmExe = if ($npmCmd) { $npmCmd.Source } else { "npm.cmd" }
    $frontendOk = Start-ManagedProcess -Name "frontend" -FilePath $npmExe `
        -Arguments @("run", "dev", "--", "--host", "127.0.0.1", "--port", "5173") `
        -WorkingDirectory $frontendDir -PidFile $frontendPidFile -Port 5173
    if (-not $frontendOk) { $errors += "frontend" }
} else {
    Write-Warn "frontend/package.json not found; frontend not started."
}

if ($errors.Count -gt 0) {
    Write-Fail "Start finished with errors: $($errors -join ', ')"
    Write-Host "[start] Backend:  http://127.0.0.1:8000 (if started)" -ForegroundColor Yellow
    Write-Host "[start] Frontend: http://127.0.0.1:5173 (if started)" -ForegroundColor Yellow
    exit 1
}

Write-Ok "Start command completed."
Write-Host "[start] Backend:  http://127.0.0.1:8000" -ForegroundColor Green
Write-Host "[start] Frontend: http://127.0.0.1:5173" -ForegroundColor Green
Write-Host "[start] Stop: .\scripts\stop.ps1" -ForegroundColor Cyan
exit 0
