# Praktikum: local install/bootstrap (Windows PowerShell 5.1+)
# ASCII-only output/messages by design: PS 5.1 reads UTF-8 without BOM as ANSI.
[CmdletBinding()]
param()

Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"

$root = Split-Path -Parent $PSScriptRoot
$backendDir = Join-Path $root "backend"
$frontendDir = Join-Path $root "frontend"
$venvPython = Join-Path $backendDir ".venv\Scripts\python.exe"
$errors = @()

function Write-Step([string]$Message) {
    Write-Host "[install] $Message" -ForegroundColor Cyan
}

function Write-Ok([string]$Message) {
    Write-Host "[install] $Message" -ForegroundColor Green
}

function Write-Warn([string]$Message) {
    Write-Host "[install] WARN: $Message" -ForegroundColor Yellow
}

function Write-Fail([string]$Message) {
    Write-Host "[install] ERROR: $Message" -ForegroundColor Red
}

function Get-CommandVersion([string]$Command, [string[]]$Arguments) {
    try {
        $output = & $Command @Arguments 2>&1
        if ($LASTEXITCODE -ne 0) { return $null }
        return (($output | ForEach-Object { $_.ToString() }) -join " ").Trim()
    } catch {
        return $null
    }
}

Write-Step "Project root: $root"

# --- Python check ---
$pythonCmd = Get-Command python -ErrorAction SilentlyContinue
if (-not $pythonCmd) {
    Write-Fail "python was not found in PATH. Install Python 3.11+ and rerun."
    exit 1
}
$pythonVersion = Get-CommandVersion "python" @("--version")
if ($pythonVersion) {
    Write-Ok "Python: $pythonVersion"
} else {
    Write-Warn "Python command found, but version check failed."
}

# --- Node/npm check (only required when frontend exists) ---
$hasFrontend = Test-Path (Join-Path $frontendDir "package.json")
$npmCmd = Get-Command npm.cmd -ErrorAction SilentlyContinue
if (-not $npmCmd) { $npmCmd = Get-Command npm -ErrorAction SilentlyContinue }
$nodeCmd = Get-Command node -ErrorAction SilentlyContinue
if ($hasFrontend) {
    if (-not $nodeCmd) {
        Write-Fail "node was not found in PATH. Install Node.js LTS and rerun."
        exit 1
    }
    $nodeVersion = Get-CommandVersion "node" @("--version")
    if ($nodeVersion) { Write-Ok "Node: $nodeVersion" }
    if (-not $npmCmd) {
        Write-Fail "npm was not found in PATH. Install Node.js LTS (includes npm) and rerun."
        exit 1
    }
    $npmVersion = Get-CommandVersion "npm.cmd" @("--version")
    if ($npmVersion) { Write-Ok "npm: $npmVersion" }
}

# --- .env (do not overwrite) ---
$envFile = Join-Path $root ".env"
$envExample = Join-Path $root ".env.example"
if (Test-Path $envFile) {
    Write-Ok ".env already exists (kept as-is)."
} elseif (Test-Path $envExample) {
    Copy-Item -Path $envExample -Destination $envFile
    Write-Ok "Created .env from .env.example (review values before first run)."
} else {
    Write-Warn ".env.example not found; skipping .env creation."
}

# --- Backend ---
$pyproject = Join-Path $backendDir "pyproject.toml"
if (Test-Path $pyproject) {
    Write-Step "Backend: creating venv / installing dependencies"
    Push-Location $backendDir
    try {
        if (-not (Test-Path (Join-Path $backendDir ".venv"))) {
            Write-Step "Creating backend/.venv"
            & python -m venv .venv
            if ($LASTEXITCODE -ne 0) { throw "python -m venv failed (exit $LASTEXITCODE)" }
        } else {
            Write-Ok "backend/.venv already exists (kept)."
        }

        & $venvPython -m pip install --upgrade pip
        if ($LASTEXITCODE -ne 0) { throw "pip upgrade failed (exit $LASTEXITCODE)" }

        & $venvPython -m pip install -e ".[dev]"
        if ($LASTEXITCODE -ne 0) { throw "pip install -e .[dev] failed (exit $LASTEXITCODE)" }

        Write-Ok "Backend dependencies installed."
    } catch {
        Write-Fail $_.Exception.Message
        $errors += "backend"
    } finally {
        Pop-Location
    }
} else {
    Write-Warn "backend/pyproject.toml not found; skipping backend install."
}

# --- Frontend ---
if ($hasFrontend) {
    Write-Step "Frontend: installing dependencies"
    Push-Location $frontendDir
    try {
        & npm.cmd install
        if ($LASTEXITCODE -ne 0) { throw "npm install failed (exit $LASTEXITCODE)" }
        Write-Ok "Frontend dependencies installed."
    } catch {
        Write-Fail $_.Exception.Message
        $errors += "frontend"
    } finally {
        Pop-Location
    }
} else {
    Write-Warn "frontend/package.json not found; skipping frontend install."
}

if ($errors.Count -gt 0) {
    Write-Fail "Install finished with errors: $($errors -join ', ')"
    exit 1
}

Write-Ok "Install completed."
Write-Host "[install] Next: .\scripts\start.ps1  (or start services manually)" -ForegroundColor Cyan
exit 0
