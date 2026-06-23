// Manual migration script to make productType nullable
const sqlite3 = require('sqlite3').verbose();
const path = require('path');

const dbPath = path.join(__dirname, 'dev.db');
const db = new sqlite3.Database(dbPath);

console.log('Running migration: make productType optional...');

db.serialize(() => {
  // SQLite doesn't support ALTER COLUMN, so we need to recreate the table
  db.run(`PRAGMA foreign_keys=OFF`);
  
  db.run(`CREATE TABLE "new_Truck" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "matricule" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "productType" TEXT,
    "quantity" REAL NOT NULL,
    "arrivalTime" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "appointmentTime" DATETIME,
    "status" TEXT NOT NULL DEFAULT 'EN_ATTENTE',
    "loadingType" TEXT,
    "quality" TEXT,
    "productBreakdown" TEXT,
    "weight" REAL,
    "remarks" TEXT,
    "loadingStart" DATETIME,
    "loadingEnd" DATETIME,
    "gateOpenedAt" DATETIME,
    "paymentBlocked" BOOLEAN NOT NULL DEFAULT false,
    "circuit" TEXT,
    "tare" REAL,
    "bonDeLogon" TEXT,
    "articleCode" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Truck_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
  )`, (err) => {
    if (err) {
      console.error('Error creating new table:', err.message);
      return;
    }
    
    console.log('Created new_Truck table');
    
    // Copy data from old table to new table
    db.run(`INSERT INTO "new_Truck" SELECT * FROM "Truck"`, (err) => {
      if (err) {
        console.error('Error copying data:', err.message);
        return;
      }
      
      console.log('Copied data to new_Truck table');
      
      // Drop old table
      db.run(`DROP TABLE "Truck"`, (err) => {
        if (err) {
          console.error('Error dropping old table:', err.message);
          return;
        }
        
        console.log('Dropped old Truck table');
        
        // Rename new table to old table name
        db.run(`ALTER TABLE "new_Truck" RENAME TO "Truck"`, (err) => {
          if (err) {
            console.error('Error renaming table:', err.message);
            return;
          }
          
          console.log('Renamed new_Truck to Truck');
          
          // Re-enable foreign keys
          db.run(`PRAGMA foreign_key_check`);
          db.run(`PRAGMA foreign_keys=ON`);
          
          console.log('✓ Migration completed successfully!');
          console.log('The productType field is now optional.');
          
          db.close((err) => {
            if (err) {
              console.error('Error closing database:', err.message);
            }
          });
        });
      });
    });
  });
});
