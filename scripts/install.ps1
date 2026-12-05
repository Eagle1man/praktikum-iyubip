# Установка зависимостей ПрактикУМ (Windows PowerShell 5.1+)
$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot

Write-Host "== ПрактикУМ: установка ==" -ForegroundColor Cyan

# Backend
if (Test-Path (Join-Path $root "backend\pyproject.toml")) {
    Write-Host "[backend] python venv + deps" -ForegroundColor Yellow
    Push-Location (Join-Path $root "backend")
    if (-not (Test-Path ".venv")) { python -m venv .venv }
    .\.venv\Scripts\python.exe -m pip install --upgrade pip
    .\.venv\Scripts\python.exe -m pip install -e ".[dev]"
    Pop-Location
} else {
    Write-Host "[backend] пропуск: backend/pyproject.toml не найден" -ForegroundColor DarkYellow
}

# Frontend
if (Test-Path (Join-Path $root "frontend\package.json")) {
    Write-Host "[frontend] npm install" -ForegroundColor Yellow
    Push-Location (Join-Path $root "frontend")
    npm install
    Pop-Location
} else {
    Write-Host "[frontend] пропуск: frontend/package.json не найден" -ForegroundColor DarkYellow
}

# .env
$envFile = Join-Path $root ".env"
$envExample = Join-Path $root ".env.example"
if ((-not (Test-Path $envFile)) -and (Test-Path $envExample)) {
    Copy-Item $envExample $envFile
    Write-Host "[env] создан .env из .env.example" -ForegroundColor Green
}

Write-Host "Готово." -ForegroundColor Green
