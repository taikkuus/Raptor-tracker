import { useState, useRef, useEffect, useCallback } from 'react';
import { Download, RotateCcw, MapPin, Loader2, AlertCircle, MoreVertical, Plus } from 'lucide-react';
import { Sighting } from './types';

import {Archive, load, key, merge, newTrip} from './trips';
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

  const addSighting = useCallback(() => {
    // Optimistically create the sighting
    const newSighting: Sighting = {
      id: generateId(),
      tripId: currentTripId,
      timestamp: Date.now(),
      locationStatus: 'pending',
    };

    setSightings((prev) => [newSighting, ...prev]);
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
  }, [currentTripId]);

  const undoLastSighting = useCallback(() => {
    if (currentTripSightings.length === 0) return;
    
    if (!showUndoConfirm) {
      setShowUndoConfirm(true);
      setTimeout(() => setShowUndoConfirm(false), 3000);
      return;
    }
    
    const indexToRemove = sightings.findIndex(s => s.tripId === currentTripId);
    if (indexToRemove !== -1) {
      setSightings(prev => {
        const next = [...prev];
        next.splice(indexToRemove, 1);
        return next;
      });
    }
    setShowUndoConfirm(false);
  }, [currentTripSightings.length, sightings, currentTripId, showUndoConfirm]);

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
  if (history) return <History data={data} close={() => setHistory(false)} save={commit}
    restore={text => {
      const current = latest.current.data;
      const next = merge(current, JSON.parse(text));
      save(next);
      return `Trips added ${next.trips.length - current.trips.length} · Sightings added ${next.sightings.length - current.sightings.length}. Existing matches skipped.`;
    }}/>;

  return (
    <div className="bg-neutral-900 text-neutral-100 font-sans flex flex-col items-center">
      <div className="tracker w-full max-w-md flex flex-col shadow-2xl bg-neutral-900">
        
        {/* Header */}
        <header className="flex items-center justify-between px-6 py-[var(--space)] border-b border-neutral-800">
          <div className="min-w-0 pr-3 text-amber-400">
            <h1 className="text-lg leading-5 font-bold tracking-tight text-neutral-100">Raptor Tracker</h1>
            <p className="truncate text-xs">Current · {currentName}</p>
          </div>
          <div className="relative">
            <button
              onClick={() => { setShowUndoConfirm(false); setShowMenu(!showMenu); }}
              className="p-2 text-neutral-300 bg-neutral-800 hover:bg-neutral-700 rounded-lg transition-colors active:scale-95"
            >
              <MoreVertical className="w-5 h-5" />
            </button>
            
            {showMenu && (
              <>
                <div className="fixed inset-0 z-10" onClick={() => setShowMenu(false)}></div>
                <div className="absolute right-0 mt-2 w-56 bg-neutral-800 border border-neutral-700 rounded-xl shadow-xl z-20 py-1 overflow-hidden">
                  <p className="px-4 py-2 text-sm text-amber-400 break-words">Current · {currentName}</p>
                  <button
                    onClick={() => {
                      const trip = newTrip();
                      commit({...data, trips: [...data.trips, trip], currentTripId: trip.id});
                      setShowMenu(false);
                    }}
                    className="w-full flex items-center gap-2 px-4 py-3 text-sm font-medium text-neutral-200 hover:bg-neutral-700 transition-colors text-left"
                  >
                    <Plus className="w-4 h-4" />
                    Start New Trip
                  </button>
                  <button className="w-full px-4 py-3 text-sm text-left hover:bg-neutral-700"
                    onClick={() => { setHistory(true); setShowMenu(false); }}>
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
            onClick={addSighting}
            className="group relative aspect-square w-64 rounded-full bg-amber-500 hover:bg-amber-400 active:bg-amber-600 transition duration-200 shadow-[0_0_40px_rgba(245,158,11,0.2)] hover:shadow-[0_0_60px_rgba(245,158,11,0.4)] active:scale-95 flex flex-col items-center justify-center gap-4"
          >
            <div className="absolute inset-0 rounded-full border-4 border-amber-500/30 scale-110 group-hover:scale-105 group-active:scale-100 transition-transform duration-300"></div>
            <img src={import.meta.env.BASE_URL + "hawk-logo.png"} alt="Add Raptor" className="w-24 h-24 pixelated drop-shadow-md" onError={(e) => {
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
