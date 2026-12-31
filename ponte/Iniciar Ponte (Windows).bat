@echo off
cd /d "%~dp0"
where node >nul 2>nul || (echo Instale o Node.js em https://nodejs.org e rode de novo. & pause & exit /b)
if not exist node_modules\usb call npm install
start "" http://localhost:9911
node ponte.js
pause
