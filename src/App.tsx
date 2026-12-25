import {AnalyticsSettings} from './AnalyticsSettings';
import {count} from './analytics';
import { useState, useRef, useEffect, useCallback } from 'react';
import { Download, RotateCcw, MapPin, Loader2, AlertCircle, MoreVertical, Plus } from 'lucide-react';
import { Sighting } from './types';

import {Archive, load, key, merge} from './trips';
import {choice, choiceKey, modeKey, modes, needsTrip, readMode, startTrip} from './daily';
import {History} from './History';

const generateId = () => crypto.randomUUID();

function HawkIcon(props: React.SVGProps<SVGSVGElement>) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width="24"
      height="24"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      {...props}
    >
      <path d="M12 2a2 2 0 0 0-2 2c0 4 1 6 2 8 1-2 2-4 2-8a2 2 0 0 0-2-2z" />
      <path d="M10.5 7.5L2 12c3.5-.5 6-2 8-5" />
      <path d="M13.5 7.5L22 12c-3.5-.5-6-2-8-5" />
      <path d="M12 12l-2 8 2 2 2-2-2-8" />
    </svg>
  );
}

export default function App() {
  const [initial] = useState(() => {
    try {
      const raw = localStorage.getItem(key);
      return {data: load(raw), raw};
    } catch {
      return null;
    }
  });
  if (!initial) return <p>Cannot read saved trips. Nothing was overwritten. Check browser storage and keep site data intact.</p>;
  return <Tracker initial={initial}/>;
}

function Tracker({initial}: {initial: {data: Archive; raw: string | null}}) {
  const [data, setData] = useState(initial.data);
  const latest = useRef(initial);
  const [history, setHistory] = useState(false);
  const {sightings, currentTripId} = data;
  function save(next: Archive) {
    const raw = JSON.stringify(next);
    if (localStorage.getItem(key) !== latest.current.raw) {
      throw new Error('Trips changed in another tab. Reload before continuing.');
    }
    localStorage.setItem(key, raw);
    latest.current = {data: next, raw};
    setData(next);
  }
  function commit(next: Archive) {
    try { save(next); return true; }
    catch (error) { window.alert('Could not save. ' + error); return false; }
  }
  function setSightings(update: (rows: Sighting[]) => Sighting[]) {
    const current = latest.current.data;
    commit({...current, sightings: update(current.sightings)});
  }
  const [isAdding, setIsAdding] = useState(false);
  const [showUndoConfirm, setShowUndoConfirm] = useState(false);
  const [showMenu, setShowMenu] = useState(false);

  useEffect(() => {
    if (latest.current.raw === null) commit(initial.data);
  }, []);

  const currentTripSightings = sightings.filter(s => s.tripId === currentTripId);

  const [mode, setMode] = useState(readMode);
  const prompt = useRef<HTMLDialogElement>(null);
  const pending = useRef<{time: number; add: boolean} | null>(null);
  const [addingFromPrompt, setAddingFromPrompt] = useState(false);
  const [notice, setNotice] = useState('');

  function remember(id: string, time: number) {
    try { localStorage.setItem(choiceKey, choice(id, time)); }
    catch { window.alert('Could not remember this trip choice for today.'); }
  }

  function checkDay(add = false) {
    if (pending.current) return;
    const time = Date.now();
    const current = latest.current.data;
    const setting = readMode();
    setMode(setting);
    const due = setting !== 'manual' && needsTrip(current, time, localStorage.getItem(choiceKey));
    if (due && setting === 'ask') {
      pending.current = {time, add};
      setAddingFromPrompt(add);
      setShowMenu(false);
      setShowUndoConfirm(false);
      prompt.current!.showModal();
    } else if (add || due) {
      finish(time, add, due);
    }
  }

  useEffect(() => {
    if (history) return;
    const check = () => {
      if (!document.hidden) checkDay();
    };
    check();
    window.addEventListener('focus', check);
    window.addEventListener('pageshow', check);
    document.addEventListener('visibilitychange', check);
    return () => {
      window.removeEventListener('focus', check);
      window.removeEventListener('pageshow', check);
      document.removeEventListener('visibilitychange', check);
    };
  }, [history]);

  function answer(create: boolean | null) {
    const request = pending.current;
    if (!request) return;
    prompt.current!.close();
    pending.current = null;
    const {time, add} = request;
    if (create === null) {
      setNotice('Cancelled · No sighting added');
      return;
    }
    if (!create) remember(latest.current.data.currentTripId, time);
    finish(time, add, create);
  }

  function finish(time: number, add: boolean, create: boolean) {
    const current = latest.current.data;
    const target = create ? startTrip(current, time) : current;
    setShowUndoConfirm(false);
    setNotice(create ? 'New trip' : '');
    if (!add) {
      if (create && !commit(target)) setNotice('');
      return;
    }
    const newSighting: Sighting = {
      id: generateId(),
      tripId: target.currentTripId,
      timestamp: time,
      locationStatus: 'pending',
    };

    if (!commit({...target, sightings: [newSighting, ...target.sightings]})) {
      setNotice('No sighting added');
      return;
    }
    setIsAdding(true);

    // Fetch location
    if ('geolocation' in navigator) {
      // Fallback timeout in case the browser silently drops the request (e.g. Firefox iframe strict policies)
      const fallbackTimeout = setTimeout(() => {
        setIsAdding(false);
      }, 12000);

      navigator.geolocation.getCurrentPosition(
        (position) => {
          clearTimeout(fallbackTimeout);
          setSightings((prev) =>
            prev.map((s) =>
              s.id === newSighting.id
                ? {
                    ...s,
                    locationStatus: 'success',
                    lat: position.coords.latitude,
                    lng: position.coords.longitude,
                    accuracy: position.coords.accuracy,
                  }
                : s
            )
          );
          setIsAdding(false);
        },
        (error) => {
          clearTimeout(fallbackTimeout);
          setSightings((prev) =>
            prev.map((s) =>
              s.id === newSighting.id
                ? {
                    ...s,
                    locationStatus: 'error',
                    locationError: error.message,
                  }
                : s
            )
          );
          setIsAdding(false);
        },
        {
          enableHighAccuracy: true,
          timeout: 10000,
          maximumAge: 0,
        }
      );
    } else {
      setSightings((prev) =>
        prev.map((s) =>
          s.id === newSighting.id
            ? {
                ...s,
                locationStatus: 'error',
                locationError: 'Geolocation not supported',
              }
            : s
        )
      );
      setIsAdding(false);
    }
  }

  const undoId = useRef<string | null>(null);
  const undoTimer = useRef<number | undefined>(undefined);
  function undoLastSighting() {
    const current = latest.current.data;
    const last = current.sightings.find(s => s.tripId === current.currentTripId);
    if (!last) return;
    window.clearTimeout(undoTimer.current);
    if (!showUndoConfirm || undoId.current !== last.id) {
      undoId.current = last.id;
      setShowUndoConfirm(true);
      undoTimer.current = window.setTimeout(() => setShowUndoConfirm(false), 3000);
      return;
    }
    undoId.current = null;
    setSightings(rows => rows.filter(row => row.id !== last.id));
    setShowUndoConfirm(false);
  }

  const exportToCSV = useCallback(() => {
    if (sightings.length === 0) {
      return;
    }

    const headers = ['ID', 'Trip ID', 'Date', 'Time', 'Latitude', 'Longitude', 'Accuracy (m)', 'Location Status', 'Error Message'];
    
    const rows = sightings.map((s) => {
      const date = new Date(s.timestamp);
      return [
        s.id,
        s.tripId,
        date.toLocaleDateString(),
        date.toLocaleTimeString(),
        s.lat ?? '',
        s.lng ?? '',
        s.accuracy ?? '',
        s.locationStatus,
        s.locationError ?? '',
      ].map(val => `"${String(typeof val === 'string' && /^[=+@\-\t\r]/.test(val) ? "'" + val : val).replace(/"/g, '""')}"`).join(',');
    });

    const csvContent = [headers.join(','), ...rows].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    
    const link = document.createElement('a');
    link.setAttribute('href', url);
    link.setAttribute('download', `raptor_sightings_${new Date().toISOString().split('T')[0]}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  }, [sightings]);

  const currentName = data.trips.find(t => t.id === currentTripId)?.name;
  if (history) return <History data={data} close={() => setHistory(false)} save={next => {
    const changed = next.currentTripId !== latest.current.data.currentTripId;
    if (!commit(next)) return false;
    if (changed) remember(next.currentTripId, Date.now());
    return true;
  }}
    restore={text => {
      const current = latest.current.data;
      const next = merge(current, JSON.parse(text));
      save(next);
      remember(next.currentTripId, Date.now());
      return `Trips added ${next.trips.length - current.trips.length} · Sightings added ${next.sightings.length - current.sightings.length}. Existing matches skipped.`;
    }}/>;

  return (
    <div className="bg-neutral-900 text-neutral-100 font-sans flex flex-col items-center">
      <div className="tracker w-full max-w-md flex flex-col shadow-2xl bg-neutral-900">
        
        <dialog ref={prompt} aria-labelledby="daily-title"
          onCancel={event => { event.preventDefault(); answer(addingFromPrompt ? null : false); }}
          className="m-auto w-80 max-w-[90vw] rounded-xl bg-neutral-800 text-white p-5 backdrop:bg-black/75">
          <p id="daily-title" className="font-bold text-lg">Start a new trip today?</p>
          <p className="my-3 break-words">Current · {currentName}</p>
          <p className="text-sm text-neutral-300">{addingFromPrompt
            ? 'Your sighting will be added to the trip you choose.'
            : 'Your choice applies for today.'}</p>
          <button className="mt-4 w-full rounded-lg bg-amber-400 text-black p-3" onClick={() => answer(true)}>Start a new trip</button>
          <button className="w-full p-3" onClick={() => answer(false)}>Continue current trip</button>
          {addingFromPrompt && <button className="w-full p-3" onClick={() => answer(null)}>Cancel sighting</button>}
        </dialog>

        {/* Header */}
        <header className="flex items-center justify-between px-6 py-[var(--space)] border-b border-neutral-800">
          <div className="min-w-0 pr-3 text-amber-400">
            <h1 className="text-lg leading-5 font-bold tracking-tight text-neutral-100">Raptor Tracker</h1>
            <p role="status" className="truncate text-xs">{notice || 'Current'} · {currentName}</p>
          </div>
          <div className="relative">
            <button
              aria-label="Trip menu and settings" aria-expanded={showMenu}
              onClick={() => { setShowUndoConfirm(false); setShowMenu(!showMenu); }}
              className="p-2 text-neutral-300 bg-neutral-800 hover:bg-neutral-700 rounded-lg transition-colors active:scale-95"
            >
              <MoreVertical className="w-5 h-5" />
            </button>
            
            {showMenu && (
              <>
                <div className="fixed inset-0 z-10" onClick={() => setShowMenu(false)}></div>
                <div className="absolute right-0 mt-2 w-80 max-w-[85vw] max-h-[75dvh] overflow-y-auto bg-neutral-800 border border-neutral-700 rounded-xl shadow-xl z-20 py-1">
                  <p className="px-4 py-2 text-sm text-amber-400 break-words">Current · {currentName}</p>
                  <button
                    onClick={() => {
                      finish(Date.now(), false, true);
                      setShowMenu(false);
                    }}
                    className="w-full flex items-center gap-2 px-4 py-3 text-sm font-medium text-neutral-200 hover:bg-neutral-700 transition-colors text-left"
                  >
                    <Plus className="w-4 h-4" />
                    Start New Trip
                  </button>
                  <button className="w-full px-4 py-3 text-sm text-left hover:bg-neutral-700"
                    onClick={() => { setNotice(''); setHistory(true); count('history'); setShowMenu(false); }}>
                    Trips &amp; backups
                  </button>
                  <button
                    onClick={() => {
                      exportToCSV();
                      setShowMenu(false);
                    }}
                    disabled={sightings.length === 0}
                    className="w-full flex items-center gap-2 px-4 py-3 text-sm font-medium text-neutral-200 hover:bg-neutral-700 disabled:opacity-50 disabled:hover:bg-transparent transition-colors text-left"
                  >
                    <Download className="w-4 h-4" />
                    Export All Data (CSV)
                  </button>
                  <label className="block border-t border-neutral-700 p-3 text-sm">
                    Daily trip settings
                    <select className="mt-2 w-full rounded bg-neutral-900 px-1 py-3 text-white" value={mode}
                      onChange={event => {
                        try { localStorage.setItem(modeKey, event.target.value); }
                        catch { window.alert('Could not save daily trip settings.'); return; }
                        setShowMenu(false);
                        checkDay();
                      }}>
                      {Object.entries(modes).map(([value, label]) =>
                        <option key={value} value={value}>{label}</option>)}
                    </select>
                  </label>
                  <p className="px-3 pb-3 text-xs text-neutral-300">Uses local days. Empty trips stay active. Resuming or restoring a trip keeps it active today.</p>
                  <AnalyticsSettings/>
                </div>
              </>
            )}
          </div>
        </header>

        {/* Main Action Area */}
        <main className="flex-1 flex flex-col items-center justify-center px-6 py-[var(--space)]">
          
          <div className="text-center mb-[calc(2*var(--space))]">
            <h2 className="text-6xl font-black text-white tracking-tighter mb-2">
              {currentTripSightings.length}
            </h2>
            <p className="text-neutral-400 font-medium uppercase tracking-widest text-sm">
              Trip Sightings
            </p>
          </div>

          <button
            onClick={() => checkDay(true)}
            className="group relative aspect-square w-64 rounded-full bg-amber-500 hover:bg-amber-400 active:bg-amber-600 transition duration-200 shadow-[0_0_40px_rgba(245,158,11,0.2)] hover:shadow-[0_0_60px_rgba(245,158,11,0.4)] active:scale-95 flex flex-col items-center justify-center gap-4"
          >
            <div className="absolute inset-0 rounded-full border-4 border-amber-500/30 scale-110 group-hover:scale-105 group-active:scale-100 transition-transform duration-300"></div>
            <img src={import.meta.env.BASE_URL + "raptor.png"} alt="" className="w-24 h-24 object-contain drop-shadow-md" onError={(e) => {
              e.currentTarget.style.display = 'none';
              e.currentTarget.nextElementSibling?.classList.remove('hidden');
            }} />
            <HawkIcon className="w-20 h-20 text-neutral-900 drop-shadow-sm hidden" />
            <span className="text-2xl font-black text-neutral-900 uppercase tracking-wider">
              Add Raptor
            </span>
          </button>

          {/* Feedback Area */}
          <div className="min-h-8 mt-[var(--space)] flex items-center justify-center text-sm font-medium">
            {isAdding && (
              <span className="flex items-center gap-2 text-amber-500 animate-pulse">
                <Loader2 className="w-4 h-4 animate-spin" />
                Acquiring Location...
              </span>
            )}
            {!isAdding && currentTripSightings[0]?.locationStatus === 'error' && (
              <span className="flex items-center gap-2 text-red-400">
                <AlertCircle className="w-4 h-4" />
                Location failed (saved without GPS)
              </span>
            )}
            {!isAdding && currentTripSightings[0]?.locationStatus === 'success' && (
              <span className="flex items-center gap-2 text-emerald-400">
                <MapPin className="w-4 h-4" />
                Location secured
              </span>
            )}
          </div>
        </main>

        {/* Bottom Bar */}
        <div className="w-full px-6 pb-[var(--space)] bg-gradient-to-t from-neutral-950 to-transparent">
          <button
            onClick={undoLastSighting}
            disabled={currentTripSightings.length === 0}
            className={`w-full flex items-center justify-center gap-2 py-4 font-semibold rounded-xl transition-all active:scale-95 ${
              showUndoConfirm
                ? 'bg-red-500/20 hover:bg-red-500/30 text-red-400'
                : 'bg-neutral-800 hover:bg-neutral-700 disabled:bg-neutral-800/50 disabled:text-neutral-600 text-neutral-300'
            }`}
          >
            <RotateCcw className="w-5 h-5" />
            {showUndoConfirm ? 'Tap again to confirm' : 'Undo Last Entry'}
          </button>
        </div>

      </div>
    </div>
  );
}
