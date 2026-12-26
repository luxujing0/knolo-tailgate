// Two independent rear-access lanes. No dependency on a solver package or a model.
function requireFact(ok, reason) {
  if (!ok) throw new TypeError(reason);
}

function exactKeys(obj, keys) {
  return obj && typeof obj === 'object' && !Array.isArray(obj) &&
    Object.keys(obj).sort().join('|') === keys.join('|') &&
    Object.keys(obj).length === keys.length && keys.every(k => Object.hasOwn(obj, k));
}

export function validate(route) {
  requireFact(exactKeys(route, ['depth', 'jobs', 'stops']), 'Expected only depth, jobs and stops.');
  const { depth, jobs, stops } = route;
  requireFact(Number.isInteger(depth) && depth >= 1 && depth <= 4, 'Lane depth must be 1 to 4.');
  requireFact(Array.isArray(stops) && stops.length >= 2 && stops.length <= 12, 'Expected 2 to 12 stops.');
  const labels = new Set();
  for (const name of stops) {
    requireFact(typeof name === 'string' && name === name.trim() &&
      /^[A-Za-z0-9][A-Za-z0-9 .'-]{0,31}$/.test(name) && !/[\r\n]/.test(name), 'Invalid stop label.');
    requireFact(!labels.has(name.toLowerCase()), 'Repeated stop label.');
    labels.add(name.toLowerCase());
  }
  requireFact(Array.isArray(jobs) && jobs.length <= 8, 'Expected at most eight jobs.');
  const ids = new Set();
  for (const job of jobs) {
    requireFact(exactKeys(job, ['from', 'id', 'to']), 'Each job needs only id, from and to.');
    const { id, from, to } = job;
    requireFact(typeof id === 'string' && /^[A-Z][A-Z0-9_-]{0,11}$/.test(id) &&
      !/[\r\n]/.test(id) && !ids.has(id), 'Invalid or repeated job ID.');
    ids.add(id);
    requireFact(Number.isInteger(from) && Number.isInteger(to) &&
      from >= 0 && from < to && to < stops.length, 'Pickup and delivery must follow the stop list.');
  }
}

function byId(a, b) { return a.id === b.id ? 0 : a.id < b.id ? -1 : 1; }

function crosses(a, b) {
  return a.from < b.from && b.from < a.to && a.to < b.to;
}

function oddLoop(left, right, parent) {
  const ancestors = start => {
    const path = [];
    for (let v = start; v !== -1; v = parent[v]) path.push(v);
    return path;
  };
  const a = ancestors(left);
  const b = ancestors(right);
  while (a.length > 1 && b.length > 1 && a.at(-2) === b.at(-2)) {
    a.pop();
    b.pop();
  }
  return a.concat(b.slice(0, -1).reverse());
}

// Each component can be turned over as a unit. Neighbors must use different lanes.
function color(edges) {
  const side = edges.map(() => -1);
  const parent = edges.map(() => -1);
  const component = edges.map(() => -1);
  let count = 0;
  for (let root = 0; root < edges.length; root++) {
    if (side[root] !== -1) continue;
    side[root] = 0;
    component[root] = count;
    const queue = [root];
    for (const u of queue) {
      for (const v of edges[u]) {
        if (side[v] === side[u]) return { cycle: oddLoop(u, v, parent) };
        if (side[v] !== -1) continue;
        side[v] = 1 - side[u];
        parent[v] = u;
        component[v] = count;
        queue.push(v);
      }
    }
    count++;
  }
  return { side, component, count };
}

function replay(stops, jobs, lane) {
  const stacks = [[], []];
  const history = [];
  for (let stop = 0; stop < stops.length; stop++) {
    const drop = [];
    const pick = [];
    for (const stack of stacks) {
      while (stack.length && stack.at(-1).to === stop) drop.push(stack.pop().id);
      if (stack.some(x => x.to <= stop)) throw new Error('Replay blocked a due item.');
    }
    const arrivals = jobs.filter(j => j.from === stop)
      .sort((a, b) => b.to - a.to || byId(a, b));
    for (const item of arrivals) {
      stacks[lane[jobs.indexOf(item)]].push(item);
      pick.push(item.id);
    }
    history.push({ stop, drop, pick, lanes: stacks.map(s => s.map(x => x.id)) });
  }
  return history;
}

export function solve(route) {
  validate(route);
  const { depth, stops } = route;
  const jobs = [...route.jobs].sort(byId);
  const ids = jobs.map(j => j.id);
  const edges = jobs.map(() => []);
  const conflicts = [];
  for (let a = 0; a < jobs.length; a++) {
    for (let b = a + 1; b < jobs.length; b++) {
      if (!crosses(jobs[a], jobs[b]) && !crosses(jobs[b], jobs[a])) continue;
      conflicts.push([ids[a], ids[b]]);
      edges[a].push(b);
      edges[b].push(a);
    }
  }
  const loads = stops.map((_, i) => jobs.flatMap((j, k) => j.from <= i && i < j.to ? [k] : []));
  const peak = Math.max(...loads.map(row => row.length));
  const facts = { peak, capacity: depth * 2, conflicts };
  const overflow = loads.findIndex(row => row.length > depth * 2);
  if (overflow >= 0) return { ...facts, ok: false, reason: 'capacity', stop: overflow,
    onboard: loads[overflow].map(k => ids[k]) };
  const coloring = color(edges);
  if (coloring.cycle) return { ...facts, ok: false, reason: 'odd-cycle',
    cycle: coloring.cycle.map(i => ids[i]) };

  const { count, component, side } = coloring;
  const failures = [];
  // The lanes are identical. Fix the first component and enumerate every other orientation.
  const options = 2 ** Math.max(0, count - 1);
  for (let turn = 0; turn < options; turn++) {
    const lane = side.map((s, i) => s ^ (((turn * 2) >> component[i]) & 1));
    const blocked = loads.findIndex(row => {
      const right = row.filter(k => lane[k] === 1).length;
      return right > depth || row.length - right > depth;
    });
    if (blocked < 0) {
      return { ...facts, ok: true, examined: turn + 1, history: replay(stops, jobs, lane) };
    }
    const right = loads[blocked].filter(k => lane[k] === 1);
    const left = loads[blocked].filter(k => lane[k] === 0);
    failures.push({ turn, stop: blocked, lane: right.length > depth ? 1 : 0,
      blockedBy: (right.length > depth ? right : left).map(k => ids[k]) });
  }
  return { ...facts, ok: false, reason: 'lane-depth', failures };
}
