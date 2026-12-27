# Praktikum: health check (backend + frontend)
# ASCII-only output/messages by design: PS 5.1 reads UTF-8 without BOM as ANSI.
[CmdletBinding()]
param(
    [string]$BackendUrl = "http://127.0.0.1:8000/api/health",
    [string]$FrontendUrl = "http://127.0.0.1:5173",
    [int]$TimeoutSec = 5
)

Set-StrictMode -Version Latest
$ErrorActionPreference = "Continue"

$backendOk = $false
$backendDegraded = $false
$frontendOk = $false

function Write-Step([string]$Message) {
    Write-Host "[health] $Message" -ForegroundColor Cyan
}

function Write-Ok([string]$Message) {
    Write-Host "[health] $Message" -ForegroundColor Green
}

function Write-Warn([string]$Message) {
    Write-Host "[health] WARN: $Message" -ForegroundColor Yellow
}

function Write-Fail([string]$Message) {
    Write-Host "[health] ERROR: $Message" -ForegroundColor Red
}

function Get-FieldValue {
    param(
        [object]$Object,
        [string]$Name
    )
    if ($null -eq $Object) { return $null }
    $prop = $Object.PSObject.Properties[$Name]
    if ($null -eq $prop) { return $null }
    return $prop.Value
}

Write-Step "Checking Praktikum services"
Write-Step "Backend URL:  $BackendUrl"
Write-Step "Frontend URL: $FrontendUrl"
Write-Step "Timeout:      ${TimeoutSec}s"

# --- Backend ---
try {
    $response = Invoke-RestMethod -Uri $BackendUrl -Method Get -TimeoutSec $TimeoutSec

    $status = Get-FieldValue -Object $response -Name "status"
    $database = Get-FieldValue -Object $response -Name "database"
    $llmStatus = Get-FieldValue -Object $response -Name "llm_status"
    $visionStatus = Get-FieldValue -Object $response -Name "vision_status"
    $llmProvider = Get-FieldValue -Object $response -Name "llm_provider"
    $visionProvider = Get-FieldValue -Object $response -Name "vision_provider"

    $statusText = if ($null -ne $status -and "$status" -ne "") { "$status" } else { "unknown" }
    $databaseText = if ($null -ne $database -and "$database" -ne "") { "$database" } else { "unknown" }
    $llmText = if ($null -ne $llmStatus -and "$llmStatus" -ne "") { "$llmStatus" } else { "unknown" }
    $visionText = if ($null -ne $visionStatus -and "$visionStatus" -ne "") { "$visionStatus" } else { "unknown" }
    $llmProviderText = if ($null -ne $llmProvider -and "$llmProvider" -ne "") { "$llmProvider" } else { "unknown" }
    $visionProviderText = if ($null -ne $visionProvider -and "$visionProvider" -ne "") { "$visionProvider" } else { "unknown" }

    Write-Host "[health] backend.status=$statusText database=$databaseText llm_status=$llmText vision_status=$visionText llm_provider=$llmProviderText vision_provider=$visionProviderText"

    $statusLower = $statusText.ToLowerInvariant()
    if ($statusLower -eq "ok" -or $statusLower -eq "healthy") {
        Write-Ok "Backend is healthy."
        $backendOk = $true
    } elseif ($statusLower -eq "degraded") {
        # Degraded is not a hard failure: the service is reachable but some optional
        # components are unavailable (e.g. external LLM/vision). Signal clearly.
        Write-Warn "Backend is DEGRADED (reachable, but one or more components are limited)."
        $backendOk = $true
        $backendDegraded = $true
    } else {
        Write-Fail "Backend reported non-healthy status: $statusText"
        $backendOk = $false
    }
} catch {
    Write-Fail "Backend health check failed: $($_.Exception.Message)"
    $backendOk = $false
}

# --- Frontend ---
try {
    $frontendResponse = Invoke-WebRequest -Uri $FrontendUrl -UseBasicParsing -TimeoutSec $TimeoutSec
    $code = [int]$frontendResponse.StatusCode
    if ($code -ge 200 -and $code -lt 500) {
        Write-Ok "Frontend is reachable (HTTP $code)."
        $frontendOk = $true
    } else {
        Write-Warn "Frontend responded with unexpected HTTP $code."
        $frontendOk = $false
    }
} catch {
    Write-Warn "Frontend is not reachable: $($_.Exception.Message)"
    $frontendOk = $false
}

# --- Summary / exit code ---
if (-not $backendOk) {
    Write-Fail "Health check FAILED (backend unavailable or unhealthy)."
    exit 1
}

if ($backendDegraded -or -not $frontendOk) {
    if ($backendDegraded) {
        Write-Warn "Health check PASSED WITH WARNINGS (backend degraded)."
    }
    if (-not $frontendOk) {
        Write-Warn "Health check PASSED WITH WARNINGS (frontend not reachable)."
    }
    exit 0
}

Write-Ok "Health check PASSED."
exit 0
