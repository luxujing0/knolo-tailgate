import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { runInNewContext } from 'node:vm';
import { createHash } from 'node:crypto';
import { archiveFiles } from '../scripts/archive.mjs';
import { checkedCore } from '../scripts/browser.mjs';
import { read, root } from '../scripts/runner.mjs';
import { assignments, decodeInput, handoff, inspectTransfer, makeTransfer, repairTransfer } from '../src/handoff.mjs';

const release = archiveFiles();
for (const [role,ref] of Object.entries(release.proof)) {
  ref.raw = readFileSync(join(root,'proof',role+'.json'),'utf8');
}
const image = readFileSync(join(root,'proof','skills.v5'));
const html = readFileSync(join(root,'index.html'),'utf8').replaceAll('\r\n','\n');
const core = runInNewContext(checkedCore(html),{TextEncoder,TextDecoder,Uint8Array,ArrayBuffer});
const route = read(join(root,'cases','same-drop.json'));
const inspect = packet=>inspectTransfer(release,image,core,packet);
const repair = packet=>repairTransfer(release,image,core,packet);
const receive = packet=>handoff(route,release.pin,inspect(packet).rows);
const packetFor = orders=>makeTransfer(release,orders);

test('strict UTF-8 decoding rejects a broken byte even inside valid JSON quotes', () => {
  const broken = Uint8Array.of(34,0xc3,0x28,34);
  assert.throws(()=>decodeInput(broken.buffer), /Invalid UTF-8/);
  assert.throws(()=>decodeInput(Buffer.from(broken)), /Invalid UTF-8/);
  assert.deepEqual(decodeInput(Buffer.from('\uFEFF{"label":"配送"}')), {label:'配送'});
  assert.throws(()=>decodeInput(Buffer.from('{')), SyntaxError);
});

test('a cycle requires explicit reassignment, preserves every byte and performs no searches', () => {
  const packet = packetFor({summary:'access', access:'crossing', crossing:'depth', depth:'replay', replay:'summary'});
  const original = structuredClone(packet);
  const plan = inspect(packet);
  assert.deepEqual(plan.missing,[]);
  assert.equal(plan.moves.length,5);
  assert.equal(receive(packet).decision.verdict,'withheld');
  const fixed = repair(packet);
  assert.deepEqual(packet,original);
  assert.deepEqual(fixed,packetFor(assignments('all')));
  assert.deepEqual(receive(fixed),read(join(root,'results','same-drop.json')));
  assert.deepEqual(repair(fixed),fixed);
});

test('a duplicate cannot replace a missing rule; the summary is optional', () => {
  const packet = packetFor({...assignments('all'),depth:'crossing'});
  const plan = inspect(packet);
  assert.deepEqual(plan.duplicates,['depth']);
  assert.deepEqual(plan.missing,['depth']);
  assert.deepEqual(plan.moves,[]);
  const fixed = repair(packet);
  assert.equal(Object.hasOwn(fixed.slots,'depth'),false);
  assert.equal(receive(fixed).decision.verdict,'withheld');
  assert.deepEqual(receive(fixed).decision.missing,['depth']);
  const full = packetFor(assignments('all'));
  delete full.slots.summary;
  const direct = inspect(full);
  assert.equal(direct.optionalMissing,true);
  assert.deepEqual(direct.missing,[]);
  assert.deepEqual(direct.invalid,[]);
  assert.equal(receive(full).decision.verdict,'feasible');
  assert.equal(receive(full).screen.verdict,'withheld');
});

test('a new receipt can have a different ID, time and digest; the rule and entire excerpt must match', () => {
  const packet = packetFor(assignments('all'));
  const bundle = JSON.parse(packet.slots.depth);
  bundle.receipt.receiptId = 'qr_'+'a'.repeat(24);
  bundle.receipt.createdAt = '2026-12-27T00:00:00.000Z';
  bundle.receipt.durationMs = 17;
  packet.slots.depth = JSON.stringify(bundle);
  const source = receive(packet).sources.depth;
  assert.equal(source.receiptId,bundle.receipt.receiptId);
  assert.equal(source.bundleSha256,'sha256-'+createHash('sha256').update(packet.slots.depth).digest('hex'));
  assert.notEqual(source.bundleSha256,release.proof.depth.cite.bundleSha256);
  bundle.receipt.returned[0].end--;
  assert.equal(core.verify(bundle,image).ok,true);
  packet.slots.depth = JSON.stringify(bundle);
  assert.deepEqual(inspect(packet).invalid,['depth']);
  assert.equal(inspect(packet).rows.find(r=>r.role==='depth').failure,'rule');
  assert.equal(receive(packet).decision.verdict,'withheld');
});

test('the receiver distinguishes invalid JSON from a failed replay without echoing input', () => {
  const packet = packetFor(assignments('all'));
  const rejected = JSON.parse(packet.slots.depth);
  rejected.pack.byteSha256 = 'f'.repeat(64);
  packet.slots.depth = JSON.stringify(rejected);
  packet.slots.crossing = '{not-json PRIVATE_INPUT';
  const {rows} = inspect(packet);
  const a = rows.find(r=>r.role==='depth'), b = rows.find(r=>r.role==='crossing');
  assert.equal(a.failure,'replay');
  assert.equal(b.failure,'format');
  assert.doesNotMatch(JSON.stringify([a,b]),/PRIVATE_INPUT|ffffffffff/);
});

test('reject altered queries, malformed packets, oversized slots and untrusted maps', () => {
  const packet = packetFor(assignments('all'));
  for (const value of [null,{},[],{...packet,version:'other'},{...packet,pin:release.pin},
    {...packet,slots:[]},{...packet,slots:{other:'x'}},{...packet,slots:JSON.parse('{"__proto__":{}}')}]) {
    assert.throws(()=>inspect(value),/format/);
  }
  assert.throws(()=>packetFor({depth:'unexpected'}),/Unknown/);
  const badQuery = JSON.parse(packet.slots.depth);
  badQuery.receipt.query = release.proof.access.query;
  const badPin = JSON.parse(packet.slots.depth);
  badPin.pack.byteSha256 = 'f'.repeat(64);
  const short = JSON.parse(packet.slots.depth);
  short.receipt.returned.length = 0;
  for (const raw of [null,42,{},'','{','x'.repeat(16385),'测'.repeat(6000),
    JSON.stringify(badQuery),JSON.stringify(badPin),JSON.stringify(short)]) {
    const broken = {...packet,slots:{...packet.slots,depth:raw}};
    const plan = inspect(broken);
    assert.deepEqual(plan.invalid,['depth']);
    assert.deepEqual(plan.missing,['depth']);
    assert.equal(plan.rows.find(r=>r.role==='depth').received,null);
    assert.equal(receive(repair(broken)).decision.verdict,'withheld');
  }
  const wrong = new Uint8Array(image);
  wrong[0] ^= 1;
  assert.equal(inspectTransfer(release,wrong,core,packet).invalid.length,5);
});

// Independent oracle: assign each input to at most one compatible mandatory
// target or set it aside. Minimize searches over all possible assignments.
function optimum(roles, target=0, used=0) {
  if (target===4) return 0;
  let best = 1+optimum(roles,target+1,used);
  for (let i=0;i<5;i++) {
    if (roles[i]===target && !(used & (1<<i))) {
      best = Math.min(best,optimum(roles,target+1,used | (1<<i)));
    }
  }
  return best;
}

test('all 3,125 packet assignments match an independent minimum, including 120 permutations', () => {
  // Cache only verified, exact fixture records for this combinatorial test.
  const checks = new Map(Object.values(release.proof).map(({raw})=>{
    const bundle = JSON.parse(raw);
    return [JSON.stringify(bundle),core.verify(bundle,image)];
  }));
  const cached = {
    verify(bundle,actual) {
      assert.equal(actual,image);
      return checks.get(JSON.stringify(bundle));
    },
    hash:data=>createHash('sha256').update(data).digest('hex'),
  };
  const keys = ['access','crossing','depth','replay','summary'];
  const histogram = [0,0,0,0,0];
  let searches = 0, permutations = 0;
  for (let id=0;id<5**5;id++) {
    const roles = keys.map((_,i)=>Math.floor(id/5**i)%5);
    const packet = packetFor(Object.fromEntries(keys.map((k,i)=>[k,keys[roles[i]]])));
    const plan = inspectTransfer(release,image,cached,packet);
    assert.equal(plan.missing.length,optimum(roles));
    assert.equal(plan.optionalMissing,!roles.includes(4));
    const fixed = repairTransfer(release,image,cached,packet);
    const expected = Object.fromEntries(roles.map(i=>[keys[i],release.proof[keys[i]].raw]));
    assert.deepEqual(fixed.slots,expected);
    assert.equal(plan.duplicates.length,5-Object.keys(expected).length);
    if (new Set(roles).size===5) {
      permutations++;
      assert.equal(plan.missing.length,0);
    }
    searches += plan.missing.length;
    histogram[plan.missing.length]++;
  }
  assert.deepEqual(histogram,[360,1560,1080,124,1]);
  assert.equal(permutations,120);
  assert.equal(searches,4096);
  assert.equal(4*5**5-searches,8404);
});
