"""Run after npm run build with Python Playwright and Chromium installed."""
import shutil
import tempfile
import threading
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from playwright.sync_api import sync_playwright

with tempfile.TemporaryDirectory() as root, sync_playwright() as playwright:
    Path(root, "Raptor-tracker").symlink_to(Path("dist").resolve())
    handler = partial(SimpleHTTPRequestHandler, directory=root)
    server = ThreadingHTTPServer(("127.0.0.1", 0), handler)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    url = f"http://127.0.0.1:{server.server_port}/Raptor-tracker/"
    browser = playwright.chromium.launch(executable_path=shutil.which("chromium"))
    context = browser.new_context(
        viewport={"width": 360, "height": 740}, is_mobile=True, has_touch=True,
        permissions=["geolocation"], geolocation={"latitude": 0, "longitude": 0},
    )
    page = context.new_page()
    page.set_default_timeout(10000)
    page.goto(url)
    add = page.get_by_role("button", name="Add Raptor")
    add.wait_for()
    page.wait_for_function("navigator.serviceWorker.controller !== null")
    assert page.evaluate("navigator.serviceWorker.ready.then(r => r.scope)") == url
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    context.set_offline(True)
    page.reload()
    add.tap()
    page.get_by_text("Location secured").wait_for()
    page.reload()
    page.get_by_text("Location secured").wait_for()
    assert page.locator("img").evaluate("img => img.naturalWidth > 0")
    assert page.evaluate("JSON.parse(localStorage.raptor_sightings).length") == 1
    assert page.locator("h2").inner_text() == "1"
    page.locator("header button").tap()
    with page.expect_download() as download:
        page.get_by_text("Export All Data").tap()
    assert download.value.failure() is None
    page.locator("header button").tap()
    page.get_by_text("Start New Trip").tap()
    page.get_by_role("heading", name="0").wait_for()
    page.reload()
    page.get_by_role("heading", name="0").wait_for()
    assert page.evaluate("JSON.parse(localStorage.raptor_sightings).length") == 1
    browser.close()
    server.shutdown()
