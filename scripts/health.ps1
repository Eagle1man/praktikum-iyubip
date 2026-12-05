# Проверка состояния ПрактикУМ
$ErrorActionPreference = "Continue"
$ok = $true

Write-Host "== ПрактикУМ: health ==" -ForegroundColor Cyan

try {
    $r = Invoke-RestMethod -Uri "http://127.0.0.1:8000/api/health" -Method Get -TimeoutSec 5
    Write-Host "[backend] OK" -ForegroundColor Green
    $r | ConvertTo-Json -Depth 5
} catch {
    Write-Host "[backend] НЕДОСТУПЕН: $($_.Exception.Message)" -ForegroundColor Red
    $ok = $false
}

try {
    $f = Invoke-WebRequest -Uri "http://127.0.0.1:5173" -UseBasicParsing -TimeoutSec 5
    Write-Host "[frontend] OK ($($f.StatusCode))" -ForegroundColor Green
} catch {
    Write-Host "[frontend] НЕДОСТУПЕН: $($_.Exception.Message)" -ForegroundColor Yellow
}

if (-not $ok) { exit 1 }
