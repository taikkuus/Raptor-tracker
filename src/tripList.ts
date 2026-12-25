import {newTrip, type Trip} from './trips';

const dateTime = new Intl.DateTimeFormat(undefined, {dateStyle: 'medium', timeStyle: 'short'});

function startValue({started}: Trip) {
  return Number.isSafeInteger(started) && Math.abs(started) <= 8640000000000000
    ? started : -Infinity;
}

// Stable sort keeps archive order for ties, including unknown starts.
export function newestFirst(a: Trip, b: Trip) {
  const left = startValue(a), right = startValue(b);
  return left === right ? 0 : left > right ? -1 : 1;
}

export function tripTitle(trip: Trip) {
  if (!Number.isFinite(startValue(trip))) return trip.name + ' · Start unknown';
  const start = dateTime.format(trip.started);
  // No auto-name flag in the archive. Only collapse exact generated names.
  return trip.name === newTrip(trip.id, trip.started).name
    ? 'Trip · ' + start : trip.name + ' · ' + start;
}

export function sightingCount(total: number) {
  return total + (total === 1 ? ' sighting' : ' sightings');
}
