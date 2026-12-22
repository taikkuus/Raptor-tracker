import {useRef, useState} from 'react';
import type {Archive} from './trips';

export function History({data, save, restore, close}: {
  data: Archive;
  save: (next: Archive) => void;
  restore: (text: string) => string;
  close: () => void;
}) {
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
    <p role="status" className="text-amber-400 break-words">{notice}</p>
    {[...data.trips].sort((a,b) => b.started - a.started).map(t =>
      <section key={t.id} className="rounded-xl bg-neutral-800 p-4">
        <h2 className="font-bold break-words">{t.name}</h2>
        <p className="text-sm text-neutral-300">{new Date(t.started).toLocaleString()} · Sightings {counts.get(t.id) ?? 0}</p>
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
      </section>)}
  </main>;
}
