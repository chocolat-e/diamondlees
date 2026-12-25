@echo off
cd /d "%~dp0"
node -e "process.exit(+process.versions.node.split('.')[0]>=20?0:1)" >nul 2>nul
if errorlevel 1 (
  echo.
  echo  May chua co Node.js ban 20 tro len.
  echo  Tai va cai tai: https://nodejs.org  ^(chon ban LTS, bam Next den het^)
  echo  Cai xong thi mo lai file nay.
  echo.
  pause
  exit /b 1
)
start "Quan ly dong tien - xem thu" /min node server\server.js --demo
