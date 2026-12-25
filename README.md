# Raptor Tracker

Use Node 24 and run `npm ci`, `npm run lint`, then `npm run build`.
Run `npm run preview` and open http://localhost:4173/Raptor-tracker/.
For development, `npm run dev` serves / without offline caching.
The app uses one screen and has no nested routes.

## GitHub Pages releases

Every push to main, including a merged PR, starts Deploy Raptor Tracker.
The workflow checks types, builds the site, and runs the Chromium tests
before uploading dist. Only the deployment job can publish to Pages.
Releases run one at a time. GitHub can replace a pending run with a newer
one while the active release finishes.

Keep Settings → Pages → Build and deployment set to GitHub Actions.
Check Actions → Deploy Raptor Tracker for the commit and result.
To retry the current release, choose Run workflow and select main.
To roll back, revert the unwanted changes through a reviewed PR into main.
The revert triggers deployment automatically. Manual runs also use main.
After success, open https://taikkuus.github.io/Raptor-tracker/ online.

## Offline use and testing

Visit the project URL online and let the service worker finish installing
before going offline. After an update, close all tracker tabs and reopen
to activate the new version. GPS depends on device availability and
permission. Sightings are saved even when location fails.

Sightings and trip IDs stay in browser local storage. They do not transfer
between origins or devices. Other pages on the same origin can access that
storage. Keep exports private and back up before clearing site data.

After building, run `python -m pip install playwright` and
`python -m playwright install chromium`, then `python test_pages.py`.
The test serves dist under the project path and uses an isolated mobile
browser with synthetic GPS to check offline reload and persistence.

## Trips and backups

From the three-dot menu, Start New Trip creates a dated trip and keeps
the previous one, even when empty. Open Trips & backups to see counts,
rename a trip or resume recording on it. Counts come from the sightings.

Choose Back up JSON to download all trips, their sightings and the current
selection. Wait for location acquisition to finish first. A pending GPS
record stays pending in a snapshot. Keep files private, since they may
contain precise locations. Store a copy outside the browser before changing
devices or clearing data. CSV remains available for spreadsheets only.

Restore JSON reads a local version 1 file, adds missing IDs, skips identical
records and selects the backup's current trip. The existing empty starter
trip also remains. Previously undone entries present in the file return.
Back up before restoring. Invalid files, duplicate IDs within one file
and differing records sharing an ID (including renamed trips) stop the
entire import. Keep both versions in case of conflict. For name conflicts,
rename the local trip to match the backup before retrying. There is no
replace-all operation. Use one tab at a time and check for storage errors.

### Upgrade and rollback

Close old tracker tabs before using the update. On first launch, the app
copies legacy sightings unchanged into raptor_archive, grouping by trip ID
and estimating start times from earliest sightings. An empty current trip
gets the migration time. Older empty trips had no stored record to recover.
Unreadable records block migration. The original raptor_sightings and
current_trip_id keys remain untouched, which requires extra storage space.

A rollback sees only the old snapshot. Changes in an old build do not
automatically merge into the archive. Export JSON before rollback and
avoid recording in both versions. All records stay in local browser storage.

## Route maps and deletion

In Trips & backups, choose Route map on any trip. The north-up diagram fits
the saved GPS fixes to the screen. Previous and Next highlight each fix in
time order, including repeated locations. Straight dashed lines bridge gaps
between valid points and cannot establish the route traveled. This local
plot uses no map tiles, network location requests or background tracking.

Delete trip removes that trip and its sightings from the active archive.
Clear all trips removes every trip and sighting from that archive. Check the
counts and download a JSON backup before confirming. Deleting the current
trip selects the most recently started remaining trip. Deleting another
trip keeps the selection. Only deleting the last trip or clearing all
creates a new empty current trip for one-tap recording. Cancel
leaves the archive unchanged. There is no Undo for deletion. Restoring a
backup can bring deleted entries back. Existing downloads and any legacy
pre-migration snapshot described above remain separate from this archive.

### Optional street map

Route map opens on the offline plot. Choose **Load street map** to request
the visible area from OpenStreetMap for this view. Requests reveal your IP
address, app origin and viewed area, which can indicate sensitive locations.
Trip records, GPS arrays and timestamps are never submitted to the provider.
Leave the plot offline for sensitive trips. Closing the map resets consent.

Pinch or use +/− to zoom, drag to pan, and tap Fit route to reset the view.
Tap a marker or step through fixes with Previous and Next. The orange marker
shows the selected fix. The dashed path connects observations across gaps.
Map imagery is best effort. If unavailable, the plot remains usable.

[Leaflet](https://leafletjs.com/) is bundled locally (see public/leaflet-license.txt).
[© OpenStreetMap contributors](https://www.openstreetmap.org/copyright).
Use the standard tiles for light interactive viewing only, respecting the
[tile policy](https://operations.osmfoundation.org/policies/tiles/). The
browser honors normal HTTP caching. No tile prefetch or offline tile packs.

## Install on Android

Open [Raptor Tracker](https://taikkuus.github.io/Raptor-tracker/) online
in your usual browser and profile. Back up JSON before switching browsers.
Installation is optional. Wait for the first online load before going offline.

- [Chrome](https://support.google.com/chrome/answer/9658361?hl=en&co=GENIE.Platform%3DAndroid)
  — open ⋮, choose Install and create shortcut (or Add to Home screen),
  then Install.
- [Firefox](https://support.mozilla.org/en-US/kb/use-web-apps-firefox-android)
  — open ⋮, choose Install, then Add automatically or place the icon.

Launch from the amber magnifying glass icon. Check the current trip and
count before recording. If an older version appears, refresh online, close
all tracker windows and tabs, then reopen. Keep site storage intact.

### Refresh a Firefox home screen icon

After an icon update, back up JSON in Trips & backups and verify the file
in Downloads. In the same Firefox profile, open the live site online,
refresh, then close all tracker windows and tabs and reopen the site.
If the launcher still shows the old icon, long-press the shortcut and
choose **Remove** or **Remove from Home** only. Re-add it from the Firefox
menu using Install or Add to Home screen. If only Uninstall is offered,
stop and leave the icon in place. Do not uninstall Firefox or clear site
data or app storage. Check the selected trip and count after reopening.
The launcher controls the badge and may keep a cached icon.

## Trip statistics

Open **Trips & backups → Stats** on any trip. Tap another trip in the
comparison list to inspect it without resuming it. Counts include sightings
without GPS. The hourly rate divides the count by hours between the earliest
and latest sightings, including gaps when a trip was resumed. This window
can be much shorter than the trip. The chart counts sightings in three
equal parts of that window. Boundary sightings enter the next part, with
the final sighting included in End. Ties are shown together.

Run calculation tests with `node --import tsx --test metrics.test.ts`.
For an isolated review, run `npm ci`, `npm run build`, then
`npm run preview -- --host 127.0.0.1` and open the printed
`/Raptor-tracker/` URL in a fresh browser profile with synthetic data.

## Optional hosted GoatCounter

The main-branch Pages workflow uses the public site code `raptor-tracker`
when the Actions variable is unset or empty. Merging starts the normal
deployment. No setup or token is required. Local and non-publishing
builds have no default, and preview origins never count.

To override or disable production counting:

1. Open **Settings → Secrets and variables → Actions → Variables** in
   this repository. Edit `GOATCOUNTER_CODE` or select **New repository
   variable** and use that name.
2. Set **`0` to disable** or enter a public hosted site code (2–50
   lowercase letters, digits or internal hyphens). A malformed nonempty
   value disables counting. Never enter a URL, secret or API token.
   Check spelling because the build cannot verify site ownership.
   Deleting the variable restores the default.
3. Save and choose **Actions → Deploy Raptor Tracker → Run workflow →
   main → Run workflow**. Changing variables alone does not publish.
   Alternatively, revert the analytics PR on main to remove the client.
   Close all tracker windows and reopen online to pick up the new build.

Only https://taikkuus.github.io/Raptor-tracker/ counts. Each online app load
counts once, including reloads. Opening Trips & backups counts `open-history`
and opening Stats counts `open-stats`. Use **Trip menu and settings →
Opt out of analytics on this browser** to stop future requests, including
after reload. Clearing site storage also clears this preference. Do Not
Track and Global Privacy Control suppress requests where supported.

The bundled client uses the [pixel](https://www.goatcounter.com/help/pixel)
over HTTPS with fixed paths, [event](https://www.goatcounter.com/help/events)
flags and [no_session](https://www.goatcounter.com/help/js) enabled. This
counts actions without measuring unique visitors. No external script runs.
No cookies, referrer, URL parameters from the app, trip data, GPS or
identifiers are included. Like other web requests, the provider sees the
IP and standard browser headers and can infer approximate location
([privacy details](https://www.goatcounter.com/help/privacy)). Offline or
blocked counts are lost. There is no queue, replay or retry. This small
client trades automatic upstream updates and bot filtering for explicit
control over the payload. Recheck the pixel protocol when updating it.

Run `python test_analytics.py` with the same prerequisites as the Pages
test. It builds temporary sites and intercepts all browser traffic.
