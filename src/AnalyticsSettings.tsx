import {useState} from 'react';
import {available, optedOut, setOptOut} from './analytics';

export function AnalyticsSettings() {
  const [off, setOff] = useState(optedOut);
  const [failed, setFailed] = useState(false);
  return <div className="border-t border-neutral-700 p-3 text-xs text-neutral-300">
    <p>GoatCounter counts app loads and openings of Trips and Stats. It receives your IP and browser information. No trip data or GPS is sent.</p>
    {!available() && <p className="mt-2">Analytics is inactive here.</p>}
    <label className="flex items-center gap-2 min-h-12 text-sm text-white">
      <input className="size-5" type="checkbox" checked={off} onChange={event => {
        setFailed(!setOptOut(event.target.checked));
        setOff(optedOut());
      }}/>
      Opt out of analytics on this browser
    </label>
    {failed && <p role="status">Couldn’t save your choice. Analytics is off for this page.</p>}
  </div>;
}
