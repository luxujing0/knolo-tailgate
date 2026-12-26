import { sandbox, root, write, digest, chapters, queries } from './runner.mjs';
import { join } from 'node:path';
import { mkdirSync, copyFileSync, readFileSync, readdirSync, constants } from 'node:fs';
import assert from 'node:assert/strict';

const {dir, home, run, client} = sandbox();
const src = join(home, 'skills');
const out = join(dir,'box');
const cfg = join(dir,'box.json');
const data = join(dir,'pack');
const dest = join(dir,'proof');
const publish = process.argv[2] === '--freeze';
mkdirSync(dest);
for (const name of chapters) {
  const folder = join(src,name);
  mkdirSync(folder,{recursive:true});
  copyFileSync(join(root,'rules',name,'SKILL.md'),join(folder,'SKILL.md'));
}
write(cfg, {
  grokHome:home, output:out, agentId:'tailgate', autoRebuild:false,
  scopes:{ skills:{roots:[src]}, files:{roots:[]}, memory:{roots:[]}, transcripts:{roots:[]} },
});
run('box',['build','--config',cfg]);
const report = JSON.parse(run('box',['export','--config',cfg,'--out',data,'--license','Apache-2.0']));
assert.equal(report.ok,true);
assert.deepEqual(report.findings,[]);
assert.deepEqual(report.overrides,[]);
assert.deepEqual(report.images.map(i => [i.scope,i.chunks]), [['skills',5]]);
const image = join(dest,'skills.v5');
const policy = join(dest,'policy.json');
copyFileSync(join(data,'skills.v5'), image);
copyFileSync(join(out,'policy.json'),policy);
const pin = {byteSha256:digest(image), stateRoot:report.images[0].stateRoot};
assert.equal(pin.byteSha256, report.images[0].sha256);
write(join(dest,'pin.json'),pin);
const config = join(dir,'receiver.json');
const audit = join(dir,'audit');
mkdirSync(audit);
run('cli',['mount','add','sha256:'+pin.byteSha256,'--path',image,'--policy',policy,'--config',config,
  '--id','skills','--agent','receiver','--audit-dir',audit]);
const m = client(config);
const index = {};
try {
  await m.connect();
  const verified = await m.invoke('knolo_verify',{imageId:'skills'});
  assert.equal(verified.results.length,1);
  assert.equal(verified.results[0].stateRoot,pin.stateRoot);
  assert.equal(verified.results[0].byteSha256,pin.byteSha256);
  for (const [i,[role,query]] of Object.entries(queries).entries()) {
    const answer = await m.invoke('knolo_search',{query,limit:6,imageIds:['skills']});
    const hit = answer.hits[0];
    assert.equal(answer.hits.length,1,role);
    assert.equal(hit.stateRoot,pin.stateRoot);
    assert.match(hit.receiptId,/^qr_[a-f0-9]{24}$/);
    const section = await m.invoke('knolo_get',{imageId:'skills',objectId:hit.objectId,stateRoot:pin.stateRoot});
    const file = chapters[i]+'/SKILL.md';
    const text = readFileSync(join(src,file), 'utf8').trimEnd();
    assert.ok(section.content.startsWith('source: skills/'+file+'\nlocator: lines 1-'));
    assert.equal(section.content.slice(section.content.indexOf('\n\n')+2),text);
    assert.equal(section.content,hit.excerpt);
    index[role] = {source:'rules/'+file, objectId:hit.objectId, query};
    const bundle = join(dest,role+'.json');
    run('cli',['receipt','export',hit.receiptId,'--config',config,'--out',bundle,'--redact']);
    const verify = JSON.parse(run('cli',['receipt','verify',bundle,'--pack',image]));
    const cite = JSON.parse(run('cli',['receipt','cite',bundle,'--pack',image]));
    assert.equal(verify.ok,true);
    assert.equal(verify.receiptId,hit.receiptId);
    assert.equal(cite.bundleSha256,'sha256-'+digest(bundle));
    assert.deepEqual(cite.pack,pin);
    write(join(dest,role+'.verify.json'),verify);
    write(join(dest,role+'.cite.json'),cite);
    console.log(role,hit.receiptId,'verified and cited');
  }
} finally {
  m.close();
}
write(join(dest,'index.json'),index);
const frozen = join(root,'proof');
if (publish) {
  assert.deepEqual(readdirSync(frozen),[], 'Use an empty proof directory for a new release.');
  for (const file of readdirSync(dest)) copyFileSync(join(dest,file),join(frozen,file),constants.COPYFILE_EXCL);
} else {
  for (const file of ['skills.v5','index.json','policy.json','pin.json']) {
    assert.equal(digest(join(frozen,file)),digest(join(dest,file)),'Fresh build differs for '+file);
  }
}
console.log(publish ? 'Captured the first release.' : 'Rebuilt the same pinned image and source map.');
console.log(pin);
