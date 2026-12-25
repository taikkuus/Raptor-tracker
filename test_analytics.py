"""Build disposable sites and intercept every browser request, including navigation."""
import os
import shutil
import subprocess
import tempfile
from pathlib import Path
from urllib.parse import urlsplit

from playwright.sync_api import sync_playwright

PROD = "https://taikkuus.github.io/Raptor-tracker/"


def exercise(browser, root, url, enabled=False, signal=None):
    print("Checking", url, enabled, signal, flush=True)
    context = browser.new_context(service_workers="block", viewport={"width": 360, "height": 640})
    # Supply the app’s secure-context dependency on the simulated HTTP origin.
    if url.startswith("http://taikkuus"):
        context.add_init_script("crypto.randomUUID ??= () => 'synthetic-trip'")
    if signal:
        context.add_init_script(f"Object.defineProperty(navigator, '{signal}', "
                                + ("{value:'1'})" if signal == "doNotTrack" else "{value:true})"))
    hits = []

    def intercept(route):
        req = route.request
        parsed = urlsplit(req.url)
        if parsed.netloc != urlsplit(url).netloc:
            headers = req.all_headers()
            hits.append((req.url, req.method, req.post_data, headers.get("referer"), headers.get("cookie")))
            route.abort("blockedbyclient")
        elif req.is_navigation_request():
            route.fulfill(path=root / "index.html")
        else:
            route.fulfill(path=root / parsed.path.removeprefix("/Raptor-tracker/"))

    context.route("**/*", intercept)
    page = context.new_page()
    page.set_default_timeout(10000)
    page.goto(url + "?secret=synthetic#private", referer="https://example.invalid/private")
    menu = page.get_by_label("Trip menu and settings")
    history = page.get_by_text("Trips & backups")
    menu.click()
    history.click()
    page.get_by_text("Stats", exact=True).first.click()
    page.wait_for_load_state("networkidle")
    expected = [(u, "GET", None, None, None) for u in [VISIT, HISTORY, STATS]] if enabled else []
    assert hits == expected, (url, hits)
    if enabled:
        page.reload()
        page.get_by_role("button", name="Add Raptor").click()
        page.get_by_role("button", name="Undo Last Entry").click()
        menu.click()
        page.get_by_label("Opt out of analytics").check()
        history.click()
        page.reload()
        menu.click()
        opt = page.get_by_label("Opt out of analytics")
        assert opt.is_checked()
        opt.uncheck()
        page.evaluate("Object.defineProperty(navigator, 'onLine', {value:false, configurable:true})")
        history.click()
        page.evaluate("delete navigator.onLine")
        page.get_by_text("Stats", exact=True).first.click()
        page.wait_for_load_state("networkidle")
        assert hits == expected + [expected[0], expected[2]], hits
    context.close()


with sync_playwright() as pw, tempfile.TemporaryDirectory() as directory:
    browser = pw.chromium.launch(executable_path=shutil.which("chromium"))
    for code in ["", "0", "bad.example/path", "raptor-tracker", "synthetic-test"]:
        root = Path(directory) / "site"
        subprocess.run(["npm", "run", "build", "--", "--outDir", str(root), "--emptyOutDir"],
                       env={**os.environ, "GOATCOUNTER_CODE": code}, check=True)
        PIXEL = f"https://{code}.goatcounter.com/count?"
        VISIT = PIXEL + "p=/Raptor-tracker/&ns=true"
        HISTORY = PIXEL + "p=open-history&e=true&ns=true"
        STATS = PIXEL + "p=open-stats&e=true&ns=true"
        exercise(browser, root, PROD, code in ("raptor-tracker", "synthetic-test"))
    for url in ["http://localhost:3000/Raptor-tracker/", "https://preview.invalid/Raptor-tracker/",
                PROD + "branch/", PROD.replace("https:", "http:")]:
        exercise(browser, root, url)
    for signal in ["globalPrivacyControl", "doNotTrack"]:
        exercise(browser, root, PROD, signal=signal)
    browser.close()
