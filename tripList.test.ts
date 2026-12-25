import assert from 'node:assert/strict';
import test from 'node:test';
import {newTrip, type Trip} from './src/trips';
import {newestFirst, tripTitle, sightingCount} from './src/tripList';

test('sort by start with stable ties and unknown times last', () => {
  const trips = [0, NaN, 7, undefined, 7, -2, 1e16].map((started, i) =>
    ({id: String(i), started, name: 'Legacy'} as Trip));
  assert.deepEqual([...trips].sort(newestFirst).map(t => t.id), ['2','4','0','5','1','3','6']);
  assert.equal(tripTitle(trips[3]), 'Legacy · Start unknown');
});

test('condense only exact default names and retain renamed titles', () => {
  const trip = newTrip('id', 1700000000000);
  assert.equal(tripTitle(trip), 'Trip · ' + new Date(trip.started).toLocaleString(undefined,
    {dateStyle: 'medium', timeStyle: 'short'}));
  assert.ok(tripTitle({...trip, name:'Trip 42'}).startsWith('Trip 42 · '));
  assert.deepEqual([0,1,2].map(sightingCount), ['0 sightings','1 sighting','2 sightings']);
});
