import {solve, validate} from './route.mjs';

// Role binding is an application decision. A valid Knolo receipt alone carries no role.
export const required = ['access', 'crossing', 'depth', 'replay'];

export function matchRule(role, expected, receipt) {
  const hits = receipt.queryResult.hits;
  const returned = receipt.returned;
  if (receipt.query !== expected.query || receipt.hitCount !== 1 ||
      hits.length !== 1 || hits[0].kind !== 'chunk' || hits[0].objectId !== expected.objectId ||
      returned.length !== 1 || returned[0].objectId !== expected.objectId) {
    throw new Error('Receipt does not cover ' + role + '.');
  }
}

// Supply only roles already checked against the trusted release map and image.
export function answer(route, roles) {
  validate(route);
  const covered = new Set(roles);
  const missing = required.filter(role => !covered.has(role));
  if (missing.length) {
    if (!covered.has('summary')) return {verdict:'withheld', missing};
    const loads = route.stops.map((_, i) => route.jobs.filter(j => j.from <= i && i < j.to).length);
    const peak = Math.max(...loads);
    const capacity = route.depth * 2;
    const stop = loads.findIndex(n => n > capacity);
    return stop < 0 ? {verdict:'withheld', peak, capacity, missing} :
      {verdict:'blocked', reason:'capacity', stop, peak, capacity};
  }
  const result = solve(route);
  return {verdict:result.ok ? 'feasible' : 'blocked', ...result};
}
