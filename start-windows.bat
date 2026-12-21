@echo off
title SmartFix - local Firebase
cd /d "%~dp0"
echo.
echo  SmartFix - starting with local Firebase (emulator)
echo  -------------------------------------------------

where node >nul 2>nul
if errorlevel 1 (
  echo  [X] Node.js is not installed. Install it from https://nodejs.org then run this file again.
  pause
  exit /b 1
)
where java >nul 2>nul
if errorlevel 1 (
  echo  [X] Java is not installed. Install Java 21 from https://adoptium.net then run this file again.
  pause
  exit /b 1
)

if not exist node_modules (
  echo  Installing packages, first time only - this takes a few minutes...
  call npm install
  if errorlevel 1 (
    echo  [X] npm install failed. See the messages above.
    pause
    exit /b 1
  )
)

echo  Starting... when you see "SmartFix is running", open http://localhost:5000
start "" cmd /c "timeout /t 45 >nul && start http://localhost:5000"
call npm start
pause
