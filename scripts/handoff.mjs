// Receive a packet without trusting its slot labels. Local search is opt-in.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { archiveFiles, saved } from './archive.mjs';
import { digest, read, root, sandbox, tools, write } from './runner.mjs';
import { assignments, decodeInput, handoff, inspectTransfer, makeTransfer, repairTransfer } from '../src/handoff.mjs';
import { validate } from '../src/route.mjs';

const {values:args, positionals:paths} = parseArgs({
  options:{
    demo:{type:'string'}, manifest:{type:'string'}, export:{type:'string'},
    repair:{type:'boolean'}, report:{type:'boolean'},
  }, allowPositionals:true,
});
if (paths.length!==Number(args.demo===undefined) ||
    (args.demo!==undefined && !['swap','duplicate','shuffle'].includes(args.demo))) {
  throw Error('Usage: node scripts/handoff.mjs (packet.json | --demo swap|duplicate|shuffle) '+
    '[--manifest case.json] [--repair] [--export new-packet.json] [--report]');
}

function openJSON(file, limit) {
  const info = statSync(file);
  if (!info.isFile() || info.size>limit) throw Error('Expected a file up to '+limit+' bytes.');
  return decodeInput(readFileSync(file));
}

const manifest = openJSON(args.manifest ?? join(root,'cases','same-drop.json'),16384);
validate(manifest);
const proof = join(root,'proof');
const image = join(proof,'skills.v5');
const bytes = readFileSync(image);
const release = archiveFiles();
const {pin} = release;
for (const [role,ref] of Object.entries(release.proof)) {
  ref.raw = readFileSync(join(proof,role+'.json'),'utf8');
}
const pkg = join(tools,'node_modules','@knolo','core');
assert.equal(read(join(pkg,'package.json')).version,'6.2.4');
const {verifyKnoloReceiptBundleV1} = await import(pathToFileURL(join(pkg,'dist','index.js')).href);
const core = {
  verify:verifyKnoloReceiptBundleV1,
  hash:data=>createHash('sha256').update(data).digest('hex'),
};
const demos = {
  swap:assignments('swap'),
  duplicate:{...assignments('all'),depth:'crossing'},
  shuffle:{summary:'access',access:'crossing',crossing:'depth',depth:'replay',replay:'summary'},
};
const packet = args.demo ? makeTransfer(release,demos[args.demo]) : openJSON(paths[0],131072);
const {rows,...plan} = inspectTransfer(release,bytes,core,packet);
if (args.export) write(args.export,packet);
const before = handoff(manifest,pin,rows);
const audit = {before,...plan,searches:[]};

// Each missing mandatory role has a distinct query and a single expected result.
async function refill({dir,run,client}, repaired) {
  const config = join(dir,'mount.json');
  const logs = join(dir,'audit');
  mkdirSync(logs);
  run('cli',['mount','add','sha256:'+pin.byteSha256,'--config',config,'--agent','receiver',
    '--id','skills','--path',image,'--policy',join(proof,'policy.json'),'--audit-dir',logs]);
  const m = client(config);
  try {
    await m.connect();
    const {results} = await m.invoke('knolo_verify',{imageId:'skills'});
    assert.equal(results.length,1);
    assert.equal(results[0].byteSha256,pin.byteSha256);
    assert.equal(results[0].stateRoot,pin.stateRoot);
    for (const role of plan.missing) {
      const ref = release.proof[role];
      const {hits} = await m.invoke('knolo_search',{query:ref.query,limit:6,imageIds:['skills']});
      assert.equal(hits.length,1);
      const [hit] = hits;
      assert.equal(hit.objectId,ref.objectId);
      assert.equal(hit.stateRoot,pin.stateRoot);
      assert.match(hit.receiptId,/^qr_[a-f0-9]{24}$/);
      assert.notEqual(hit.receiptId,ref.verify.receiptId);
      const section = await m.invoke('knolo_get',{imageId:'skills',objectId:ref.objectId,stateRoot:pin.stateRoot});
      assert.equal(section.content,hit.excerpt);
      assert.ok(section.content.startsWith('source: skills/'+ref.source.slice(6)+'\nlocator: lines 1-'));
      const text = readFileSync(join(root,ref.source),'utf8').trimEnd();
      assert.equal(section.content.slice(section.content.indexOf('\n\n')+2),text);
      const file = join(dir,role+'.json');
      run('cli',['receipt','export',hit.receiptId,'--config',config,'--out',file,'--redact']);
      const verify = JSON.parse(run('cli',['receipt','verify',file,'--pack',image]));
      const cite = JSON.parse(run('cli',['receipt','cite',file,'--pack',image]));
      saved(role,ref,pin,read(file),digest(file),verify,cite);
      assert.equal(verify.receiptId,hit.receiptId);
      write(join(dir,role+'.verify.json'),verify);
      write(join(dir,role+'.cite.json'),cite);
      repaired.slots[role] = readFileSync(file,'utf8');
      audit.searches.push({role,query:ref.query,receiptId:hit.receiptId,bundleSha256:cite.bundleSha256});
    }
  } finally {
    m.close();
  }
}

if (args.repair) {
  const work = sandbox();
  write(join(work.dir,'before.json'),before);
  const repaired = repairTransfer(release,bytes,core,packet);
  if (plan.missing.length) await refill(work,repaired);
  const checked = inspectTransfer(release,bytes,core,repaired);
  assert.deepEqual(checked.missing,[]);
  assert.deepEqual(checked.moves,[]);
  assert.deepEqual(checked.invalid,[]);
  assert.deepEqual(checked.duplicates,[]);
  assert.equal(checked.optionalMissing,plan.optionalMissing);
  audit.after = handoff(manifest,pin,checked.rows);
  for (const search of audit.searches) {
    assert.equal(audit.after.sources[search.role].bundleSha256,search.bundleSha256);
  }
  audit.artifacts = relative(root,work.dir).split('\\').join('/');
  write(join(work.dir,'repaired.json'),repaired);
  write(join(work.dir,'after.json'),audit.after);
  write(join(work.dir,'audit.json'),audit);
}
console.log(JSON.stringify(args.report ? audit.after ?? before : audit,null,2));
