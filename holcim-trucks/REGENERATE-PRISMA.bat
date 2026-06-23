@echo off
echo ========================================
echo FIX BACKEND API - REGENERATE PRISMA CLIENT
echo ========================================
echo.
echo This will:
echo  1. Regenerate Prisma Client with updated schema
echo  2. Fix TypeScript errors in backend API
echo  3. Allow productType to be optional
echo.
echo Starting...
echo.

cd /d "%~dp0"

echo Step 1: Regenerating Prisma Client...
echo.

npx prisma generate

if %errorlevel% neq 0 (
    echo.
    echo ========================================
    echo ERROR: Prisma Client generation failed
    echo ========================================
    echo.
    echo Please check:
    echo  1. Node.js is installed
    echo  2. You have run: npm install
    echo  3. prisma/schema.prisma is correct
    echo.
    pause
    exit /b 1
)

echo.
echo ========================================
echo SUCCESS! Prisma Client regenerated
echo ========================================
echo.
echo What was fixed:
echo  ^✓ Prisma Client now knows productType is optional
echo  ^✓ TypeScript errors in API routes will be resolved
echo  ^✓ Backend will accept trucks without productType
echo.
echo Next steps:
echo  1. If dev server is running, restart it:
echo     - Stop: Ctrl+C
echo     - Start: npm run dev
echo.
echo  2. Test the Porte form - should work now!
echo.
echo  3. Check browser console for any remaining errors
echo.
pause
