const { execFileSync } = require('child_process');
const path = require('path');
const cwd = path.resolve(__dirname);
try {
  execFileSync('C:\\Program Files\\nodejs\\npm.cmd', ['run', 'build'], {
    cwd,
    stdio: 'inherit',
  });
  process.exit(0);
} catch (error) {
  console.error('Build failed:', error.message);
  if (error.stdout) process.stdout.write(error.stdout);
  if (error.stderr) process.stderr.write(error.stderr);
  process.exit(error.status || 1);
}
