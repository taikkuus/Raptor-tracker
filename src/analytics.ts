declare const __GOATCOUNTER_CODE__: string;

const preference = 'raptor-tracker.analytics-off';
let disabledHere = false;

export function optedOut() {
  try {
    return disabledHere || localStorage.getItem(preference) !== null;
  } catch {
    return true;
  }
}

export function setOptOut(off: boolean) {
  disabledHere = off;
  try {
    if (off) localStorage.setItem(preference, '1');
    else localStorage.removeItem(preference);
    return true;
  } catch {
    disabledHere = true;
    return false;
  }
}

export function available() {
  return !!__GOATCOUNTER_CODE__ && location.origin === 'https://taikkuus.github.io'
    && location.pathname === '/Raptor-tracker/' && window.top === window
    && navigator.doNotTrack !== '1' && !('globalPrivacyControl' in navigator && navigator.globalPrivacyControl);
}

// GoatCounter pixel parameters. Never derive these from the document or trip data.
const queries = {
  visit: 'p=/Raptor-tracker/',
  history: 'p=open-history&e=true',
  stats: 'p=open-stats&e=true',
};

export function count(action: keyof typeof queries) {
  try {
    if (!available() || !navigator.onLine || optedOut() || !Object.hasOwn(queries, action)) return;
    void fetch(`https://${__GOATCOUNTER_CODE__}.goatcounter.com/count?${queries[action]}&ns=true`, {
      mode: 'cors', credentials: 'omit', referrerPolicy: 'no-referrer',
      cache: 'no-store', redirect: 'error',
    }).catch(() => {});
  } catch {
    // Tracking is best effort. Never retry or interfere with recording.
  }
}
