const fs = require('fs');
const ts = require('typescript');
const lines = fs.readFileSync('src/app/logistique/page.tsx', 'utf8').split('\n');
const newSource = lines.slice(0, 615).concat(['        <div>PLACEHOLDER</div>']).concat(lines.slice(772)).join('\n');
const res = ts.transpileModule(newSource, {
  compilerOptions: { jsx: ts.JsxEmit.Preserve, target: ts.ScriptTarget.ES2020 },
  reportDiagnostics: true,
  fileName: 'page.tsx',
});
if (res.diagnostics.length) {
  res.diagnostics.forEach((d) => {
    const message = ts.flattenDiagnosticMessageText(d.messageText, '\n');
    if (d.file && typeof d.start === 'number') {
      const pos = d.file.getLineAndCharacterOfPosition(d.start);
      console.error(`${pos.line + 1}:${pos.character + 1}: ${message}`);
    } else {
      console.error(message);
    }
  });
  process.exit(1);
}
console.log('reduced OK');
