import assert from 'node:assert/strict';
import test from 'node:test';
import {choice, needsTrip} from './src/daily';
import {Archive, newTrip} from './src/trips';

test('local days through DST, UTC boundaries and time zone changes', () => {
  const original = process.env.TZ;
  try {
    for (const zone of ['America/Los_Angeles', 'Pacific/Auckland', 'Asia/Kathmandu']) {
      process.env.TZ = zone;
      for (const month of [2, 10]) {
        const start = +new Date(2026, month, month === 2 ? 8 : 1);
        const end = new Date(start);
        end.setHours(23, 59, 59, 999);
        const tomorrow = +end + 1;
        const data: Archive = {version: 1, currentTripId: 'a', trips: [newTrip('a', start)], sightings: []};
        assert.equal(needsTrip(data, tomorrow, null), false);
        data.sightings.push({id:'s', tripId:'a', timestamp:start, locationStatus:'pending'});
        assert.equal(needsTrip(data, +end, null), false);
        assert.equal(needsTrip(data, tomorrow, null), true);
        assert.equal(needsTrip(data, tomorrow, choice('a', tomorrow)), false);
        data.sightings.push({...data.sightings[0], id:'today', timestamp:tomorrow});
        assert.equal(needsTrip(data, tomorrow, null), false);
      }
    }
  } finally {
    if (original === undefined) delete process.env.TZ;
    else process.env.TZ = original;
  }
});
