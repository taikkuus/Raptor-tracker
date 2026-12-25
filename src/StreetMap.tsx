import {useEffect, useRef} from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

type Props = {
  positions: L.LatLngTuple[];
  selected: number;
  select: (index: number) => void;
  fallback: () => void;
};

export function StreetMap({positions, selected, select, fallback}: Props) {
  const container = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const markers = useRef<L.CircleMarker[]>([]);

  function fit(view: L.Map) {
    view.fitBounds(positions, {padding: [32, 32], maxZoom: 16, animate: false});
  }

  useEffect(() => {
    const view = L.map(container.current!, {attributionControl: false});
    map.current = view;
    L.control.attribution({prefix: false}).addTo(view);
    fit(view);
    const detach = addStreets(view, fallback);
    L.polyline(positions, {color: '#7e22ce', weight: 4, dashArray: '7 5', interactive: false}).addTo(view);
    markers.current = positions.map((position, index) =>
      L.circleMarker(position, {color: '#172033', fillOpacity: 1, weight: 2})
        .on('click', () => select(index)).addTo(view));
    const observer = new ResizeObserver(() => view.invalidateSize());
    observer.observe(container.current!);
    return () => {
      observer.disconnect();
      detach();
      view.remove();
      map.current = null;
    };
  }, [positions, select, fallback]);

  useEffect(() => {
    const view = map.current!;
    markers.current.forEach((marker, i) => {
      marker.setRadius(i === selected ? 11 : 7);
      marker.setStyle({fillColor: i === selected ? '#fb923c' : '#ffffff'});
    });
    markers.current[selected].bringToFront();
    if (!view.getBounds().pad(-0.08).contains(positions[selected])) {
      view.panTo(positions[selected], {animate: false});
    }
  }, [selected, positions]);

  return <>
    <div ref={container} aria-label="Street map of sightings" className="isolate rounded-xl w-full h-[clamp(210px,39dvh,360px)]"/>
    <button className="text-amber-400 py-2" onClick={() => fit(map.current!)}>Fit route</button>
  </>;
}

export function addStreets(view: L.Map, fallback: () => void) {
    const tiles = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap contributors</a>',
      maxZoom: 19,
      updateWhenIdle: true,
      referrerPolicy: 'origin',
    });
    let timer: number;
    const stopTimer = () => window.clearTimeout(timer);
    tiles.on('loading', () => {
      stopTimer();
      timer = window.setTimeout(fallback, 15000);
    }).on('load', stopTimer).on('tileerror', fallback).addTo(view);
    window.addEventListener('offline', fallback);
    return () => {
      stopTimer();
      tiles.off();
      window.removeEventListener('offline', fallback);
      tiles.remove();
    };
}
