// Check the saved transcript before embedding any role in the offline page.
// This checks consistency of release files. Use replay.mjs for an actual MCP read.
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {read, root, queries, chapters, digest} from './runner.mjs';
import {matchRule} from '../src/evidence.mjs';

export function saved(role, ref, pin, bundle, sha, verify, cite) {
  const i = Object.keys(queries).indexOf(role);
  assert.ok(i>=0);
  assert.equal(ref.query,queries[role]);
  assert.equal(ref.source,'rules/'+chapters[i]+'/SKILL.md');
  matchRule(role,ref,bundle.receipt);
  assert.deepEqual(bundle.pack,pin);
  assert.equal(bundle.redacted.caller,true);
  assert.equal(verify.redactedCaller,true);
  assert.equal(verify.ok,true);
  assert.equal(verify.integrity,'record-and-replay');
  assert.equal(verify.decision,'allow');
  assert.equal(verify.receiptId,bundle.receipt.receiptId);
  for (const part of [verify,bundle.receipt]) {
    assert.equal(part.stateRoot,pin.stateRoot);
    assert.equal(part.byteSha256,pin.byteSha256);
  }
  assert.equal(cite.bundleSha256,'sha256-'+sha);
  assert.deepEqual(cite.pack,pin);
}

export function archiveFiles() {
  const proof = join(root,'proof');
  const pin = read(join(proof,'pin.json'));
  assert.equal(digest(join(proof,'skills.v5')),pin.byteSha256);
  const index = read(join(proof,'index.json'));
  assert.deepEqual(Object.keys(index).sort(),Object.keys(queries).sort());
  for (const [role,ref] of Object.entries(index)) {
    const bundle = join(proof,role+'.json');
    const verify = read(join(proof,role+'.verify.json'));
    const cite = read(join(proof,role+'.cite.json'));
    saved(role,ref,pin,read(bundle),digest(bundle),verify,cite);
    Object.assign(ref,{verify,cite});
  }
  return {pin,proof:index};
}
