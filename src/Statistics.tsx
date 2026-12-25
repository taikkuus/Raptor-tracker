import {useRef} from 'react';
import {statistics} from './metrics';
import type {Archive, Trip} from './trips';

const labels = ['Beginning', 'Middle', 'End'];
const format = (rate: number) => rate < 0.1 ? '<0.1' : rate.toLocaleString(undefined, {
  minimumFractionDigits: 1, maximumFractionDigits: 1,
});

export function Statistics({data, selected, select, close}: {
  data: Archive;
  selected: Trip;
  select: (trip: Trip) => void;
  close: () => void;
}) {
  const summary = useRef<HTMLDivElement>(null);
  const rows = statistics(data).sort((a,b) => b.total - a.total);
  const {total, window} = rows.find(row => row.trip.id === selected.id)!;
  const peak = window && Math.max(...window.thirds);
  const busiest = labels.filter((_,i) => window?.thirds[i] === peak);

  return <>
    <div className="flex items-center justify-between">
      <h2 id="panel-title" className="font-bold">Trip statistics</h2>
      <button className="p-3 text-amber-400" onClick={close}>Close</button>
    </div>
    <div className="max-h-[65dvh] overflow-y-auto space-y-4 text-sm tabular-nums">
      <div ref={summary} tabIndex={-1} aria-live="polite" className="rounded-xl bg-neutral-900 p-3 space-y-2">
        <h3 className="text-lg font-semibold break-words">{selected.name}</h3>
        <p className="text-amber-400 font-bold">{total} {total === 1 ? 'sighting' : 'sightings'} · {window ? format(window.rate) + ' per hour' : 'Rate unavailable'}</p>
        {window ? <>
          <p>{new Date(window.first).toLocaleString()} – {new Date(window.last).toLocaleString()}</p>
          <p>Busiest third{busiest.length > 1 ? ' (tie)' : ''} · {busiest.join(', ')}</p>
          {window.thirds.map((count,i) =>
            <div key={i} className="flex items-center gap-2">
              <span className="w-20 shrink-0">{labels[i]}</span>
              <div className="grow rounded bg-neutral-700" aria-hidden="true">
                <div className="rounded bg-amber-400 h-2" style={{width: count * 100 / peak + '%'}}/>
              </div>
              <span>{count}<span className="sr-only"> sightings</span></span>
            </div>)}
        </> : <p>{!total && 'No sightings yet. '}Rate and chart need valid times for every sighting and at least two distinct times.</p>}
      </div>
      <p className="text-neutral-300">Rate and equal thirds use the time from first to last sighting, including breaks. Short windows can inflate rates.</p>
      <h3 className="font-semibold text-base">Compare trips</h3>
      <div className="divide-y divide-neutral-700">
        {rows.map(({trip, total, window}) =>
          <button key={trip.id} aria-pressed={trip.id === selected.id}
            className="w-full text-left py-3 aria-pressed:text-amber-400 break-words"
            onClick={() => {
              select(trip);
              summary.current?.focus();
              summary.current?.scrollIntoView({block: 'start'});
            }}>
            <strong>{trip.name}</strong> · {new Date(trip.started).toLocaleDateString()}
            <br/>{total} {total === 1 ? 'sighting' : 'sightings'} · {window ? format(window.rate) + ' per hour' : 'Rate unavailable'}
          </button>)}
      </div>
    </div>
  </>;
}
