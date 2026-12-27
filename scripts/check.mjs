import {spawnSync} from 'node:child_process';
import {join} from 'node:path';
import {readdirSync} from 'node:fs';
import assert from 'node:assert/strict';
import {root, read} from './runner.mjs';

function run(args, silent=false) {
  const result = spawnSync(process.execPath,args,{
    cwd:root, encoding:'utf8', timeout:120000, windowsHide:true, maxBuffer:2**22,
  });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error([result.stderr,result.stdout].join('\n'));
  if (!silent) process.stdout.write(result.stdout);
  return result.stdout;
}
const tests = readdirSync(join(root,'test')).filter(f=>f.endsWith('.test.mjs')).map(f=>'test/'+f);
run(['--test','--test-concurrency=1',...tests]);
run(['scripts/render.mjs','--check',...process.argv.slice(2)]);
if (process.argv[2] === '--local') {
  console.log('Pure Node checks complete. MCP and CLI replay skipped.');
} else {
  run(['--test','test/handoff-cli.mjs']);
  for (const [key,args] of [
    ['volume',['--volume-only']],['crossing',[]],['same-drop',['cases/same-drop.json']],
    ['swapped',['cases/same-drop.json','--swap']],
  ]) {
    const response = JSON.parse(run(['scripts/replay.mjs',...args],true));
    assert.deepEqual(response,read(join(root,'results',key+'.json')));
    console.log(key, response.decision.verdict, 'matches release,', Object.keys(response.sources).length, 'matched sources');
  }
  run(['scripts/build.mjs']);
  console.log('Verified release receipts, replayed the four answers and rebuilt the pack.');
}
