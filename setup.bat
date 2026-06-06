@echo off
setlocal EnableExtensions EnableDelayedExpansion

chcp 65001 >nul 2>&1
cd /d "%~dp0"

set "NO_PAUSE=0"
if /i "%~1"=="--no-pause" set "NO_PAUSE=1"

call :section "Arkhe Core Setup"

where docker >nul 2>&1
if errorlevel 1 (
  call :print_red "ERRO: Docker Desktop nao detectado."
  call :pause_if_needed
  exit /b 1
)

docker info >nul 2>&1
if errorlevel 1 (
  call :print_yellow "Docker nao esta pronto. Tentando abrir o Docker Desktop..."
  call :start_docker_desktop
  call :wait_for_docker
  if errorlevel 1 (
    call :print_red "ERRO: Docker Desktop nao ficou disponivel."
    call :pause_if_needed
    exit /b 1
  )
)

set "COMPOSE_CMD=docker compose"
docker compose version >nul 2>&1
if errorlevel 1 (
  docker-compose version >nul 2>&1
  if errorlevel 1 (
    call :print_red "ERRO: Docker Compose nao detectado."
    call :pause_if_needed
    exit /b 1
  )
  set "COMPOSE_CMD=docker-compose"
)

call :section "Docker"
%COMPOSE_CMD% up -d
if errorlevel 1 (
  call :print_red "ERRO: Falha ao subir a stack Docker."
  call :pause_if_needed
  exit /b 1
)

call :section "Postgres"
set /a WAIT_CYCLES=0
:wait_health
for /f "usebackq delims=" %%S in (`docker inspect --format "{{.State.Health.Status}}" arkhe-core-postgres 2^>nul`) do set "PG_STATUS=%%S"
if /i "!PG_STATUS!"=="healthy" goto postgres_ready
set /a WAIT_CYCLES+=1
if !WAIT_CYCLES! GTR 180 (
  call :print_red "ERRO: Timeout no healthcheck do Postgres."
  call :pause_if_needed
  exit /b 1
)
timeout /t 2 /nobreak >nul
goto wait_health

:postgres_ready
call :print_green "Postgres healthy."

where node >nul 2>&1
if errorlevel 1 (
  call :print_red "ERRO: Node.js nao detectado."
  call :pause_if_needed
  exit /b 1
)

call :section "Dependencies"
call npm install
if errorlevel 1 (
  call :print_red "ERRO: npm install falhou."
  call :pause_if_needed
  exit /b 1
)

if not exist ".env" (
  if not exist ".env.example" (
    call :print_red "ERRO: .env.example nao encontrado."
    call :pause_if_needed
    exit /b 1
  )
  copy /y ".env.example" ".env" >nul
)

call :section "Prisma"
call npx prisma generate
if errorlevel 1 (
  call :print_red "ERRO: prisma generate falhou."
  call :pause_if_needed
  exit /b 1
)

call npx prisma migrate dev --name init
if errorlevel 1 (
  call :print_red "ERRO: prisma migrate dev falhou."
  call :pause_if_needed
  exit /b 1
)

call :section "Start"
call :print_green "Ambiente pronto. Iniciando o core..."
call npm run start:dev
if errorlevel 1 (
  call :print_red "ERRO: Falha ao iniciar a aplicacao."
  call :pause_if_needed
  exit /b 1
)

call :print_green "Script finalizado com sucesso."
call :pause_if_needed
exit /b 0

:section
echo.
echo ==^> %~1
goto :eof

:print_green
echo %~1
goto :eof

:print_red
echo %~1
goto :eof

:print_yellow
echo %~1
goto :eof

:pause_if_needed
if "%NO_PAUSE%"=="0" pause
goto :eof

:start_docker_desktop
if exist "%ProgramFiles%\Docker\Docker\Docker Desktop.exe" (
  start "" "%ProgramFiles%\Docker\Docker\Docker Desktop.exe"
  goto :eof
)
if exist "%ProgramFiles(x86)%\Docker\Docker\Docker Desktop.exe" (
  start "" "%ProgramFiles(x86)%\Docker\Docker\Docker Desktop.exe"
  goto :eof
)
start "" "Docker Desktop"
goto :eof

:wait_for_docker
set /a DOCKER_WAIT=0
:docker_wait_loop
docker info >nul 2>&1
if not errorlevel 1 exit /b 0
set /a DOCKER_WAIT+=1
if !DOCKER_WAIT! GTR 60 exit /b 1
timeout /t 2 /nobreak >nul
goto docker_wait_loop
