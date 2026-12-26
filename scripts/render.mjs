import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { root, read } from './runner.mjs';
import { archiveFiles } from './archive.mjs';

const text = file => readFileSync(join(root,file),'utf8').replaceAll('\r\n','\n');
const data = file => read(join(root,file));
const cases = ['crossing','same-drop','long-loop','fan','overflow','tight','turnaround'];
const examples = Object.fromEntries(cases.map(n => [n,data('cases/'+n+'.json')]));
const {pin,proof} = archiveFiles();
for (const [role, ref] of Object.entries(proof)) {
  ref.text = text(ref.source).trim().split('\n\n').slice(2).join('\n\n');
}
const bundle = ['src/route.mjs','src/evidence.mjs','src/trials.mjs','site/van.js','site/app.js']
  .map(file => text(file).replace(/^import .*;\n/gm,'').replace(/^export /gm,'')).join('\n');
const seed = JSON.stringify({examples,pin,proof}).replaceAll('<','\\u003c');
const html = text('site/template.html').replace('/*__CSS__*/',() => text('site/style.css'))
  .replace('/*__BUNDLE__*/',() => "(() => {\n'use strict';\nconst archive = " + seed + ';\n' + bundle + '\n})();');
if (process.argv[2] === '--check') {
  if (text('index.html') !== html) throw new Error('Run node scripts/render.mjs to refresh index.html');
} else {
  writeFileSync(join(root,'index.html'),html);
}
console.log('Single-file demo: '+Buffer.byteLength(html)+' bytes.');
