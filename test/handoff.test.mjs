import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {runInNewContext} from 'node:vm';
import {checkedCore} from '../scripts/browser.mjs';
import {read, root} from '../scripts/runner.mjs';
import {archiveFiles} from '../scripts/archive.mjs';
import {inspectReceipts, handoff, compareReport, assignments} from '../src/handoff.mjs';

const sample = key => read(join(root,'cases',key+'.json'));
const captured = key => read(join(root,'results',key+'.json'));
const bytes = readFileSync(join(root,'proof/skills.v5'));
const release = archiveFiles();
for (const [key,ref] of Object.entries(release.proof)) {
  ref.raw = readFileSync(join(root,'proof',key+'.json'),'utf8');
}
// These unit cases isolate the receiver. The full check separately runs real Knolo.
const replay = new Map(Object.values(release.proof).map(p => [p.verify.receiptId,p.verify]));
const core = {
  verify(bundle) { return replay.get(bundle.receipt.receiptId); },
  hash(data) { return createHash('sha256').update(data).digest('hex'); }
};

test('a clean receiver reproduces the three CLI answers, including the cited objects', () => {
  for (const [key,mode] of [['volume','volume'],['crossing','all'],['same-drop','all']]) {
    const manifest = sample(key==='volume'?'crossing':key);
    const checked = inspectReceipts(release,bytes,core,assignments(mode));
    assert.ok(checked.every(r => r.valid && r.matched));
    assert.deepEqual(handoff(manifest,release.pin,checked),captured(key));
  }
});

test('the pinned offline browser code verifies real bytes and agrees with all four CLI reports', () => {
  const page = readFileSync(join(root,'index.html'),'utf8').replaceAll('\r\n','\n');
  const src = checkedCore(page);
  const runtime = runInNewContext(src,{TextEncoder,TextDecoder,Uint8Array,ArrayBuffer});
  for (const [key,mode,route] of [['volume','volume','crossing'],['crossing','all','crossing'],
       ['same-drop','all','same-drop'],['swapped','swap','same-drop']]) {
    const rows = inspectReceipts(release,bytes,runtime,assignments(mode));
    for (const row of rows) {
      assert.ok(row.valid,row.problem);
      assert.deepEqual(JSON.parse(JSON.stringify(row.check)),release.proof[row.received].verify);
    }
    assert.deepEqual(handoff(sample(route),release.pin,rows),captured(key));
  }
  const wrong = new Uint8Array(bytes);
  wrong[0] ^= 1;
  const rows = inspectReceipts(release,wrong,runtime,assignments('all'));
  assert.ok(rows.every(r=>!r.valid && !r.matched));
  assert.equal(handoff(sample('same-drop'),release.pin,rows).decision.verdict,'withheld');
});

test('five valid receipts can leave two mandatory roles uncovered', () => {
  const checked = inspectReceipts(release,bytes,core,assignments('swap'));
  assert.equal(checked.filter(row=>row.valid).length,5);
  assert.deepEqual(checked.filter(row=>!row.matched).map(row=>row.role),['crossing','depth']);
  const report = handoff(sample('same-drop'),release.pin,checked);
  assert.deepEqual(report.decision,{verdict:'withheld',peak:3,capacity:6,missing:['crossing','depth']});
  assert.deepEqual(Object.keys(report.sources),['summary','access','replay']);
  assert.equal(handoff(sample('overflow'),release.pin,checked).decision.verdict,'blocked');
  assert.throws(()=>assignments('invented'));
});

test('failed, stale or unrelated evidence is never counted as a role', () => {
  const clean = release.proof.crossing.verify;
  for (const patch of [{ok:false},{type:'another'},{stateRoot:'other'},{byteSha256:'other'},
    {integrity:'record-and-pins'},{redactedCaller:false},{principal:'other'},{decision:'deny'},
    {version:'v0'},{receiptId:'other'}]) {
    const invalid = {...core,verify:b=>b.receipt.receiptId===clean.receiptId?{...clean,...patch}:core.verify(b)};
    const checked = inspectReceipts(release,bytes,invalid,assignments('all'));
    assert.equal(checked.filter(row=>row.valid).length,4);
    assert.deepEqual(handoff(sample('same-drop'),release.pin,checked).decision.missing,['crossing']);
  }
  const changed = structuredClone(release);
  changed.proof.crossing.raw += ' ';
  assert.ok(!inspectReceipts(changed,bytes,core,assignments('all')).find(r=>r.role==='crossing').valid);
  const failed = inspectReceipts(release,bytes,{...core,verify(){throw Error('unreadable');}},assignments('all'));
  const report = handoff(sample('same-drop'),release.pin,failed);
  assert.deepEqual(report.sources,{});
  assert.equal(report.decision.verdict,'withheld');
  assert.ok(!('peak' in report.screen));
});

test('comparison checks all five sections, tolerates object key order and rejects surplus keys', () => {
  const report = captured('same-drop');
  assert.equal(compareReport(report,Object.fromEntries(Object.entries(report).reverse())),null);
  for (const key of Object.keys(report)) {
    const other = structuredClone(report);
    other[key].extra = 1;
    assert.equal(compareReport(report,other),key);
  }
  for (const other of [null,[],{}, {...report,extra:42}]) assert.ok(compareReport(report,other));
  const other = structuredClone(report);
  other.manifest.jobs.reverse();
  assert.equal(compareReport(report,other),'manifest');
});
