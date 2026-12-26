// Compile only local static imports of the published receipt verifier. All
// dependencies, including the compiler used by @knolo/box, are locked in tools/.
import {readFileSync} from 'node:fs';
import {join, posix} from 'node:path';
import {createRequire} from 'node:module';
import {createHash} from 'node:crypto';
import {tools, read} from './runner.mjs';

export const start = '/* BEGIN @knolo/core 6.2.4 */\n';
export const end = '\n/* END @knolo/core 6.2.4 */';
// Pin the emitted library for --local. Full checks also recompile from npm.
const expected = 'b189a48fab900a48bc4110bcb232d5ba30468bd57f0de90b918b87d72ecc2f09';
export function checkedCore(html) {
  const from = html.indexOf(start);
  const to = html.indexOf(end);
  const body = html.slice(from + start.length,to);
  const actual = createHash('sha256').update(body).digest('hex');
  if (from<0 || to<=from || actual!==expected) throw Error('Unexpected bundled Knolo runtime: '+actual);
  return body;
}

export function compileCore() {
  const require = createRequire(import.meta.url);
  const ts = require(join(tools,'node_modules/typescript'));
  const dir = join(tools,'node_modules/@knolo/core');
  if (ts.version!=='5.9.3' || read(join(dir,'package.json')).version!=='6.2.4') {
    throw Error('Please install the locked tools first.');
  }
  const modules = new Map();
  function include(file) {
    if (modules.has(file)) return;
    if (!/^[a-z0-9_./-]+\.js$/i.test(file) || file.startsWith('/') || file.includes('..')) {
      throw new Error('Unexpected module path '+file);
    }
    modules.set(file,'');
    const source = readFileSync(join(dir,'dist',file),'utf8');
    const {outputText} = ts.transpileModule(source,{compilerOptions:{
      target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,newLine:ts.NewLineKind.LineFeed,
    }});
    const code = outputText.replace(/\brequire\("([.][^"]+)"\)/g, (_, dep) => {
      const id = posix.join(posix.dirname(file),dep);
      include(id);
      return 'local('+JSON.stringify(id)+')';
    });
    if (/\brequire\s*\(\s*["']|\bimport\s*\(|<\/script/i.test(code)) throw Error('Unexpected import in '+file);
    modules.set(file,code);
  }
  include('receipt_bundle.js');
  const factories = Array.from(modules,([file,code])=>
    JSON.stringify(file)+':function(exports,local){\n'+code+'}').join(',\n');
  return [
    '(() => {','const modules = {',factories,'};',
    'const cache = new Map();',
    'function local(file) {',
    '  if (!cache.has(file)) {',
    '    cache.set(file,{});',
    '    modules[file](cache.get(file),local);',
    '  }',
    '  return cache.get(file);',
    '}',
    "return {verify:local('receipt_bundle.js').verifyKnoloReceiptBundleV1,",
    "        hash:local('utils/sha256.js').sha256Hex};",
    '})()'
  ].join('\n');
}
