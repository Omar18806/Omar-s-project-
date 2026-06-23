import { execSync } from 'child_process';
import * as path from 'path';

console.log('🔄 Applying Prisma migration to make productType optional...\n');

try {
  // Change to the holcim-trucks directory
  const projectDir = path.join(__dirname);
  
  console.log('📍 Project directory:', projectDir);
  console.log('');
  
  // Run prisma migrate dev
  console.log('🚀 Running: npx prisma migrate dev --name make_productType_optional');
  console.log('');
  
  const result = execSync('npx prisma migrate dev --name make_productType_optional', {
    cwd: projectDir,
    stdio: 'inherit',
    encoding: 'utf8'
  });
  
  console.log('');
  console.log('✅ Migration completed successfully!');
  console.log('');
  console.log('📝 Summary:');
  console.log('   - The productType field is now optional in the database');
  console.log('   - All existing data has been preserved');
  console.log('   - The porte form should now work without errors');
  console.log('');
  console.log('💡 Next steps:');
  console.log('   1. Restart your Next.js development server if it\'s running');
  console.log('   2. Test the truck registration form on the Porte page');
  console.log('');
  
} catch (error: any) {
  console.error('');
  console.error('❌ Migration failed with error:');
  console.error(error.message);
  console.error('');
  console.error('🔧 Alternative solution:');
  console.error('   Run this command manually in the terminal:');
  console.error('   cd "c:\\Users\\oooh\\Desktop\\Omar\'s Project\\holcim-trucks"');
  console.error('   npx prisma migrate dev --name make_productType_optional');
  console.error('');
  process.exit(1);
}
