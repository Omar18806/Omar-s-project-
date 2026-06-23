@echo off
echo ========================================
echo PRISMA DATABASE MIGRATION
echo ========================================
echo.
echo This script will apply the database migration
echo to fix the "Erreur lors de l'enregistrement" error.
echo.
echo Starting migration...
echo.

cd /d "%~dp0"

echo Current directory: %CD%
echo.

REM Try to run the Prisma migration
echo Running: npx prisma migrate dev --name make_productType_optional
echo.

npx prisma migrate dev --name make_productType_optional

if %errorlevel% equ 0 (
    echo.
    echo ========================================
    echo SUCCESS! Migration completed.
    echo ========================================
    echo.
    echo The productType field is now optional.
    echo.
    echo Next steps:
    echo 1. Restart your Next.js development server
    echo 2. Test the truck registration form
    echo.
) else (
    echo.
    echo ========================================
    echo MIGRATION FAILED
    echo ========================================
    echo.
    echo Please try the following:
    echo.
    echo 1. Make sure Node.js is installed
    echo 2. Open Command Prompt as Administrator
    echo 3. Run these commands manually:
    echo    cd "c:\Users\oooh\Desktop\Omar's Project\holcim-trucks"
    echo    npx prisma migrate dev --name make_productType_optional
    echo.
)

pause
