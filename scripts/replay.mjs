import { readFileSync, mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import assert from 'node:assert/strict';
import { root, read, sandbox, digest } from './runner.mjs';
import { saved } from './archive.mjs';
import { matchRule } from '../src/evidence.mjs';
import { assignments, handoff } from '../src/handoff.mjs';
import { validate } from '../src/route.mjs';

const args = process.argv.slice(2);
const flags = args.filter(p => p.startsWith('-'));
const paths = args.filter(p => !p.startsWith('-'));
if (paths.length > 1 || flags.length > 1 || flags.some(f=>!['--volume-only','--swap'].includes(f))) {
  throw new Error('Usage: node scripts/replay.mjs [manifest.json] [--volume-only | --swap]');
}
const orders = assignments(flags[0]==='--volume-only' ? 'volume' : flags[0]==='--swap' ? 'swap' : 'all');
const path = paths.length ? resolve(paths[0]) : join(root,'cases','crossing.json');
const manifest = read(path);
validate(manifest);
const proof = join(root,'proof');
const image = join(proof,'skills.v5');
const pin = read(join(proof,'pin.json'));
const index = read(join(proof,'index.json'));
assert.equal(digest(image),pin.byteSha256,'Unexpected pack bytes');
const {dir, run, client} = sandbox();
const config = join(dir,'mount.json');
const audit = join(dir,'audit');
mkdirSync(audit);
run('cli',['mount','add','sha256:'+pin.byteSha256,'--config',config,'--agent','receiver',
  '--id','skills','--path',image,'--policy',join(proof,'policy.json'),'--audit-dir',audit]);
const m = client(config);
const rows = [];
try {
  await m.connect();
  const info = await m.invoke('knolo_verify',{imageId:'skills'});
  assert.equal(info.results.length,1);
  assert.equal(info.results[0].stateRoot,pin.stateRoot);
  assert.equal(info.results[0].byteSha256,pin.byteSha256);
  for (const [slot,role] of Object.entries(orders)) {
    const bundle = join(proof,role+'.json');
    const record = read(bundle);
    const ref = index[role];
    const verify = JSON.parse(run('cli',['receipt','verify',bundle,'--pack',image]));
    const cite = JSON.parse(run('cli',['receipt','cite',bundle,'--pack',image]));
    saved(role,ref,pin,record,digest(bundle),verify,cite);
    assert.deepEqual(verify,read(join(proof,role+'.verify.json')));
    assert.deepEqual(cite,read(join(proof,role+'.cite.json')));

    const section = await m.invoke('knolo_get',{imageId:'skills',objectId:ref.objectId,stateRoot:pin.stateRoot});
    assert.ok(section.content.startsWith('source: skills/'+ref.source.slice(6)+'\nlocator: lines 1-'));
    const content = section.content.slice(section.content.indexOf('\n\n') + 2);
    assert.equal(content,readFileSync(join(root,ref.source),'utf8').trimEnd());
    // CLI verification and the MCP read were for the received document. A
    // swapped document still needs to match the requested slot before use.
    if (slot!==role) {
      assert.throws(()=>matchRule(slot,index[slot],record.receipt),/does not cover/);
      continue;
    }
    const source = {receiptId:record.receipt.receiptId, bundleSha256:cite.bundleSha256, objectId:ref.objectId};
    rows.push({role:slot,valid:true,matched:true,source});
  }
} finally {
  m.close();
}
console.log(JSON.stringify(handoff(manifest,pin,rows),null,2));
