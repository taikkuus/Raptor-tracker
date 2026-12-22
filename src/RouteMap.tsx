import {useState} from 'react';
import type {Sighting} from './types';

type Fix = Sighting & {lat: number; lng: number};

function project(rows: Sighting[]) {
  const fixes = rows.filter((s): s is Fix => s.locationStatus === 'success' &&
    Number.isFinite(s.lat) && Math.abs(s.lat!) <= 90 &&
    Number.isFinite(s.lng) && Math.abs(s.lng!) <= 180)
    .sort((a,b) => a.timestamp - b.timestamp);
  if (!fixes.length) return [];

  // Unwrap longitude across the date line and scale east-west at mid-latitude.
  let west = Infinity, east = -Infinity, south = Infinity, north = -Infinity;
  let longitude = fixes[0].lng;
  const xs = fixes.map(({lng,lat}) => {
    longitude = lng + 360 * Math.round((longitude - lng) / 360);
    west = Math.min(west, longitude);
    east = Math.max(east, longitude);
    south = Math.min(south, lat);
    north = Math.max(north, lat);
    return longitude;
  });
  const aspect = Math.cos((north + south) * Math.PI / 360);
  const scale = Math.min(248 / ((east - west) * aspect), 176 / (north - south), 1e9);
  return fixes.map((fix,i) => ({
    ...fix,
    x: 140 + (xs[i] - (east + west) / 2) * aspect * scale,
    y: 104 - (fix.lat - (north + south) / 2) * scale,
  }));
}

export function RouteMap({rows}: {rows: Sighting[]}) {
  const points = project(rows);
  const [selected, select] = useState(0);
  const active = points[selected] ?? points[0];
  return <div className="space-y-3">
    <p>{points.length} mapped · {rows.length - points.length} without usable GPS</p>
    {!active ? <p>No GPS points to show for this trip.</p> : <>
      <svg viewBox="0 0 280 208" className="w-full bg-neutral-950 rounded-xl" role="img"
        aria-label="North-up sighting map in time order">
        <defs><pattern id="grid" width="28" height="26" patternUnits="userSpaceOnUse">
          <path d="M28 0H0V26" fill="none" stroke="#333"/>
        </pattern></defs>
        <rect width="280" height="208" fill="url(#grid)"/>
        <polyline points={points.map(p => p.x + ',' + p.y).join(' ')}
          stroke="#fbbf24" strokeWidth="2" strokeDasharray="5 3" fill="none"/>
        {points.map(p => <circle key={p.id} cx={p.x} cy={p.y} r="5" fill="#fbbf24" stroke="#171717"/>)}
        <circle cx={active.x} cy={active.y} r="10" stroke="white" strokeWidth="2" fill="none"/>
      </svg>
      <p className="text-sm text-neutral-300">North up · Approximate path between sightings only. Gaps may span missing GPS fixes. No roads or travel track.</p>
      <div className="flex justify-between items-center text-amber-400">
        <button className="p-3 disabled:opacity-40" disabled={!selected} onClick={() => select(selected-1)}>Previous</button>
        <span>{selected+1} / {points.length}</span>
        <button className="p-3 disabled:opacity-40" disabled={selected >= points.length-1} onClick={() => select(selected+1)}>Next</button>
      </div>
      <p aria-live="polite" className="text-center tabular-nums">{new Date(active.timestamp).toLocaleString()}<br/>
        {active.lat.toFixed(5)}°, {active.lng.toFixed(5)}°</p>
    </>}
  </div>;
}
