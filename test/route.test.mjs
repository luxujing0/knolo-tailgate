import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { solve } from '../src/route.mjs';
import { canReplay } from './oracle.mjs';

const example = name => JSON.parse(readFileSync(new URL('../cases/' + name + '.json', import.meta.url)));
const ids = list => [...list].sort();

// Check the witness using only physical stack operations, ignoring solver colors.
function verifyMoves({ depth, jobs, stops }, history) {
  const lanes = [[], []];
  assert.equal(history.length, stops.length);
  for (const [i, step] of history.entries()) {
    assert.equal(step.stop, i);
    const due = jobs.filter(j => j.to === i).map(j => j.id);
    assert.deepEqual(ids(step.drop), ids(due));
    for (const id of step.drop) {
      const lane = lanes.find(s => s.at(-1) === id);
      assert.ok(lane, 'The delivered crate must be at a rear door.');
      lane.pop();
    }
    assert.deepEqual(ids(step.pick), ids(jobs.filter(j => j.from === i).map(j => j.id)));
    for (const id of step.pick) {
      const index = step.lanes.findIndex(l => l.includes(id));
      assert.ok(index >= 0);
      assert.ok(lanes[index].length < depth);
      lanes[index].push(id);
    }
    assert.deepEqual(step.lanes, lanes);
  }
  assert.deepEqual(lanes, [[], []]);
}

function compare(m) {
  const result = solve(m);
  if (result.ok !== canReplay(m)) assert.fail('Oracle mismatch for ' + JSON.stringify(m));
  if (result.ok) verifyMoves(m, result.history);
  if (result.reason === 'odd-cycle') {
    const loop = result.cycle;
    assert.equal(loop.length % 2, 1);
    assert.equal(new Set(loop).size, loop.length);
    for (let k = 0; k < loop.length; k++) {
      const [a, b] = [loop[k], loop[(k + 1) % loop.length]].map(id => m.jobs.find(j => j.id === id))
        .sort((x, y) => x.from - y.from);
      assert.ok(a.from < b.from && b.from < a.to && a.to < b.to);
    }
  }
  return result;
}

test('same capacity, one different drop, opposite outcomes', () => {
  const a = compare(example('crossing'));
  const b = compare(example('same-drop'));
  assert.equal(a.peak, 3);
  assert.equal(b.peak, a.peak);
  assert.equal(a.capacity, 6);
  assert.equal(a.reason, 'odd-cycle');
  assert.deepEqual(b.history[4].drop, ['PLATE', 'FILM']);
});

test('a triangle is not the only obstruction and two colors are not sufficient', () => {
  assert.equal(compare(example('long-loop')).cycle.length, 5);
  const fan = compare(example('fan'));
  assert.equal(fan.reason, 'lane-depth');
  assert.equal(fan.capacity, fan.peak);
  assert.deepEqual(fan.failures[0].blockedBy, ['B', 'C', 'D']);
  assert.equal(compare(example('overflow')).reason, 'capacity');
  assert.ok(compare(example('tight')).examined > 1);
  const exchange = compare(example('turnaround'));
  assert.equal(exchange.history[2].drop.length, 2);
  assert.equal(exchange.history[2].pick.length, 2);
  assert.ok(compare({ stops: ['S','T'], depth: 1, jobs: [] }).ok);
});

test('ambiguous or out-of-model inputs fail rather than being quietly reinterpreted', () => {
  const demo = example('same-drop');
  const bad = [null, [], 7, {}, { ...demo, limit: 5 },
    ...[0, 1.5, 5, '3', null].map(depth => ({ ...demo, depth })),
    ...[['A'], ['A','a'], ['A','B '], ['A','X\n'], Array(13).fill('Z')].map(stops => ({ ...demo, stops })),
    ...[null, new Array(4), [...demo.jobs, demo.jobs[0]], Array(9).fill(demo.jobs[0])].map(jobs => ({ ...demo, jobs })),
    ...[{ id:'<a>' }, {id:'X\n'}, { from: -1 }, { to: 6 }, { from: 3 }, { to: '1' }, { weight: 2 }]
      .map(change => ({ ...demo, jobs: [{ ...demo.jobs[0], ...change }] }))];
  for (const value of bad) assert.throws(() => solve(value), TypeError);
});

test('every multiset of up to five intervals on six stops, at depths one through four', () => {
  const stops = example('crossing').stops;
  const intervals = [];
  for (let a = 0; a < stops.length - 1; a++) {
    for (let b = a + 1; b < stops.length; b++) intervals.push({ from: a, to: b });
  }
  let count = 0;
  const counts = {feasible:0,capacity:0,'odd-cycle':0,'lane-depth':0};
  const jobs = [];
  function visit(first) {
    for (let depth = 1; depth <= 4; depth++) {
      const result = compare({ stops, depth, jobs });
      counts[result.ok ? 'feasible' : result.reason]++;
      count++;
    }
    if (jobs.length === 5) return;
    for (let i = first; i < intervals.length; i++) {
      jobs.push({ id: 'J' + jobs.length, ...intervals[i] });
      visit(i);
      jobs.pop();
    }
  }
  visit(0);
  assert.equal(count, 62016);
  const reference = JSON.parse(readFileSync(new URL('../results/baseline.json', import.meta.url)));
  assert.equal(reference.routes,count);
  assert.deepEqual(counts,reference.counts);
  assert.equal(count-counts.capacity,reference.volumePass);
  assert.equal(counts['odd-cycle']+counts['lane-depth'],reference.volumeFalseApprovals);
  assert.equal(counts['lane-depth'],reference.volumeAndTwoColorsFalseApprovals);
  console.log('All six-stop multisets through five crates:',counts);
});

test('4,096 reproducible larger routes, including input order invariance', () => {
  let seed = 8476;
  const random = n => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return Math.floor(seed / (2 ** 32) * n);
  };
  for (let i = 0; i < 4096; i++) {
    const stops = Array.from({ length: 2 + random(11) }, (_, j) => 'Stop ' + j);
    const jobs = Array.from({ length: 6 + random(3) }, (_, j) => {
      const from = random(stops.length - 1);
      return { id: 'P' + j, from, to: from + 1 + random(stops.length - 1 - from) };
    });
    const input = { stops, jobs, depth: 1 + random(4) };
    const before = structuredClone(input);
    const result = compare(input);
    assert.deepEqual(input, before);
    assert.deepEqual(solve({ ...input, jobs: [...jobs].reverse() }), result);
  }
});
