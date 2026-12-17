import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
let ts;
try { ts = require('typescript'); }
catch {
  const globalTs = '/opt/nvm/versions/node/v22.16.0/lib/node_modules/typescript/lib/typescript.js';
  if (!fs.existsSync(globalTs)) throw new Error('TypeScript is not installed. Run npm install before syntax validation.');
  ts = require(globalTs);
}

function collect(directory) {
  return fs.readdirSync(directory, { withFileTypes: true }).flatMap(entry => {
    const full = path.join(directory, entry.name);
    if (entry.isDirectory()) return collect(full);
    return /\.tsx?$/.test(entry.name) && !entry.name.endsWith('.d.ts') ? [full] : [];
  });
}

const files = collect(path.join(root, 'src'));
const failures = [];
for (const file of files) {
  const source = fs.readFileSync(file, 'utf8');
  const result = ts.transpileModule(source, {
    fileName: file,
    reportDiagnostics: true,
    compilerOptions: {
      target: ts.ScriptTarget.ES2020,
      module: ts.ModuleKind.ESNext,
      jsx: ts.JsxEmit.ReactJSX,
      strict: true,
      isolatedModules: true,
    },
  });
  for (const diagnostic of result.diagnostics ?? []) {
    const message = ts.flattenDiagnosticMessageText(diagnostic.messageText, '\n');
    failures.push(`${path.relative(root, file)}: ${message}`);
  }
}

if (failures.length) {
  console.error(`Syntax validation failed (${failures.length} diagnostic(s)):`);
  failures.forEach(item => console.error(` - ${item}`));
  process.exitCode = 1;
} else {
  console.log(`Syntax validation passed: ${files.length} TypeScript/TSX files, 0 syntax diagnostics.`);
}
