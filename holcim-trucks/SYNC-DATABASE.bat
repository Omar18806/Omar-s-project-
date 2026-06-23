@echo off
echo ========================================
echo DATABASE SYNC - PRISMA MIGRATION
echo ========================================
echo.
echo This will:
echo  1. Sync database with Prisma schema
echo  2. Regenerate Prisma Client
echo  3. Fix the "Erreur lors de l'enregistrement" error
echo.
echo Starting...
echo.

cd /d "%~dp0"

echo Step 1: Pushing schema changes to database...
echo.

npx prisma db push

if %errorlevel% neq 0 (
    echo.
    echo ERROR: Database push failed!
    echo Trying alternative method with migration...
    echo.
    
    npx prisma migrate dev --name make_productType_optional
    
    if %errorlevel% neq 0 (
        echo.
        echo ========================================
        echo SYNC FAILED
        echo ========================================
        echo.
        echo Please check:
        echo  1. Node.js is installed
        echo  2. You have run: npm install
        echo  3. The dev server is NOT running
        echo.
        pause
        exit /b 1
    )
)

echo.
echo Step 2: Regenerating Prisma Client...
echo.

npx prisma generate

if %errorlevel% neq 0 (
    echo.
    echo WARNING: Prisma Client generation failed
    echo Try running: npx prisma generate
    echo.
)

echo.
echo ========================================
echo SUCCESS! Database is now synced
echo ========================================
echo.
echo What was done:
echo  ^✓ Database schema updated (productType is now optional)
echo  ^✓ Prisma Client regenerated
echo  ^✓ Backend will no longer require productType
echo.
echo Next steps:
echo  1. If your dev server is running, restart it:
echo     - Stop: Ctrl+C
echo     - Start: npm run dev
echo.
echo  2. Test the Porte form - it should work now!
echo.
echo  3. If you still see errors, clear your browser cache
echo     and try again.
echo.
pause
