import {Archive, newTrip} from './trips';

export const modeKey = 'raptor_daily_mode';
export const choiceKey = 'raptor_daily_choice';
export const modes = {
  manual: 'Manual',
  ask: 'Ask on a new day',
  auto: 'Automatically start a new trip',
};

export function readMode() {
  const mode = localStorage.getItem(modeKey);
  return mode === 'ask' || mode === 'auto' ? mode : 'manual';
}

// Compare calendar days in the device's current zone, including DST changes.
export function day(time: number) {
  const d = new Date(time);
  return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate());
}

export function choice(id: string, time: number) {
  return JSON.stringify([id, day(time)]);
}

export function needsTrip(data: Archive, time: number, decision: string | null) {
  const id = data.currentTripId;
  if (decision === choice(id, time)) return false;
  const today = day(time);
  const trip = data.trips.find(t => t.id === id)!;
  if (day(trip.started) >= today) return false;
  let populated = false;
  for (const row of data.sightings) {
    if (row.tripId !== id) continue;
    if (day(row.timestamp) >= today) return false;
    populated = true;
  }
  return populated;
}

export function startTrip(data: Archive, time: number): Archive {
  const trip = newTrip(undefined, time);
  return {...data, currentTripId: trip.id, trips: [...data.trips, trip]};
}
