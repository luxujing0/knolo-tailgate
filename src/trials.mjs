import {validate} from './route.mjs';

// For teaching, try every lane assignment directly. Within a pickup batch, a
// later delivery goes in first. This order loses no feasible solution.
function attempt({depth, stops, jobs}, mask) {
  const lanes = [[], []];
  const events = [];
  const assignment = jobs.map((_,i) => (mask >> i) & 1);
  for (let i=0; i<stops.length; i++) {
    const drop = [];
    const pick = [];
    const save = problem => events.push({stop:i,drop,pick,
      lanes:lanes.map(s => s.map(job => job.id)),problem});
    for (const [n, lane] of lanes.entries()) {
      while (lane.length && lane.at(-1).to === i) drop.push(lane.pop().id);
      const buried = lane.findLast(job => job.to === i);
      if (buried) {
        save({kind:'blocked',lane:n,id:buried.id,by:lane.at(-1).id});
        return {assignment, events, ok:false};
      }
    }
    const arrivals = jobs.filter(job => job.from === i)
      .sort((a,b) => b.to-a.to || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
    for (const job of arrivals) {
      const n = assignment[jobs.indexOf(job)];
      if (lanes[n].length === depth) {
        save({kind:'full',lane:n,id:job.id});
        return {assignment,events,ok:false};
      }
      lanes[n].push(job);
      pick.push(job.id);
    }
    save(null);
  }
  return {assignment, events, ok:true};
}

export function trials(route, witness) {
  validate(route);
  const attempts = [];
  // Keep the first crate in lane A to remove mirror images.
  for (let mask=0; mask<(1 << route.jobs.length); mask+=2) attempts.push(attempt(route,mask));
  // A failed layout is only an illustration. Prefer one matching the global
  // obstruction, then a trial that completes the longest prefix.
  const illustrates = row => {
    const last = row.events.at(-1);
    if (!last.problem || last.problem.kind !== 'full') return false;
    if (witness?.reason === 'capacity') return last.stop === witness.stop;
    if (witness?.reason !== 'lane-depth') return false;
    const {stop,blockedBy} = witness.failures[0];
    const ids = [...last.lanes[last.problem.lane],last.problem.id];
    return last.stop === stop && ids.every(id => blockedBy.includes(id));
  };
  return attempts.sort((a,b) => Number(b.ok)-Number(a.ok) ||
    Number(illustrates(b))-Number(illustrates(a)) || b.events.length-a.events.length);
}

export function singleChanges(route) {
  validate(route);
  const changes = [];
  for (const [idx, job] of route.jobs.entries()) {
    for (let to=job.from+1; to<route.stops.length; to++) {
      if (to === job.to) continue;
      const jobs = route.jobs.map((j,i) => i === idx ? {...j,to} : j);
      const candidate = {...route,jobs};
      // First feasible placement suffices for a hypothetical alternative.
      for (let mask=0; mask<(1 << jobs.length); mask+=2) {
        if (attempt(candidate,mask).ok) {
          changes.push({id:job.id,from:job.to,to,delta:Math.abs(job.to-to),route:candidate});
          break;
        }
      }
    }
  }
  return changes.sort((a,b) => a.delta-b.delta);
}
