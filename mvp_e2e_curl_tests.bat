@echo off
setlocal EnableExtensions

rem ============================================================
rem Arkhe Core - MVP E2E smoke tests (Windows .bat + curl)
rem This .bat delegates the logic to PowerShell for reliability.
rem Prereqs:
rem - API running and DB migrated
rem - .env configured with ADMIN_AUTH_* and WEBHOOK_PROVIDER_FAKE_PSP_SECRET
rem - Set ADMIN_PASSWORD env var (admin plaintext password)
rem ============================================================

if "%BASE_URL%"=="" set "BASE_URL=http://localhost:3000/api/v1"
if "%ADMIN_USERNAME%"=="" set "ADMIN_USERNAME=admin"
if "%ADMIN_PASSWORD%"=="" (
  echo [ERRO] Defina ADMIN_PASSWORD.
  echo [DICA] set ADMIN_PASSWORD=... ^&^& cmd /c mvp_e2e_curl_tests.bat
  pause
  exit /b 1
)

powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0mvp_e2e_curl_tests.ps1"
set "RC=%ERRORLEVEL%"
if not "%RC%"=="0" (
  echo.
  echo [ERRO] Script falhou. rc=%RC%
  pause
  exit /b %RC%
)

echo.
echo [OK] MVP E2E tests concluido.
pause
exit /b 0
