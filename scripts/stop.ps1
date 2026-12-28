# Praktikum: stop local dev services started by this project
# ASCII-only output/messages by design: PS 5.1 reads UTF-8 without BOM as ANSI.
[CmdletBinding(SupportsShouldProcess = $true)]
param(
    [switch]$DryRun
)

Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"

# -DryRun is an explicit alias for -WhatIf (WhatIf also works natively).
if ($DryRun) {
    $WhatIfPreference = $true
}

$root = Split-Path -Parent $PSScriptRoot
$runDir = Join-Path $root ".run"
$backendPidFile = Join-Path $runDir "backend.pid"
$frontendPidFile = Join-Path $runDir "frontend.pid"

# Safety: only these dev ports are managed by this script.
$managedPorts = @(8000, 5173)
# Explicitly never touch preview/E2E ports.
$forbiddenPorts = @(4194, 4173)

function Write-Step([string]$Message) {
    Write-Host "[stop] $Message" -ForegroundColor Cyan
}

function Write-Ok([string]$Message) {
    Write-Host "[stop] $Message" -ForegroundColor Green
}

function Write-Warn([string]$Message) {
    Write-Host "[stop] WARN: $Message" -ForegroundColor Yellow
}

function Write-Fail([string]$Message) {
    Write-Host "[stop] ERROR: $Message" -ForegroundColor Red
}

function Test-PidAlive([int]$ProcessId) {
    try {
        $null = Get-Process -Id $ProcessId -ErrorAction Stop
        return $true
    } catch {
        return $false
    }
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

function Get-ListeningProcessId([int]$Port) {
    if ($forbiddenPorts -contains $Port) {
        throw "Refusing to inspect forbidden port $Port."
    }
    try {
        $conn = Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction Stop | Select-Object -First 1
        if ($null -ne $conn) { return [int]$conn.OwningProcess }
    } catch {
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

function Get-ProcessCommandLine([int]$ProcessId) {
    try {
        $proc = Get-CimInstance Win32_Process -Filter "ProcessId=$ProcessId" -ErrorAction Stop | Select-Object -First 1
        if ($null -ne $proc) { return [string]$proc.CommandLine }
    } catch {
        return $null
    }
    return $null
}

function Test-IsProjectProcess {
    param(
        [int]$ProcessId,
        [string]$Role
    )

    $cmd = Get-ProcessCommandLine -ProcessId $ProcessId
    if ([string]::IsNullOrWhiteSpace($cmd)) {
        return @{ IsProject = $false; Reason = "command line unavailable"; CommandLine = $cmd }
    }

    $cmdLower = $cmd.ToLowerInvariant()
    $rootLower = $root.ToLowerInvariant()
    $backendLower = (Join-Path $root "backend").ToLowerInvariant()
    $frontendLower = (Join-Path $root "frontend").ToLowerInvariant()

    $mentionsRoot = $cmdLower.Contains($rootLower)
    $mentionsBackend = $cmdLower.Contains($backendLower)
    $mentionsFrontend = $cmdLower.Contains($frontendLower)

    if ($Role -eq "backend") {
        $looksLikeBackend = $cmdLower.Contains("uvicorn") -or $cmdLower.Contains("app.main:app")
        if ($looksLikeBackend -and ($mentionsBackend -or $mentionsRoot)) {
            return @{ IsProject = $true; Reason = "backend command line matches project"; CommandLine = $cmd }
        }
    }

    if ($Role -eq "frontend") {
        $looksLikeFrontend = $cmdLower.Contains("vite") -or $cmdLower.Contains("npm") -or $cmdLower.Contains("node")
        if ($looksLikeFrontend -and ($mentionsFrontend -or $mentionsRoot)) {
            return @{ IsProject = $true; Reason = "frontend command line matches project"; CommandLine = $cmd }
        }
    }

    # Fallback: command line mentions project root and expected port marker context.
    if ($mentionsRoot) {
        return @{ IsProject = $true; Reason = "command line mentions project root"; CommandLine = $cmd }
    }

    return @{ IsProject = $false; Reason = "command line does not match project"; CommandLine = $cmd }
}

function Stop-ProjectProcess {
    param(
        [int]$ProcessId,
        [string]$Role,
        [string]$Source
    )

    if (-not (Test-PidAlive -ProcessId $ProcessId)) {
        Write-Warn "$Role PID $ProcessId ($Source) is not running."
        return $false
    }

    $check = Test-IsProjectProcess -ProcessId $ProcessId -Role $Role
    if (-not $check.IsProject) {
        Write-Warn "Skipping PID $ProcessId ($Role, $Source): $($check.Reason)."
        if ($check.CommandLine) {
            Write-Warn "Command line: $($check.CommandLine)"
        }
        return $false
    }

    $target = "$Role PID $ProcessId ($Source)"
    if ($PSCmdlet.ShouldProcess($target, "Stop-Process -Id $ProcessId")) {
        try {
            Stop-Process -Id $ProcessId -ErrorAction Stop
            Write-Ok "Stopped $target."
            return $true
        } catch {
            Write-Fail "Failed to stop ${target}: $($_.Exception.Message)"
            return $false
        }
    } else {
        Write-Ok "Dry-run: would stop $target."
        if ($check.CommandLine) { Write-Step "Command line: $($check.CommandLine)" }
        return $true
    }
}

function Remove-PidFileIfSafe {
    param(
        [string]$PidFile,
        [int]$ProcessId
    )
    if (-not (Test-Path $PidFile)) { return }
    $current = Read-PidFile -Path $PidFile
    if ($null -ne $current -and $current -ne $ProcessId) { return }
    if ($WhatIfPreference) {
        Write-Step "Dry-run: would remove PID file $PidFile"
        return
    }
    Remove-Item -Path $PidFile -Force -ErrorAction SilentlyContinue
}

Write-Step "Project root: $root"
if ($WhatIfPreference) {
    Write-Warn "Dry-run mode enabled (-WhatIf/-DryRun). No processes will be stopped."
}

$stoppedAny = $false
$errors = @()

# --- Backend ---
$backendPid = Read-PidFile -Path $backendPidFile
if ($null -ne $backendPid) {
    $did = Stop-ProjectProcess -ProcessId $backendPid -Role "backend" -Source "pidfile"
    if ($did) { $stoppedAny = $true; Remove-PidFileIfSafe -PidFile $backendPidFile -ProcessId $backendPid }
} else {
    Write-Step "No backend PID file."
}

$backendPortPid = Get-ListeningProcessId -Port 8000
if ($null -ne $backendPortPid -and $backendPortPid -ne $backendPid) {
    $did = Stop-ProjectProcess -ProcessId $backendPortPid -Role "backend" -Source "port 8000"
    if ($did) { $stoppedAny = $true }
} elseif ($null -eq $backendPortPid) {
    Write-Step "No process listening on port 8000."
}

# --- Frontend ---
$frontendPid = Read-PidFile -Path $frontendPidFile
if ($null -ne $frontendPid) {
    $did = Stop-ProjectProcess -ProcessId $frontendPid -Role "frontend" -Source "pidfile"
    if ($did) { $stoppedAny = $true; Remove-PidFileIfSafe -PidFile $frontendPidFile -ProcessId $frontendPid }
} else {
    Write-Step "No frontend PID file."
}

$frontendPortPid = Get-ListeningProcessId -Port 5173
if ($null -ne $frontendPortPid -and $frontendPortPid -ne $frontendPid) {
    $did = Stop-ProjectProcess -ProcessId $frontendPortPid -Role "frontend" -Source "port 5173"
    if ($did) { $stoppedAny = $true }
} elseif ($null -eq $frontendPortPid) {
    Write-Step "No process listening on port 5173."
}

# Clean stale PID files when process is not alive.
foreach ($pair in @(@{ Path = $backendPidFile; Pid = $backendPid }, @{ Path = $frontendPidFile; Pid = $frontendPid })) {
    if ((Test-Path $pair.Path) -and $null -ne $pair.Pid -and -not (Test-PidAlive -ProcessId $pair.Pid)) {
        if ($WhatIfPreference) {
            Write-Step "Dry-run: would remove stale PID file $($pair.Path)"
        } else {
            Remove-Item -Path $pair.Path -Force -ErrorAction SilentlyContinue
            Write-Ok "Removed stale PID file: $($pair.Path)"
        }
    }
}

Write-Step "Managed ports: $($managedPorts -join ', '). Preview ports are never touched: $($forbiddenPorts -join ', ')."

if ($errors.Count -gt 0) {
    Write-Fail "Stop finished with errors: $($errors -join ', ')"
    exit 1
}

if ($stoppedAny) {
    Write-Ok "Stop completed."
} else {
    Write-Ok "Nothing to stop (no matching project processes found)."
}
exit 0
