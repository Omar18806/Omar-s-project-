@echo off
echo ========================================
echo FULL DIAGNOSTIC & FIX SCRIPT
echo ========================================
echo.

cd /d "%~dp0"

echo [1/6] Checking Prisma schema...
echo.
findstr "productType" prisma\schema.prisma
echo.

echo [2/6] Checking database file...
if exist prisma\dev.db (
    echo ✓ Database file exists: prisma\dev.db
) else (
    echo ✗ Database file NOT FOUND
)
echo.

echo [3/6] Checking Prisma migration status...
npx prisma migrate status
echo.

echo [4/6] Clearing Next.js cache...
if exist .next (
    rmdir /s /q .next
    echo ✓ .next cache cleared
) else (
    echo .next directory does not exist
)
echo.

echo [5/6] Regenerating Prisma Client...
npx prisma generate
echo.

echo [6/6] Checking TypeScript build info...
if exist tsconfig.tsbuildinfo (
    echo ⚠ TypeScript build cache exists - will be rebuilt on next dev start
) else (
    echo ✓ No TypeScript build cache
)
echo.

echo ========================================
echo DIAGNOSTIC COMPLETE
echo ========================================
echo.
echo Next steps:
echo 1. Run: npm run dev
echo 2. Open browser to: http://localhost:3000/porte
echo 3. Try to register a truck
echo 4. Check the terminal for errors
echo.
echo If you still get errors, copy the EXACT error message
echo from the terminal and share it.
pause
