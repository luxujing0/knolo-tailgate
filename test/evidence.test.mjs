import { test } from 'node:test';
import assert from 'node:assert/strict';
import { read, root, digest } from '../scripts/runner.mjs';
import { join } from 'node:path';
import { matchRule, answer, required } from '../src/evidence.mjs';
import { saved, archiveFiles } from '../scripts/archive.mjs';

const example = n => read(join(root,'cases',n+'.json'));
const proof = n => read(join(root,'proof',n+'.json'));
const index = proof('index');

test('page generation rejects failed, mismatched and off-topic saved evidence', () => {
  archiveFiles();
  const args = ['crossing',index.crossing,proof('pin'),proof('crossing'),
    digest(join(root,'proof/crossing.json')),proof('crossing.verify'),proof('crossing.cite')];
  for (const edit of [
    a => {a[5].ok=false;},
    a => {a[5].decision='deny';},
    a => {a[5].stateRoot='wrong release';},
    a => {a[3].receipt.query='another rule';},
    a => {a[3].redacted.caller=false;},
    a => {a[6].bundleSha256='unrelated';},
    a => {a[1]=index.summary;},
    a => {a[5]=proof('summary.verify');},
    a => {a[1].source='rules/05-summary/SKILL.md';},
  ]) {
    const fields=structuredClone(args);
    edit(fields);
    assert.throws(()=>saved(...fields));
  }
});

test('five queries in one image, twenty wrong role assignments refused', () => {
  assert.deepEqual(Object.keys(index).sort(), [...required,'summary'].sort());
  const pin = proof('pin');
  assert.equal(digest(join(root,'proof','skills.v5')),pin.byteSha256);
  for (const n of Object.keys(index)) {
    const bundle = proof(n);
    const cite = proof(n+'.cite');
    const verify = proof(n+'.verify');
    assert.equal(verify.ok,true);
    assert.equal(verify.receiptId,bundle.receipt.receiptId);
    assert.equal(verify.redactedCaller,true);
    assert.deepEqual(cite.pack,pin);
    assert.equal(cite.bundleSha256,'sha256-'+digest(join(root,'proof',n+'.json')));
    for (const [role,ref] of Object.entries(index)) {
      if (role === n) matchRule(role,ref,bundle.receipt);
      else assert.throws(() => matchRule(role,ref,bundle.receipt), /does not cover/);
    }
  }
});

test('every incomplete set withholds positive clearance even with a passing volume check', () => {
  const roles = [...required,'summary'];
  for (let mask=0; mask<32; mask++) {
    const take = roles.filter((_,i) => mask & (1 << i));
    const enough = required.every(role => take.includes(role));
    for (const [name,full] of [['same-drop','feasible'],['crossing','blocked']]) {
      const result = answer(example(name), take);
      assert.equal(result.verdict,enough ? full : 'withheld');
      if (!enough) assert.ok(!('history' in result));
    }
  }
  assert.equal(answer(example('overflow'),['summary']).verdict,'blocked');
  assert.equal(answer(example('overflow'),[]).verdict,'withheld');
  assert.equal(answer(example('same-drop'),['access','access','access','access']).verdict,'withheld');
  assert.throws(() => answer({depth:'2'}, []), TypeError);
});
