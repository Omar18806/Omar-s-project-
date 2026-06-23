const fs = require('fs');
const ts = require('typescript');
const lines = fs.readFileSync('src/app/logistique/page.tsx', 'utf8').split('\n');
const snippet = lines.slice(481, 613).join('\n');
const source = 'const x = (<>' + snippet + '</>);';
const res = ts.transpileModule(source, {
  compilerOptions: { jsx: ts.JsxEmit.Preserve, target: ts.ScriptTarget.ES2020 },
  reportDiagnostics: true,
  fileName: 'snippet.tsx',
});
if (res.diagnostics && res.diagnostics.length) {
  for (const diag of res.diagnostics) {
    const message = ts.flattenDiagnosticMessageText(diag.messageText, '\n');
    if (diag.file && typeof diag.start === 'number') {
      const { line, character } = diag.file.getLineAndCharacterOfPosition(diag.start);
      console.error(`snippet.tsx:${line + 1}:${character + 1}: ${message}`);
    } else {
      console.error(message);
    }
  }
  process.exit(1);
}
console.log('snippet OK');
