# Fix: "Erreur lors de l'enregistrement" - Database Migration Guide

## Problem
The Porte module shows "Erreur lors de l'enregistrement" when trying to register a truck because the database schema hasn't been updated to make the `productType` field optional.

## Solution Overview
The Prisma schema has been updated to make `productType` optional (`String?`), but this change needs to be applied to the actual SQLite database through a migration.

---

## Method 1: Double-Click the Batch File (Easiest)

1. **Navigate to the project folder:**
   ```
   c:\Users\oooh\Desktop\Omar's Project\holcim-trucks\
   ```

2. **Double-click the file:**
   ```
   run-prisma-migration.bat
   ```

3. **Wait for the migration to complete** - You should see success messages

4. **Restart your Next.js dev server** and test the form

---

## Method 2: Manual Command (Recommended)

### Step 1: Open Command Prompt
- Press `Windows Key + R`
- Type: `cmd`
- Press `Enter`

### Step 2: Navigate to Project Directory
```cmd
cd "c:\Users\oooh\Desktop\Omar's Project\holcim-trucks"
```

### Step 3: Run the Migration
```cmd
npx prisma migrate dev --name make_productType_optional
```

### Step 4: Confirm
- If prompted to continue, press `Enter`
- Wait for the migration to complete

### Step 5: Restart Development Server
```cmd
npm run dev
```

---

## Method 3: Using PowerShell (If cmd doesn't work)

### Step 1: Open PowerShell as Administrator
- Press `Windows Key`
- Type: `PowerShell`
- Right-click → "Run as Administrator"

### Step 2: Set Execution Policy (Temporary)
```powershell
Set-ExecutionPolicy -ExecutionPolicy RemoteSigned -Scope CurrentUser
```

### Step 3: Navigate and Run
```powershell
cd "c:\Users\oooh\Desktop\Omar's Project\holcim-trucks"
npx prisma migrate dev --name make_productType_optional
```

---

## Expected Output

When the migration runs successfully, you should see:

```
Environment variables loaded from .env
Prisma schema loaded from prisma\schema.prisma
Datasource "db": SQLite database "dev.db" at "file:./dev.db"

Applying migration `20260429000000_make_productType_optional`

The following migration(s) have been created and applied from new schema changes:

prisma\migrations/
  └─ 20260429000000_make_productType_optional/
    └─ migration.sql

Your database is now in sync with your schema.

✔ Generated Prisma Client (v6.19.3) to .\node_modules\@prisma\client in XXXms
```

---

## What Changed in the Database

### Before Migration
```sql
"productType" TEXT NOT NULL
```
- Required field - must have a value
- Form fails if productType is not provided

### After Migration
```sql
"productType" TEXT
```
- Optional field - can be NULL
- Form works without productType (uses quality instead)

---

## Verification Steps

After running the migration:

1. ✅ Start the Next.js dev server: `npm run dev`
2. ✅ Navigate to the Porte page: `http://localhost:3000/porte`
3. ✅ Click "Nouveau Camion"
4. ✅ Fill in the form (WITHOUT filling a product type field - it doesn't exist anymore)
5. ✅ Select a quality (Swari, Perfecto, Blindée, or Prefa)
6. ✅ Click "Enregistrer le camion"
7. ✅ You should see: "Camion enregistre avec succes!"

---

## Troubleshooting

### Error: "npx is not recognized"
**Solution:** Node.js is not in your PATH
1. Check if Node.js is installed: Look in `C:\Program Files\nodejs\`
2. Add to PATH or reinstall Node.js from https://nodejs.org/
3. Restart Command Prompt and try again

### Error: "Cannot find module 'prisma'"
**Solution:** Install dependencies
```cmd
npm install
```

### Error: "Database is not in sync"
**Solution:** Reset the database (WARNING: This deletes all data!)
```cmd
npx prisma migrate reset
npm run seed
```

### Error: "SQLITE_BUSY: database is locked"
**Solution:** Close any applications using the database
1. Stop the Next.js dev server (Ctrl+C)
2. Close any database viewers
3. Run the migration again

---

## Files Created for This Migration

1. **prisma/migrations/20260429000000_make_productType_optional/migration.sql**
   - SQL migration script

2. **run-prisma-migration.bat**
   - Windows batch file to run migration

3. **MIGRATION-SOLUTION.md**
   - This comprehensive guide

4. **apply-migration.ts**
   - TypeScript migration helper (alternative method)

5. **run-migration.js**
   - Node.js direct SQLite migration (fallback method)

---

## Need More Help?

If none of these methods work, you can:
1. Check the Prisma documentation: https://www.prisma.io/docs/concepts/components/prisma-migrate
2. Review the migration SQL file in `prisma/migrations/20260429000000_make_productType_optional/migration.sql`
3. Try running the SQL directly using a SQLite browser tool

---

## Summary

✓ **Schema Change:** `productType` is now optional in Prisma schema
✓ **Migration File:** Created and ready to apply
✓ **Database:** Needs to be updated (run one of the methods above)
✓ **Result:** Porte form will work without errors

**Choose the easiest method for you and run the migration!**
