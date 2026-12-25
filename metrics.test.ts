import assert from 'node:assert/strict';
import test from 'node:test';
import {statistics, summarize} from './src/metrics';

test('unusable windows keep totals without rates or charts', () => {
  for (const times of [[], [0], [5,5], [0,1,NaN], [1,2,1e16], [1,2,undefined as unknown as number]])
    assert.deepEqual(summarize(times), {total: times.length, window: null});
});

test('unsorted sightings, duplicates, exact boundaries and a resumed trip', () => {
  const hour = 3600000;
  const times = [24*hour, 8*hour, 0, 8*hour, 16*hour, 1];
  assert.deepEqual(summarize(times).window, {
    first: 0, last: 24*hour, thirds: [2,2,2], rate: 0.25,
  });
});

test('group by ID even for identical names, excluding orphan records', () => {
  const trips = ['a','b'].map(id => ({id, name:'Trip', started:0}));
  const sightings = ['a','unknown','a'].map((tripId,i) => ({
    id: String(i), tripId, timestamp:i, locationStatus:'error' as const,
  }));
  assert.deepEqual(statistics({trips,sightings}).map(s => s.total), [2,0]);
});
