import {sightingCount, tripTitle} from './tripList';
import {useEffect, useMemo, useRef, useState} from 'react';
import L from 'leaflet';
import {addStreets} from './StreetMap';
import type {Archive, Trip} from './trips';
import type {Sighting} from './types';

function positions(rows: Sighting[]): L.LatLngTuple[] {
  const fixes = rows.filter((s): s is Sighting & {lat:number; lng:number} =>
    s.locationStatus === 'success' && Number.isFinite(s.lat) && Math.abs(s.lat!) <= 90 &&
    Number.isFinite(s.lng) && Math.abs(s.lng!) <= 180).sort((a,b) => a.lng - b.lng);
  if (!fixes.length) return [];
  // Cut the globe in the largest empty gap, independent of trip order.
  let start = fixes[0].lng;
  let gap = start + 360 - fixes[fixes.length - 1].lng;
  for (let i = 1; i < fixes.length; i++) {
    const delta = fixes[i].lng - fixes[i-1].lng;
    if (delta > gap) {
      gap = delta;
      start = fixes[i].lng;
    }
  }
  return fixes.map(({lat, lng}) => [lat, lng < start ? lng + 360 : lng]);
}

function Plot({points}: {points: L.LatLngTuple[]}) {
  const container = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map>(null);
  const [mode, setMode] = useState<'offline'|'online'|'failed'>('offline');
  function fit(view: L.Map) {
    view.fitBounds(points, {paddingTopLeft:[62,44], paddingBottomRight:[34,48], maxZoom:16, animate:false});
  }
  useEffect(() => {
    const view = L.map(container.current!, {attributionControl:false, minZoom:-2, maxZoom:19});
    map.current = view;
    L.control.attribution({prefix:false}).addTo(view);
    L.control.scale({imperial:false}).addTo(view);
    fit(view);
    const layer = L.layerGroup().addTo(view);
    function draw() {
      layer.clearLayers();
      // Fixed anchors prevent centroid drift and overlap. Nearby anchors can
      // only occur in the same or adjacent screen-sized grid cells.
      const size = Math.max(44, String(points.length).length * 9 + 14);
      const groups = new Map<string, {point:L.LatLngTuple; pixel:L.Point; count:number}>();
      for (const point of points) {
        const pixel = view.project(point);
        const x = Math.floor(pixel.x / size), y = Math.floor(pixel.y / size);
        let found = false;
        for (let i=x-1; i<=x+1 && !found; i++) {
          for (let j=y-1; j<=y+1; j++) {
            const group = groups.get(i+','+j);
            if (group && Math.abs(pixel.x-group.pixel.x)<size && Math.abs(pixel.y-group.pixel.y)<size) {
              group.count++;
              found = true;
              break;
            }
          }
        }
        if (!found) groups.set(x+','+y, {point, pixel, count:1});
      }
      for (const {point,count} of groups.values()) {
        const color = count >= 5 ? 'bg-orange-400' : count > 1 ? 'bg-amber-300' : 'bg-white';
        const icon = L.divIcon({iconSize:[size-4,size-4],
          className: color+' cluster-count text-black text-sm font-bold rounded-full border-2 border-black shadow',
          html:String(count)});
        L.marker(point, {icon, keyboard:false, interactive:false,
          title:count+' recorded near '+L.latLng(point).wrap().toString()}).addTo(layer);
      }
    }
    draw();
    view.on('zoomend', draw);
    const observer = new ResizeObserver(() => view.invalidateSize());
    observer.observe(container.current!);
    return () => {observer.disconnect(); view.remove();};
  }, [points]);

  useEffect(() => {
    if (mode === 'online') return addStreets(map.current!, () => setMode('failed'));
  }, [mode, points]);

  return <>
    <div ref={container} aria-label="Recorded sightings. Arrow keys pan, plus and minus zoom."
      className="isolate rounded-xl h-[clamp(230px,42dvh,380px)]"/>
    <div className="flex justify-between items-center gap-2">
      <span>● 1　<span className="text-amber-300">● 2–4</span>　<span className="text-orange-400">● 5+</span></span>
      <button className="text-amber-400 py-3" onClick={() => fit(map.current!)}>Fit all</button>
    </div>
    <p>Numbers count nearby sightings. Zoom in to separate locations. Repeated points stay together.</p>
    <details>
      <summary className="py-3 cursor-pointer">Mapped coordinates</summary>
      {points.map((p,i) => <div key={i}>{L.latLng(p).wrap().toString()}</div>)}
    </details>
    {mode === 'failed' && <p role="status">Street map unavailable. Showing offline counts.</p>}
    <p>Street maps need internet. OpenStreetMap receives your IP address and the area you view. Trip records stay on this device.</p>
    <button className="text-amber-400 py-3" onClick={() => setMode(mode === 'online' ? 'offline' : navigator.onLine ? 'online' : 'failed')}>
      {mode === 'online' ? 'Hide street map' : 'Load street map'}
    </button>
  </>;
}

export function SightingsMap({data, trips, counts, close}: {
  data: Archive;
  trips: Trip[];
  counts: ReadonlyMap<string, number>;
  close: () => void;
}) {
  const ids = trips.map(t => t.id);
  const [selected,setSelected] = useState(ids);
  const rows = useMemo(() => {
    const active = new Set(selected);
    return data.sightings.filter(s => active.has(s.tripId));
  }, [data,selected]);
  const points = useMemo(() => positions(rows), [rows]);
  return <div className="text-sm space-y-2">
    <div className="flex justify-between items-center">
      <h2 id="panel-title" className="font-bold text-lg">Sightings map</h2>
      <button className="p-3 text-amber-400" onClick={close}>Close</button>
    </div>
    <details>
      <summary className="cursor-pointer py-3 text-amber-400">Choose trips ({selected.length} of {ids.length})</summary>
      <button className="p-3" onClick={() => setSelected(ids)}>All trips</button>
      <button className="p-3" onClick={() => setSelected([])}>None</button>
      {trips.map(t => <label key={t.id} className="flex items-center gap-3 py-3 border-t border-neutral-700">
        <input type="checkbox" className="size-5 shrink-0 accent-amber-400" checked={selected.includes(t.id)}
          onChange={e => setSelected(e.target.checked ? [...selected,t.id] : selected.filter(id => id !== t.id))}/>
        <span className="min-w-0 break-words">
          <strong className="block">{sightingCount(counts.get(t.id) ?? 0)}</strong>
          <span className="text-neutral-300">{tripTitle(t)}</span>
        </span>
      </label>)}
    </details>
    <p role="status">{!selected.length ? 'Choose at least one trip.' :
      !rows.length ? 'No sightings on selected trips.' :
      `${points.length} of ${rows.length} mapped · ${rows.length-points.length} without usable GPS`}</p>
    {!!points.length && <Plot points={points}/>}
    <p className="text-neutral-300">Counts reflect where you recorded sightings. Without observation time or full routes, they cannot show sighting rates or habitat density.</p>
  </div>;
}
