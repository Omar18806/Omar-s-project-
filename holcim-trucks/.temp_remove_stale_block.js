const fs = require('fs');
const path = require('path');
const filePath = path.join(__dirname, 'src', 'app', 'logistique', 'page.tsx');
const lines = fs.readFileSync(filePath, 'utf8').split(/\r?\n/);
const startIndex = lines.findIndex((line) => line.trim() === '{renderTruckList()}');
if (startIndex === -1) {
  throw new Error('Could not find renderTruckList() marker');
}
let endIndex = -1;
for (let i = startIndex + 1; i < lines.length; i++) {
  if (lines[i].trim() === '<div>' && lines[i + 1] && lines[i + 1].trim() === '{selectedTruck ? (') {
    endIndex = i - 1;
    break;
  }
}
if (endIndex === -1) {
  throw new Error('Could not find selectedTruck section after renderTruckList()');
}
const newLines = lines.slice(0, startIndex + 1).concat(lines.slice(endIndex + 1));
fs.writeFileSync(filePath, newLines.join('\n'));
console.log('Removed stale block from line', startIndex + 2, 'to', endIndex + 1);
