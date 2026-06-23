@echo off
set "SOURCE=%~dp0"
set "LINK=%USERPROFILE%\holcim-trucks-dev"
if "%SOURCE:~-1%"=="\" set "SOURCE=%SOURCE:~0,-1%"

if exist "%LINK%" (
  echo Junction already exists:
  echo   %LINK%
  goto :instructions
)

mklink /J "%LINK%" "%SOURCE%"
if errorlevel 1 (
  echo Failed to create junction. Try running this file as Administrator once.
  pause
  exit /b 1
)

:instructions
echo.
echo === Fixed: Cursor terminal and this path ===
echo Open THIS folder in Cursor instead of Desktop\Omar's Project:
echo   %LINK%
echo File - Open Folder - paste the path above
echo.
pause
