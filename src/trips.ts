import type {Sighting} from './types';

export type Trip = {id: string; name: string; started: number};
export type Archive = {version: 1; trips: Trip[]; sightings: Sighting[]; currentTripId: string};
export const key = 'raptor_archive';
export const newTrip = (id: string = crypto.randomUUID(), started = Date.now()): Trip =>
  ({id, started, name: 'Trip ' + new Date(started).toLocaleString()});

function check(ok: unknown, message = 'Invalid trip or sighting data.'): asserts ok {
  if (!ok) throw new Error(message);
}
const validId = (id: string) => typeof id === 'string' && /^[a-zA-Z0-9_-]+$/.test(id);
const date = (n: number) => Number.isSafeInteger(n) && Math.abs(n) <= 8640000000000000;
const fields = (item: object, allowed: string[]) =>
  item && Object.keys(item).every(k => allowed.includes(k));

export function validate(data: Archive): Archive {
  check(data?.version === 1, 'Unsupported backup version. Choose a version 1 JSON backup.');
  check(fields(data, ['version','trips','sightings','currentTripId']) &&
    Array.isArray(data.trips) && Array.isArray(data.sightings));
  const trips = new Set<string>();
  for (const t of data.trips) {
    check(fields(t, ['id','name','started']) && validId(t.id) && date(t.started) &&
      typeof t.name === 'string' && t.name.trim() && t.name.length <= 120);
    check(!trips.has(t.id), 'Duplicate trip ID in file.');
    trips.add(t.id);
  }
  check(trips.has(data.currentTripId), 'Missing selected trip.');
  const seen = new Set<string>();
  for (const s of data.sightings) {
    check(fields(s, ['id','tripId','timestamp','locationStatus','lat','lng','accuracy','locationError']) &&
      validId(s.id) && trips.has(s.tripId) && date(s.timestamp) &&
      ['pending','success','error'].includes(s.locationStatus));
    check(!seen.has(s.id), 'Duplicate sighting ID in file.');
    seen.add(s.id);
    if (s.locationStatus === 'success' || s.lat !== undefined || s.lng !== undefined) {
      check(Number.isFinite(s.lat) && Math.abs(s.lat!) <= 90 &&
        Number.isFinite(s.lng) && Math.abs(s.lng!) <= 180);
    }
    check(s.accuracy === undefined || (Number.isFinite(s.accuracy) && s.accuracy >= 0));
    check(s.locationError === undefined || typeof s.locationError === 'string');
  }
  return data;
}

export function load(stored: string | null): Archive {
  if (stored !== null) return validate(JSON.parse(stored));
  const sightings: Sighting[] = JSON.parse(localStorage.getItem('raptor_sightings') ?? '[]');
  check(Array.isArray(sightings));
  const currentTripId = localStorage.getItem('current_trip_id') ?? crypto.randomUUID();
  const starts = new Map<string, number>();
  for (const s of sightings) {
    starts.set(s.tripId, Math.min(starts.get(s.tripId) ?? Infinity, s.timestamp));
  }
  if (!starts.has(currentTripId)) starts.set(currentTripId, Date.now());
  const trips = Array.from(starts, ([id, start]) => newTrip(id, start));
  return validate({version: 1, trips, currentTripId, sightings});
}

function combine<T extends {id: string}>(local: T[], incoming: T[], kind: string) {
  const records = new Map(local.map(item => [item.id, item]));
  for (const item of incoming) {
    const prior = records.get(item.id);
    if (prior) {
      const keys = Object.keys(item);
      check(keys.length === Object.keys(prior).length && keys.every(k => item[k] === prior[k]),
        'Conflicting ' + kind + ' ID ' + item.id + '. Nothing imported. Keep both backups.');
    } else records.set(item.id, item);
  }
  return Array.from(records.values());
}

export function merge(local: Archive, incoming: Archive): Archive {
  validate(incoming);
  const trips = combine(local.trips, incoming.trips, 'trip');
  const sightings = combine(local.sightings, incoming.sightings, 'sighting');
  if (sightings.length > local.sightings.length) sightings.sort((a,b) => b.timestamp - a.timestamp);
  return {...local, trips, sightings, currentTripId: incoming.currentTripId};
}
