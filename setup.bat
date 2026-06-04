@echo off
setlocal EnableExtensions EnableDelayedExpansion

chcp 65001 >nul 2>&1
cd /d "%~dp0"

set "NO_PAUSE=0"
if /i "%~1"=="--no-pause" set "NO_PAUSE=1"

for /f %%e in ('echo prompt $E^| cmd') do set "ESC=%%e"
set "C_RESET=%ESC%[0m"
set "C_CYAN=%ESC%[96m"
set "C_YELLOW=%ESC%[93m"
set "C_GREEN=%ESC%[92m"
set "C_RED=%ESC%[91m"
set "C_GRAY=%ESC%[90m"

call :print_cyan "--- Arkhe Core Infrastructure Setup ---"

call :step "Docker Orchestration"

where docker >nul 2>&1
if errorlevel 1 (
  call :print_red "ERRO: Docker Desktop nao detectado. Por favor, abre o Docker."
  call :pause_if_needed
  exit /b 1
)

docker info >nul 2>&1
if errorlevel 1 (
  call :print_red "ERRO: Docker Desktop nao detectado. Por favor, abre o Docker."
  call :pause_if_needed
  exit /b 1
)

set "COMPOSE_MODE="
docker-compose version >nul 2>&1
if not errorlevel 1 set "COMPOSE_MODE=legacy"
if not defined COMPOSE_MODE (
  docker compose version >nul 2>&1
  if not errorlevel 1 set "COMPOSE_MODE=plugin"
)

if not defined COMPOSE_MODE (
  call :print_red "ERRO: Docker Compose nao detectado. Verifica a instalacao do Docker Desktop."
  call :pause_if_needed
  exit /b 1
)

if /i "%COMPOSE_MODE%"=="legacy" (
  docker-compose up -d
) else (
  docker compose up -d
)
if errorlevel 1 (
  call :print_red "ERRO: Falha ao executar docker compose up -d."
  call :pause_if_needed
  exit /b 1
)

<nul set /p="Aguardando healthcheck do container arkhe-core-postgres"
set "PG_STATUS="
set /a WAIT_CYCLES=0

:wait_health
set "PG_STATUS="
for /f "usebackq delims=" %%S in (`docker inspect --format "{{.State.Health.Status}}" arkhe-core-postgres 2^>nul`) do (
  set "PG_STATUS=%%S"
)

if /i "!PG_STATUS!"=="healthy" goto postgres_ready

set /a WAIT_CYCLES+=1
if !WAIT_CYCLES! GTR 180 (
  call :print_red ""
  call :print_red "ERRO: Timeout no healthcheck do container arkhe-core-postgres."
  call :pause_if_needed
  exit /b 1
)

<nul set /p="%C_GRAY%.%C_RESET%"
timeout /t 2 /nobreak >nul
goto wait_health

:postgres_ready
call :print_green ""
call :print_green "Postgres healthy."

call :step "Node.js e Dependencias"

where node >nul 2>&1
if errorlevel 1 (
  call :print_red "ERRO: Node.js nao detectado. Instala o Node.js antes de continuar."
  call :pause_if_needed
  exit /b 1
)

call npm install
if errorlevel 1 (
  call :print_red "ERRO: Falha ao instalar dependencias com npm install."
  call :pause_if_needed
  exit /b 1
)

call :step "Prisma e Base de Dados"

if not exist ".env" (
  if not exist ".env.example" (
    call :print_red "ERRO: .env.example nao encontrado. Nao foi possivel criar o .env."
    call :pause_if_needed
    exit /b 1
  )
  copy /y ".env.example" ".env" >nul
  if errorlevel 1 (
    call :print_red "ERRO: Falha ao criar .env a partir de .env.example."
    call :pause_if_needed
    exit /b 1
  )
  call :print_green ".env criado a partir de .env.example."
)

call :step "Ajustes de Demo Local"

powershell -NoProfile -ExecutionPolicy Bypass -Command ^
  "$path = '.env';" ^
  "$content = Get-Content $path -ErrorAction Stop;" ^
  "$updates = [ordered]@{" ^
  "  'ENABLE_API_DOCS' = 'true';" ^
  "  'OPS_INTERNAL_API_KEY' = 'change-this-in-local-dev';" ^
  "};" ^
  "foreach ($key in $updates.Keys) {" ^
  "  if ($content -match \"(?m)^$key=\") {" ^
  "    $content = $content -replace \"(?m)^$key=.*$\", \"$key=$($updates[$key])\";" ^
  "  } else {" ^
  "    $content += \"$key=$($updates[$key])\";" ^
  "  }" ^
  "}" ^
  "Set-Content -Path $path -Value $content -Encoding UTF8"
if errorlevel 1 (
  call :print_red "ERRO: Falha ao ajustar .env para demo local."
  call :pause_if_needed
  exit /b 1
)

call :print_green "Demo local ajustada: docs ativas e chave interna configurada."

findstr /b /c:"CORS_ORIGIN=" ".env" >nul 2>&1
if errorlevel 1 (
  >> ".env" echo CORS_ORIGIN=*
  call :print_green "CORS_ORIGIN=* adicionado para permitir o playground em demo local."
)

call npx prisma generate
if errorlevel 1 (
  call :print_red "ERRO: Falha no npx prisma generate."
  call :pause_if_needed
  exit /b 1
)

call npx prisma migrate dev --name init
if errorlevel 1 (
  call :print_red "ERRO: Falha no npx prisma migrate dev --name init."
  call :print_red "Verifica se a DATABASE_URL no .env esta correta: postgresql://arkhe:arkhe_password@localhost:5433/arkhe_core"
  call :print_red "Se o erro for P1000 com credenciais corretas, o volume antigo do Postgres pode estar com outro utilizador/password."
  call :print_red "Executa: docker compose down -v  &&  docker compose up -d"
  call :pause_if_needed
  exit /b 1
)

call :step "Inicializacao da API"
call :print_green "Ambiente pronto. Iniciando aplicacao..."

call :step "Abertura Automatica"
set "ROOT_DIR=%~dp0"
set "PLAYGROUND_PORT=4174"
start "" powershell -NoProfile -WindowStyle Hidden -Command "Set-Location '%ROOT_DIR%'; node scripts/serve-playground.mjs"
start "" powershell -NoProfile -WindowStyle Hidden -Command ^
  "$ErrorActionPreference='Stop';" ^
  "$health='http://localhost:3000/api/v1/ops/health/live';" ^
  "$runtimePortFile=Join-Path '%ROOT_DIR%' '.tmp\playground-port.txt';" ^
  "for ($i=0; $i -lt 180; $i++) {" ^
  "  try { if ((Invoke-WebRequest -UseBasicParsing -TimeoutSec 2 $health).StatusCode -eq 200) { break } } catch {}" ^
  "  Start-Sleep -Seconds 2" ^
  "}" ^
  "for ($i=0; $i -lt 90; $i++) {" ^
  "  if (Test-Path $runtimePortFile) { break }" ^
  "  Start-Sleep -Seconds 1" ^
  "}" ^
  "$playgroundPort = 4174;" ^
  "if (Test-Path $runtimePortFile) { try { $playgroundPort = [int](Get-Content $runtimePortFile -Raw).Trim() } catch {} }" ^
  "Start-Process 'http://localhost:3000/api/v1/docs';" ^
  "Start-Process 'http://localhost:3000/api/v1/reference';" ^
  "$playgroundUrl = 'http://127.0.0.1:' + $playgroundPort + '/?baseUrl=http://localhost:3000/api/v1&autoBootstrap=1';" ^
  "Start-Process $playgroundUrl"

call npm run start:dev
if errorlevel 1 (
  call :print_red "ERRO: Falha ao iniciar a aplicacao com npm run start:dev."
  call :pause_if_needed
  exit /b 1
)

call :print_green "Script finalizado com sucesso."
call :pause_if_needed
exit /b 0

:step
echo.
echo %C_YELLOW%==^> %~1%C_RESET%
goto :eof

:print_cyan
echo %C_CYAN%%~1%C_RESET%
goto :eof

:print_green
echo %C_GREEN%%~1%C_RESET%
goto :eof

:print_red
echo %C_RED%%~1%C_RESET%
goto :eof

:pause_if_needed
if "%NO_PAUSE%"=="0" pause
goto :eof
