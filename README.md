# Raptor Tracker

Use Node 24 and run `npm ci`, `npm run lint`, then `npm run build`.
Run `npm run preview` and open http://localhost:4173/Raptor-tracker/.
For development, `npm run dev` serves / without offline caching.
The app uses one screen and has no nested routes.

## Deploy after approval

1. Merge the reviewed changes into main.
2. In repository Settings → Pages → Build and deployment, select GitHub Actions as the source.
3. In Actions → Deploy Raptor Tracker → Run workflow, select main and click Run workflow. Approve the github-pages environment if prompted.
4. After success, open https://taikkuus.github.io/Raptor-tracker/ online.
   Repeat step 3 for each release. Only dist is deployed.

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
