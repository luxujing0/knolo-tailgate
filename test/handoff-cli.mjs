// Full integration check; requires the locked tools. No network or global MCP config.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { digest, read, root, write } from '../scripts/runner.mjs';

function invoke(...args) {
  const p = spawnSync(process.execPath,['scripts/handoff.mjs',...args],
    {cwd:root,encoding:'utf8',timeout:45000,windowsHide:true});
  if (p.error) throw p.error;
  assert.equal(p.status,0,p.stderr);
  return JSON.parse(p.stdout);
}

const scratch = join(root,'.work');
mkdirSync(scratch,{recursive:true});
const tmp = mkdtempSync(join(scratch,'transfer-'));

function checkAudit(audit) {
  const dir = join(root,audit.artifacts);
  assert.deepEqual(read(join(dir,'audit.json')),audit);
  for (const part of ['before','after']) assert.deepEqual(read(join(dir,part+'.json')),audit[part]);
  const records = join(dir,'audit');
  const actual = existsSync(records) ? readdirSync(records).sort() : [];
  assert.deepEqual(actual,audit.searches.map(s=>s.receiptId+'.json').sort());
  const packet = read(join(dir,'repaired.json'));
  for (const {role,query,receiptId,bundleSha256} of audit.searches) {
    const raw = read(join(records,receiptId+'.json'));
    const file = join(dir,role+'.json');
    const verify = read(join(dir,role+'.verify.json'));
    const cite = read(join(dir,role+'.cite.json'));
    assert.equal(raw.query,query);
    assert.equal(raw.receiptId,receiptId);
    assert.equal(verify.ok,true);
    assert.equal(verify.redactedCaller,true);
    assert.equal(verify.receiptId,receiptId);
    assert.equal(cite.bundleSha256,bundleSha256);
    assert.equal(cite.bundleSha256,'sha256-'+digest(file));
    assert.equal(packet.slots[role],readFileSync(file,'utf8'));
    assert.equal(audit.after.sources[role].receiptId,receiptId);
    assert.notEqual(receiptId,read(join(root,'proof',role+'.verify.json')).receiptId);
  }
  return packet;
}

test('CLI preview has no effects on the packet; a five-cycle reuses all evidence', () => {
  const file = join(tmp,'cycle.json');
  const plan = invoke('--demo','shuffle','--export',file);
  const original = digest(file);
  assert.equal(plan.moves.length,5);
  assert.deepEqual(plan.searches,[]);
  assert.equal(plan.before.decision.verdict,'withheld');
  assert.equal(plan.after,undefined);
  assert.equal(plan.artifacts,undefined);
  const result = invoke(file,'--repair');
  assert.equal(digest(file),original);
  assert.deepEqual(result.before,plan.before);
  assert.deepEqual(result.searches,[]);
  assert.deepEqual(result.after,read(join(root,'results','same-drop.json')));
  checkAudit(result);
  assert.deepEqual(invoke('--demo','swap','--report'),read(join(root,'results','swapped.json')));
});

test('a duplicated crossing receipt triggers exactly one real search, then a clean replay', () => {
  const file = join(tmp,'duplicate.json');
  const result = invoke('--demo','duplicate','--repair','--export',file);
  assert.deepEqual(result.duplicates,['depth']);
  assert.deepEqual(result.before.decision.missing,['depth']);
  assert.deepEqual(result.searches.map(s=>s.role),['depth']);
  assert.equal(result.after.decision.verdict,'feasible');
  const packet = checkAudit(result);
  const original = read(file);
  for (const role of ['summary','access','crossing','replay']) {
    assert.equal(packet.slots[role],original.slots[role]);
  }
  assert.deepEqual(invoke(join(root,result.artifacts,'repaired.json'),'--report'),result.after);
});

test('CLI repairs only mandatory gaps and still refuses an impossible manifest', () => {
  const file = join(tmp,'incomplete.json');
  const slots = {access:'{}', crossing:readFileSync(join(root,'proof','crossing.json'),'utf8'),
    depth:readFileSync(join(root,'proof','depth.json'),'utf8')};
  write(file,{version:'tailgate-transfer-v1',slots});
  const original = digest(file);
  const result = invoke(file,'--manifest','cases/crossing.json','--repair');
  assert.equal(digest(file),original);
  assert.deepEqual(result.invalid,['access']);
  assert.equal(result.optionalMissing,true);
  assert.deepEqual(result.searches.map(s=>s.role),['access','replay']);
  assert.equal(result.before.decision.verdict,'withheld');
  assert.equal(result.after.decision.verdict,'blocked');
  assert.equal(result.after.decision.reason,'odd-cycle');
  assert.equal(Object.hasOwn(checkAudit(result).slots,'summary'),false);
});
