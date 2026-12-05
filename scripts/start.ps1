# Запуск ПрактикУМ (backend + frontend)
$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot

Write-Host "== ПрактикУМ: запуск ==" -ForegroundColor Cyan

# Backend
$backend = Join-Path $root "backend"
if (Test-Path (Join-Path $backend ".venv\Scripts\python.exe")) {
    Write-Host "[backend] uvicorn :8000" -ForegroundColor Yellow
    Start-Process -FilePath (Join-Path $backend ".venv\Scripts\python.exe") `
        -ArgumentList "-m","uvicorn","app.main:app","--host","127.0.0.1","--port","8000" `
        -WorkingDirectory $backend
} else {
    Write-Host "[backend] не найден venv. Сначала .\scripts\install.ps1" -ForegroundColor Red
}

# Frontend
$frontend = Join-Path $root "frontend"
if (Test-Path (Join-Path $frontend "package.json")) {
    Write-Host "[frontend] vite :5173" -ForegroundColor Yellow
    Start-Process -FilePath "npm.cmd" -ArgumentList "run","dev","--","--host","127.0.0.1","--port","5173" -WorkingDirectory $frontend
} else {
    Write-Host "[frontend] не найден frontend/package.json" -ForegroundColor DarkYellow
}

Write-Host "Backend:  http://127.0.0.1:8000" -ForegroundColor Green
Write-Host "Frontend: http://localhost:5173" -ForegroundColor Green
