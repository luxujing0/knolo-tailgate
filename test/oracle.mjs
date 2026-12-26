// Independent exhaustive simulator for small, valid manifests.
// A stack stores delivery stops from the nose of the van to the rear door.
export function canReplay({ stops, depth, jobs }) {
  const pickups = stops.map(() => []);
  for (const { from, to } of jobs) pickups[from].push(to);
  for (const batch of pickups) batch.sort((a, b) => a - b);
  const failed = new Set();

  function arrive(stop, lanes) {
    if (stop === stops.length) return lanes.every(lane => !lane.length);

    // Unloads in different lanes commute. Pop every reachable delivery
    // before loading anything. A buried delivery makes this visit fail.
    const cleared = lanes.map(lane => lane.slice());
    for (const lane of cleared) {
      while (lane.at(-1) === stop) lane.pop();
      if (lane.includes(stop)) return false;
    }
    return load(stop, cleared, pickups[stop]);
  }

  function load(stop, lanes, waiting) {
    if (!waiting.length) return arrive(stop + 1, lanes);

    // Swapping the two lanes or exchanging equal destinations changes
    // no future moves. Keep the order within each lane intact.
    const stacks = lanes.map(lane => lane.join(',')).sort();
    const key = JSON.stringify([stop, stacks, waiting]);
    if (failed.has(key)) return false;

    for (let i = 0; i < waiting.length; i++) {
      if (i && waiting[i] === waiting[i - 1]) continue;
      const rest = waiting.slice();
      const [destination] = rest.splice(i, 1);
      for (const lane of lanes) {
        if (lane.length === depth) continue;
        lane.push(destination);
        const feasible = load(stop, lanes, rest);
        lane.pop();
        if (feasible) return true;
      }
    }
    failed.add(key);
    return false;
  }

  return arrive(0, [[], []]);
}
