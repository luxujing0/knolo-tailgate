import {required, answer, matchRule} from './evidence.mjs';

export function assignments(mode) {
  if (!['volume','all','swap'].includes(mode)) throw new Error('Unknown evidence mode.');
  const roles = mode==='volume' ? ['summary'] : ['summary', ...required];
  const orders = Object.fromEntries(roles.map(role => [role,role]));
  if (mode==='swap') [orders.crossing,orders.depth] = [orders.depth,orders.crossing];
  return orders;
}

// Replay the actual bundle bytes. The sender's label is never a coverage claim.
export function inspectReceipts(release, image, core, orders) {
  const {pin,proof} = release;
  return Object.entries(orders).map(([role,received]) => {
    const row = {role,received,valid:false,matched:false};
    try {
      const {raw,cite} = proof[received];
      const bundle = JSON.parse(raw);
      const check = core.verify(bundle,image);
      const bundleSha256 = 'sha256-' + core.hash(new TextEncoder().encode(raw));
      if (check.ok!==true || check.type!=='openclaw-knolo-query-v1' ||
          check.version!=='knolo-receipt-bundle-v1' || check.decision!=='allow' ||
          check.principal!=='box:reader' || check.integrity!=='record-and-replay' ||
          check.redactedCaller!==true || check.receiptId!==bundle.receipt.receiptId ||
          check.byteSha256!==pin.byteSha256 || check.stateRoot!==pin.stateRoot ||
          bundleSha256!==cite.bundleSha256) {
        throw new Error('The bundle, access decision or release pin differs.');
      }
      row.valid = true;
      row.check = check;
      matchRule(role,proof[role],bundle.receipt);
      row.source = {receiptId:check.receiptId,bundleSha256,objectId:proof[role].objectId};
      row.matched = true;
    } catch (err) {
      row.problem = err.message;
    }
    return row;
  });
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
