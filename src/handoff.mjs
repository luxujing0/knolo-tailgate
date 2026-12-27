import {required, answer, matchRule} from './evidence.mjs';

export function assignments(mode) {
  if (!['volume','all','swap'].includes(mode)) throw new Error('Unknown evidence mode.');
  const roles = mode==='volume' ? ['summary'] : ['summary', ...required];
  const orders = Object.fromEntries(roles.map(role => [role,role]));
  if (mode==='swap') [orders.crossing,orders.depth] = [orders.depth,orders.crossing];
  return orders;
}

const transferRoles = ['summary', ...required];
const transferVersion = 'tailgate-transfer-v1';
const failures = {
  format:'Expected a JSON receipt of at most 16 KiB.',
  replay:'Knolo Core could not replay this receipt against the pinned image.',
  rule:'The receipt replayed, but the recipient could not confirm the required query, access or complete excerpt.',
};

// Include no bytes or parser details from the untrusted file in a public report.
function failure(kind) {
  return Object.assign(new Error(failures[kind]),{failure:kind});
}

export function decodeInput(bytes) {
  let text;
  try { text = new TextDecoder('utf-8',{fatal:true}).decode(bytes); }
  catch { throw Error('Invalid UTF-8. Choose a UTF-8 JSON file.'); }
  return JSON.parse(text);
}

// Keep the original bytes: a CLI citation identifies a file, not a re-serialized object.
export function makeTransfer(release, orders) {
  const slots = {};
  for (const [slot,role] of Object.entries(orders)) {
    if (!transferRoles.includes(slot) || !transferRoles.includes(role)) throw Error('Unknown rule.');
    slots[slot] = release.proof[role].raw;
  }
  return {version:transferVersion,slots};
}

function verifyRule({pin,proof}, image, core, raw) {
  if (typeof raw!=='string' || raw.length>16384) throw failure('format');
  const bytes = new TextEncoder().encode(raw);
  if (bytes.length>16384) throw failure('format');
  let bundle, check;
  try { bundle = JSON.parse(raw); } catch { throw failure('format'); }
  try { check = core.verify(bundle,image); } catch { throw failure('replay'); }
  if(check?.ok!==true) throw failure('replay');
  const {receipt} = bundle;
  if (check.type!=='openclaw-knolo-query-v1' ||
      check.version!=='knolo-receipt-bundle-v1' || check.decision!=='allow' ||
      check.principal!=='box:reader' || check.integrity!=='record-and-replay' ||
      check.redactedCaller!==true || check.receiptId!==receipt.receiptId ||
      check.byteSha256!==pin.byteSha256 || check.stateRoot!==pin.stateRoot) {
    throw Error('The bundle, access decision or release pin differs.');
  }
  // A fresh search has a new ID and timestamp. Bind by the receiver's query, plan,
  // hit and complete returned span, never by ID, filename or a sender-supplied map.
  const received = transferRoles.find(key=>proof[key].query===receipt.query);
  if (!received) throw Error('Unknown query.');
  const ref = proof[received];
  matchRule(received,ref,receipt);
  const expected = JSON.parse(ref.raw).receipt;
  if (receipt.imageId!==expected.imageId || receipt.match!==expected.match ||
      receipt.queryResult.planRoot!==expected.queryResult.planRoot ||
      !sameData(expected.returned,receipt.returned)) throw Error('Unexpected plan or excerpt.');
  const source = {receiptId:check.receiptId,bundleSha256:'sha256-'+core.hash(bytes),objectId:ref.objectId};
  return {received,valid:true,check,source};
}

// For the bundled presets, also enforce the exact citation hashes frozen at release.
export function inspectReceipts(release, image, core, orders) {
  return Object.entries(orders).map(([role,received]) => {
    try {
      const ref = release.proof[received];
      const item = verifyRule(release,image,core,ref.raw);
      if (item.received!==received || item.source.bundleSha256!==ref.cite.bundleSha256) {
        throw Error('Release citation differs.');
      }
      return {role,...item,matched:role===received};
    } catch (err) {
      return {role,received,valid:false,matched:false,problem:err.message};
    }
  });
}

// The packet supplies no policy, pin, executable commands or filesystem locations.
// Keep the before-state intact: a misplaced receipt earns no credit in its current slot.
export function inspectTransfer(release, image, core, packet) {
  const {version,slots} = packet ?? {};
  if (version!==transferVersion || Object.keys(packet).length!==2 ||
      !Object.hasOwn(packet,'version') || !Object.hasOwn(packet,'slots') ||
      !slots || typeof slots!=='object' || Array.isArray(slots) ||
      Object.keys(slots).some(k=>!transferRoles.includes(k))) throw Error('Invalid transfer format.');
  const invalid = [];
  const rows = transferRoles.map(role=>{
    const empty = {role,received:null,valid:false,matched:false};
    if (!Object.hasOwn(slots,role)) return {...empty,empty:true,problem:'Empty slot.'};
    try {
      const item = verifyRule(release,image,core,slots[role]);
      return {role,...item,matched:role===item.received};
    } catch (err) {
      invalid.push(role);
      const kind=err?.failure==='format'||err?.failure==='replay'?err.failure:'rule';
      return {...empty,failure:kind,problem:failures[kind]};
    }
  });

  // One accepted receipt covers exactly one role. Keep a correctly placed copy
  // first, then the earliest slot in receiver order. Every uncovered rule needs
  // its own search; the optional volume screen never adds a required search.
  const moves = [], duplicates = [], missing = [];
  let optionalMissing = false;
  for (const target of transferRoles) {
    const copies = rows.filter(row=>row.received===target);
    const keep = copies.find(row=>row.matched) ?? copies[0];
    if (!keep) {
      if (target==='summary') optionalMissing = true;
      else missing.push(target);
      continue;
    }
    if (!keep.matched) moves.push({from:keep.role,to:target});
    for (const copy of copies) if (copy!==keep) duplicates.push(copy.role);
  }
  return {rows,moves,missing,optionalMissing,duplicates,invalid};
}

// Explicit action only. Build from receiver-verified bytes without mutating the
// input or filling gaps from the local archive. The caller must inspect again.
export function repairTransfer(release, image, core, packet) {
  const {rows,moves} = inspectTransfer(release,image,core,packet);
  const slots = {};
  for (const {role,matched} of rows) if (matched) slots[role] = packet.slots[role];
  for (const {from,to} of moves) slots[to] = packet.slots[from];
  return {version:transferVersion,slots};
}

export function handoff(manifest, pin, rows) {
  const sources = Object.fromEntries(rows.filter(r=>r.valid && r.matched).map(r=>[r.role,r.source]));
  const roles = Object.keys(sources);
  return {
    screen:answer(manifest,roles.filter(r=>r==='summary')),
    decision:answer(manifest,roles), manifest, pin, sources,
  };
}

// Compare only a bounded, already computed report to the input. Never execute or
// render the input. Arrays are ordered, JSON object properties are not.
function sameData(a,b) {
  if (a===b) return true;
  if (!a || !b || typeof a!=='object' || typeof b!=='object' || Array.isArray(a)!==Array.isArray(b)) return false;
  const keys = Object.keys(a);
  return keys.length===Object.keys(b).length && keys.every(k=>Object.hasOwn(b,k) && sameData(a[k],b[k]));
}

export function compareReport(expected, candidate) {
  if (!exactReport(candidate)) return 'format';
  return ['manifest','pin','sources','screen','decision'].find(k=>!sameData(expected[k],candidate[k])) || null;
}

function exactReport(value) {
  return value && typeof value==='object' && !Array.isArray(value) && Object.keys(value).length===5 &&
    ['manifest','pin','sources','screen','decision'].every(k=>Object.hasOwn(value,k));
}
