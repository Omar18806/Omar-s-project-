const fs = require('fs');
const ts = require('typescript');
const lines = fs.readFileSync('src/app/logistique/page.tsx', 'utf8').split('\n').slice(615, 772);
const source = 'const x = (<div>' + lines.join('\n') + '</div>);';
const res = ts.transpileModule(source, {
  compilerOptions: { jsx: ts.JsxEmit.Preserve, target: ts.ScriptTarget.ES2020 },
  reportDiagnostics: true,
  fileName: 'selectedSnippet.tsx',
});
if (res.diagnostics && res.diagnostics.length) {
  for (const diag of res.diagnostics) {
    const message = ts.flattenDiagnosticMessageText(diag.messageText, '\n');
    if (diag.file && typeof diag.start === 'number') {
      const { line, character } = diag.file.getLineAndCharacterOfPosition(diag.start);
      console.error(`selectedSnippet.tsx:${line + 1}:${character + 1}: ${message}`);
    } else {
      console.error(message);
    }
  }
  process.exit(1);
}
console.log('selectedSnippet OK');
