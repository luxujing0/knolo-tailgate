import {test} from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import { read, root } from '../scripts/runner.mjs';
import { join } from 'node:path';
import { solve } from '../src/route.mjs';
import { trials, singleChanges } from '../src/trials.mjs';

test('every worked example agrees with the independent trial view and every single-destination edit', () => {
  for (const name of readdirSync(join(root,'cases'))) {
    const route = read(join(root,'cases',name));
    const before = structuredClone(route);
    const witness = solve(route);
    const list = trials(route,witness);
    if (name==='fan.json') {
      assert.deepEqual(list[0].assignment,[0,1,1,1]);
      assert.equal(list[0].events.at(-1).stop,3);
      assert.equal(list[0].events.at(-1).problem.kind,'full');
    }
    assert.equal(list.length,2 ** (route.jobs.length-1));
    assert.equal(list[0].ok,solve(route).ok);
    assert.equal(new Set(list.map(row => JSON.stringify(row.assignment))).size,list.length);
    for (const trial of list) {
      assert.ok(trial.events.every(step => step.lanes.every(lane => lane.length <= route.depth)));
      if (trial.ok) {
        assert.equal(trial.events.length,route.stops.length);
        assert.deepEqual(trial.events.at(-1).lanes,[[],[]]);
        assert.equal(trial.events.flatMap(event => event.drop).length,route.jobs.length);
      } else {
        const last = trial.events.at(-1);
        const failure = last.problem;
        if (failure.kind === 'blocked') {
          assert.ok(last.lanes[failure.lane].includes(failure.id));
          assert.equal(last.lanes[failure.lane].at(-1), failure.by);
          assert.equal(route.jobs.find(j => j.id === failure.id).to,last.stop);
        } else {
          assert.equal(last.lanes[failure.lane].length,route.depth);
          assert.equal(route.jobs.find(j => j.id === failure.id).from,last.stop);
        }
      }
    }
    const hints = singleChanges(route);
    for (const h of hints) assert.ok(solve(h.route).ok);
    for (const job of route.jobs) {
      for (let to=job.from+1; to<route.stops.length;to++) {
        if (to === job.to) continue;
        const changed = route.jobs.map(j => j===job ? {...j,to} : j);
        assert.equal(hints.some(h => h.id === job.id && h.to === to),solve({...route,jobs:changed}).ok);
      }
    }
    assert.deepEqual(route,before);
  }
});

test('Elm makes a shared delivery possible, and an empty route is safe', () => {
  const crossing = read(join(root,'cases/crossing.json'));
  const failures = trials(crossing);
  assert.equal(failures.length,4);
  assert.equal(failures.filter(t => t.ok).length,0);
  assert.deepEqual(failures[0].events.at(-1).problem,{kind:'blocked',id:'FILM',by:'PLATE',lane:1});
  assert.deepEqual(singleChanges(crossing).find(h => h.id==='PLATE' && h.to===4).route,
    read(join(root,'cases/same-drop.json')));
  const empty = {stops:['X','Y'],jobs:[],depth:1};
  assert.equal(trials(empty).length,1);
  assert.equal(trials(empty)[0].ok,true);
  assert.deepEqual(singleChanges(empty),[]);
});
