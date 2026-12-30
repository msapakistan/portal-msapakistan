@echo off
REM ======================================================================
REM  MSA Pakistan Portal - start on THIS PC only (double-click this file).
REM
REM  LOCAL USE ONLY. This runs the portal in development mode, which turns
REM  off some security checks. Never use it to run a public website.
REM  A real/public server needs NODE_ENV=production and its own long,
REM  random JWT_SECRET, both set in the hosting provider's settings.
REM  Never write a secret in this file: the repository is public.
REM ======================================================================
setlocal
title MSA Pakistan Portal (local)
cd /d "%~dp0"

REM --- 1. Node.js 22 or newer ---
where node >nul 2>nul
if errorlevel 1 goto no_node
node -e "process.exit(parseInt(process.versions.node) >= 22 ? 0 : 1)"
if errorlevel 1 goto old_node

REM --- 2. Packages: installed only when they are missing. Uses pnpm, or the
REM     version pinned in package.json through corepack. Nothing is installed
REM     system-wide. ---
if exist "node_modules\tsx\dist\cli.mjs" goto have_packages
set "PNPM=pnpm"
where pnpm >nul 2>nul
if not errorlevel 1 goto install
set "PNPM=corepack pnpm"
where corepack >nul 2>nul
if errorlevel 1 goto no_pnpm
:install
echo Installing the portal's packages. This happens once and can take a few minutes...
call %PNPM% install --frozen-lockfile
if errorlevel 1 goto install_failed
:have_packages

REM --- 3. Settings for this run only. Values in .env still win. ---
set "NODE_ENV=development"
set "PORTAL_PORT="
for /f %%p in ('node -e "require('dotenv').config({override:true,quiet:true});console.log(parseInt(process.env.PORT)||3000)"') do set "PORTAL_PORT=%%p"
if not defined PORTAL_PORT set "PORTAL_PORT=3000"
set "PORTAL_URL=http://localhost:%PORTAL_PORT%"

REM --- 4. Is something already using the port? 0 = free, 2 = portal, 3 = other ---
node -e "const q=require('http').get(process.env.PORTAL_URL+'/health/live',{agent:false,timeout:5000},r=>{let b='';r.on('data',d=>b+=d).on('end',()=>{process.exitCode=b.includes('uptime')?2:3})});q.on('timeout',()=>{process.exitCode=3;q.destroy()});q.on('error',e=>{if(e.code!=='ECONNREFUSED')process.exitCode=3})"
if errorlevel 3 goto port_busy
if errorlevel 2 goto already_running

echo.
echo  Starting the portal at %PORTAL_URL%
echo  Your browser opens by itself when it is ready.
echo.
echo  KEEP THIS WINDOW OPEN while you use the portal.
echo  To stop the portal, press Ctrl+C or close this window.
echo.

REM --- 5. Open the browser once the server answers (gives up after 3 minutes) ---
start "" /b node -e "const u=process.env.PORTAL_URL,end=Date.now()+180000;function again(){if(Date.now()<end)setTimeout(check,1000)}function check(){require('http').get(u+'/health/live',{agent:false},r=>{r.resume();if(r.statusCode===200)require('child_process').exec('start '+u);else again()}).on('error',again)}check()"

REM --- 6. Run the portal: the same server as "pnpm dev", but without watch mode,
REM     which can hang on Windows before the server starts. ---
node "node_modules\tsx\dist\cli.mjs" server/_core/index.ts
echo.
echo  The portal has stopped. If you did not stop it yourself, the reason
echo  is in the messages above.
goto end

:already_running
echo The portal is already running at %PORTAL_URL% - opening it.
start "" "%PORTAL_URL%"
goto end

:port_busy
echo Another program is already using port %PORTAL_PORT%, so the portal cannot start.
echo Close that program, then run this file again.
goto end

:no_node
echo Node.js is not installed. Install version 22 or newer from
echo https://nodejs.org and then run this file again.
goto end

:old_node
echo This portal needs Node.js 22 or newer. This PC has:
node -v
echo Install the newer version from https://nodejs.org and run this file again.
goto end

:no_pnpm
echo pnpm is not installed. See https://pnpm.io/installation and then
echo run this file again.
goto end

:install_failed
echo.
echo The packages could not be installed. The reason is in the messages above.

:end
echo.
pause
