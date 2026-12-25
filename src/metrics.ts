import type {Archive} from './trips';

export function summarize(times: number[]) {
  const total = times.length;
  let first = Infinity, last = -Infinity;
  for (const time of times) {
    if (!Number.isSafeInteger(time) || !Number.isFinite(new Date(time).valueOf()))
      return {total, window: null};
    first = Math.min(first, time);
    last = Math.max(last, time);
  }
  if (last <= first) return {total, window: null};

  const span = last - first;
  const thirds = [0, 0, 0];
  for (const time of times) {
    // Include the final endpoint in the last third.
    thirds[Math.min(2, Math.floor(3 * (time - first) / span))]++;
  }
  return {total, window: {first, last, thirds, rate: total * 3600000 / span}};
}

export function statistics({trips, sightings}: Pick<Archive, 'trips' | 'sightings'>) {
  const groups = new Map<string, number[]>(trips.map(t => [t.id, []]));
  for (const s of sightings) groups.get(s.tripId)?.push(s.timestamp);
  return trips.map(trip => ({trip, ...summarize(groups.get(trip.id)!)}));
}
