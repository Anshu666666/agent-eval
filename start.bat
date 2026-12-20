@echo off
setlocal
set "EVALLENS_ROOT=%~dp0"
if "%EVALLENS_ROOT:~-1%"=="\" set "EVALLENS_ROOT=%EVALLENS_ROOT:~0,-1%"

if not exist "%EVALLENS_ROOT%\venv\Scripts\uvicorn.exe" (
    echo [ERROR] Python virtualenv not found at "%EVALLENS_ROOT%\venv".
    echo Create the venv and install Python dependencies before running start.bat.
    pause
    exit /b 1
)

if not exist "%EVALLENS_ROOT%\playground\package.json" (
    echo [ERROR] Frontend directory not found at "%EVALLENS_ROOT%\playground".
    pause
    exit /b 1
)

if not exist "%EVALLENS_ROOT%\.env" (
    echo [WARN] Root .env file not found. Copy .env.example to .env for live agent runs.
)

if not exist "%EVALLENS_ROOT%\playground\.env.local" (
    echo [WARN] playground\.env.local not found. Frontend will default to http://localhost:8000.
)

echo Starting EvalLens Backend (FastAPI :8000) in a new terminal...
start "EvalLens Backend (FastAPI :8000)" powershell -NoExit -Command "$Host.UI.RawUI.WindowTitle = 'EvalLens Backend (FastAPI :8000)'; Set-Location -LiteralPath $env:EVALLENS_ROOT; & '.\venv\Scripts\uvicorn.exe' api.main:app --reload --port 8000"

echo Starting EvalLens Frontend (Next.js :3000) in a new terminal...
start "EvalLens Frontend (Next.js :3000)" powershell -NoExit -Command "$Host.UI.RawUI.WindowTitle = 'EvalLens Frontend (Next.js :3000)'; Set-Location -LiteralPath (Join-Path $env:EVALLENS_ROOT 'playground'); if (-not (Test-Path 'node_modules')) { npm install }; npm run dev"

echo.
echo Launched EvalLens in two separate terminals:
echo   Backend  : http://localhost:8000  (API docs: http://localhost:8000/docs)
echo   Frontend : http://localhost:3000
endlocal
