@echo off
cd /d "%~dp0"
echo.
echo Holcim Trucks - starting dev server...
echo When you see "Ready", open: http://localhost:3000
echo Press Ctrl+C to stop the server.
echo.
set HOSTNAME=127.0.0.1
npm run dev
pause
