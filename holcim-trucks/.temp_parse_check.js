const fs = require('fs');
const ts = require('typescript');
const filePath = 'src/app/logistique/page.tsx';
const source = fs.readFileSync(filePath, 'utf8');
const res = ts.transpileModule(source, {
  compilerOptions: { jsx: ts.JsxEmit.Preserve, target: ts.ScriptTarget.ES2020 },
  reportDiagnostics: true,
  fileName: filePath,
});
if (res.diagnostics && res.diagnostics.length) {
  for (const diag of res.diagnostics) {
    const message = ts.flattenDiagnosticMessageText(diag.messageText, '\n');
    if (diag.file && typeof diag.start === 'number') {
      const { line, character } = diag.file.getLineAndCharacterOfPosition(diag.start);
      console.error(`${filePath}:${line + 1}:${character + 1}: ${message}`);
    } else {
      console.error(message);
    }
  }
  process.exit(1);
}
console.log('TS parse OK');
