@echo off
cd /d "%~dp0"
node -e "const [a,b]=process.versions.node.split(String.fromCharCode(46)).map(Number);process.exit(a>22||(a===22&&b>=19)?0:1)" >nul 2>nul || (echo Instale o Node.js LTS, 22.19 ou mais novo, em https://nodejs.org e rode de novo. & pause & exit /b)
if not exist node_modules call npm install --no-audit --no-fund
call npx wrangler whoami 2>nul | findstr /i /c:"logged in" >nul || call npx wrangler login
call npx wrangler deploy
echo.
echo Se deu certo, abra o endereco https://vmslink....workers.dev que aparece acima.
pause
