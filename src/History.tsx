import {count} from './analytics';
import {newestFirst, sightingCount, tripTitle} from './tripList';
import {SightingsMap} from './SightingsMap';
import {Statistics} from './Statistics';
import {useRef, useState} from 'react';
import {RouteMap} from './RouteMap';
import {newTrip, type Trip, type Archive} from './trips';

export function History({data, save, restore, close}: {
  data: Archive;
  save: (next: Archive) => boolean;
  restore: (text: string) => string;
  close: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [panel, setPanel] = useState<{clusters: true} | {stats: Trip} | {map: Trip} | {remove: Trip | null} | null>(null);
  function open(next: NonNullable<typeof panel>) {
    setPanel(next);
    dialog.current?.showModal();
    if ('stats' in next) count('stats');
  }
  const target = panel && 'remove' in panel ? panel.remove : null;
  const affected = target ? data.sightings.filter(s => s.tripId === target.id) : data.sightings;
  const ordered = [...data.trips].sort(newestFirst);
  const switching = target?.id === data.currentTripId;
  const remaining = target ? data.trips.filter(t => t.id !== target.id) : [];
  const next = switching ? ordered.find(t => t.id !== target.id)
    : remaining.find(t => t.id === data.currentTripId);

  function remove() {
    const current = next ?? newTrip();
    const trips = next ? remaining : [current];
    const sightings = data.sightings.filter(s => target && s.tripId !== target.id);
    if (!save({...data, trips, sightings, currentTripId: current.id})) return;
    const deleted = target ? `Deleted “${target.name}”.` : 'Cleared all trips and sightings.';
    const outcome = !next ? `Created and selected a new empty trip “${current.name}”.`
      : switching ? `“${current.name}” is now current.` : `“${current.name}” is still current.`;
    setNotice(deleted + ' ' + outcome);
    dialog.current?.close();
    window.scrollTo(0, 0);
  }
  const [notice, setNotice] = useState('');
  const chooser = useRef<HTMLInputElement>(null);
  function download() {
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([JSON.stringify(data)], {type: 'application/json'}));
    link.download = 'raptor-backup-' + Date.now() + '.json';
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 60000);
  }
  const counts = new Map<string, number>();
  for (const s of data.sightings) counts.set(s.tripId, (counts.get(s.tripId) ?? 0) + 1);
  return <main className="mx-auto max-w-md min-h-dvh bg-neutral-900 text-white p-4 space-y-4 pb-12">
    <div className="flex items-center justify-between">
      <h1 className="text-xl font-bold">Trip history</h1>
      <button className="text-amber-400 p-3" onClick={close}>Done</button>
    </div>
    <p role="status" className="text-amber-400 break-words">{notice}</p>
    <div className="grid grid-cols-2 gap-2">
      <button className="rounded-xl bg-amber-500 text-black py-3 font-semibold" onClick={download}>Back up JSON</button>
      <button className="rounded-xl bg-neutral-700" onClick={() => chooser.current?.click()}>Restore JSON</button>
      <input hidden ref={chooser} type="file" accept=".json,application/json" onChange={async e => {
        const file = e.target.files?.[0];
        e.target.value = '';
        if (!file) return;
        try {
          setNotice(restore(await file.text()));
        } catch (error) {
          setNotice(error instanceof SyntaxError ? 'Invalid JSON. Nothing imported.' : String(error));
        }
      }}/>
    </div>
    <p className="text-sm text-neutral-300">Keep backups private. They include GPS data. Restore merges records and opens the saved trip. Back up first.</p>
    <button className="w-full rounded-xl border border-amber-400 text-amber-400 py-3" onClick={() => open({clusters: true})}>Sightings map</button>
    {ordered.map(t =>
      <section key={t.id} className="rounded-xl bg-neutral-800 p-4">
        <h2 className="font-bold break-words">{tripTitle(t)}</h2>
        <p className="text-sm text-neutral-300">{sightingCount(counts.get(t.id) ?? 0)}</p>
        <div className="flex justify-between items-center mt-2 text-amber-400">
          <button className="py-3" onClick={() => {
            const name = window.prompt('Trip name', t.name)?.trim();
            if (!name) return;
            if (name.length > 120) return setNotice('Use 120 characters or fewer.');
            save({...data, trips: data.trips.map(row => row.id === t.id ? {...row, name} : row)});
          }}>Rename</button>
          {data.currentTripId === t.id ? <strong>Current</strong> :
            <button className="p-3" onClick={() => {save({...data, currentTripId: t.id}); close();}}>Resume</button>}
        </div>
        <div className="flex justify-between border-t border-neutral-700">
          <button className="py-3 text-amber-400" onClick={() => open({map: t})}>Route map</button>
          <button className="py-3 text-amber-400" onClick={() => open({stats: t})}>Stats</button>
          <button className="py-3 text-red-300" onClick={() => open({remove: t})}>Delete trip</button>
        </div>
      </section>)}
    <button className="w-full p-3 text-red-300 border border-red-400/40 rounded-xl"
      onClick={() => open({remove: null})}>Clear all trips</button>
    <dialog ref={dialog} onClose={() => setPanel(null)}
      className="m-auto w-[92%] max-w-md rounded-xl bg-neutral-800 text-white p-4 backdrop:bg-black/80"
      aria-labelledby="panel-title">
      {panel && ('clusters' in panel ? <SightingsMap trips={ordered} counts={counts} data={data} close={() => dialog.current?.close()}/> : 'stats' in panel ? <Statistics data={data} selected={panel.stats}
        select={stats => setPanel({stats})} close={() => dialog.current?.close()}/> : 'map' in panel ? <>
        <div className="flex justify-between items-center mb-2">
          <h2 id="panel-title" className="font-bold break-all">{panel.map.name}</h2>
          <button className="p-3 text-amber-400" onClick={() => dialog.current?.close()}>Close</button>
        </div>
        <RouteMap rows={data.sightings.filter(s => s.tripId === panel.map.id)}/>
      </> : <div className="space-y-4">
        <h2 id="panel-title" className="font-bold break-words">{target ? 'Delete ' + target.name + '?' : 'Clear all trips?'}</h2>
        <p>Trips to delete {target ? 1 : data.trips.length} · Sightings to delete {affected.length}</p>
        <p className="break-words">Permanent in this tracker. No Undo. {!next
          ? 'No trips will remain, so a new empty trip will be created and selected.'
          : switching ? `“${next.name}” will become current.` : `“${next.name}” will stay current.`}</p>
        <button className="w-full p-3 rounded-xl bg-amber-500 text-black font-bold" onClick={download}>Back up all trips first</button>
        <button className="w-full p-3 rounded-xl bg-neutral-700" onClick={() => dialog.current?.close()}>Cancel</button>
        <button className="w-full p-3 rounded-xl bg-red-800" onClick={remove}>
          {target ? 'Permanently delete trip' : 'Permanently clear all trips'}
        </button>
      </div>)}
    </dialog>
  </main>;
}
