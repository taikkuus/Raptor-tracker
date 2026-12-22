"""Run after npm run build with Python Playwright and Chromium installed."""
import json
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
    undo = page.get_by_role("button", name="Undo Last Entry")
    # Simulate browser chrome changing height and a device with a bottom inset.
    page.add_style_tag(content=".tracker { padding-bottom: 24px; }")
    for width, height in [(360, 600), (360, 740), (320, 480), (390, 844), (360, 560)]:
        page.set_viewport_size({"width": width, "height": height})
        for button in (add, undo):
            box = button.bounding_box()
            assert box["y"] >= 0 and box["y"] + box["height"] <= height - 24, (width, height, box)
            assert box["height"] >= 48
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    context.set_offline(True)
    page.reload()
    add.tap()
    page.get_by_text("Location secured").wait_for()
    page.reload()
    page.get_by_text("Location secured").wait_for()
    assert page.locator("img").evaluate("img => img.naturalWidth > 0")
    assert page.evaluate("JSON.parse(localStorage.raptor_archive).sightings.length") == 1
    assert page.locator("h2").inner_text() == "1"
    undo.tap()
    page.get_by_text("Tap again to confirm").tap()
    page.get_by_role("heading", name="0").wait_for()
    page.reload()
    page.get_by_role("heading", name="0").wait_for()
    add.tap()
    page.get_by_text("Location secured").wait_for()
    page.locator("header button").tap()
    with page.expect_download() as download:
        page.get_by_text("Export All Data").tap()
    assert download.value.failure() is None
    page.locator("header button").tap()
    page.get_by_text("Start New Trip").tap()
    page.get_by_role("heading", name="0").wait_for()
    page.reload()
    page.get_by_role("heading", name="0").wait_for()
    assert page.evaluate("JSON.parse(localStorage.raptor_archive).sightings.length") == 1
    def history():
        page.locator("header button").tap()
        page.get_by_text("Trips & backups").tap()
        page.get_by_text("Trip history").wait_for()

    page.set_viewport_size({"width": 320, "height": 480})
    history()
    previous = page.locator("section").filter(has_text="Sightings 1")
    page.once("dialog", lambda dialog: dialog.accept("Morning watch"))
    previous.get_by_text("Rename").tap()
    previous.get_by_text("Resume").tap()
    page.reload()
    page.get_by_role("heading", name="1").wait_for()
    history()
    page.get_by_text("Morning watch").wait_for()
    with page.expect_download() as backup:
        page.get_by_text("Back up JSON").tap()
    raw = backup.value.path().read_bytes()
    data = json.loads(raw)
    assert len(data["trips"]) == 2
    assert len(data["sightings"]) == 1

    def restore(content, expected):
        with page.expect_file_chooser() as picker:
            page.get_by_text("Restore JSON").tap()
        picker.value.set_files({"name": "test.json", "mimeType": "application/json", "buffer": content})
        page.get_by_role("status").filter(has_text=expected).wait_for()

    def encode(**changes):
        return json.dumps({**data, **changes}).encode()

    restore(raw, "Trips added 0 · Sightings added 0")
    restore(b"{", "Invalid JSON")
    restore(encode(version=2), "Unsupported")
    restore(encode(sightings=data["sightings"] * 2), "Duplicate")
    restore(encode(sightings=[dict(data["sightings"][0], lat=100)]), "Invalid")
    restore(encode(trips=[dict(t, name="Changed") for t in data["trips"]]), "Conflicting trip")
    restore(encode(sightings=[dict(data["sightings"][0], timestamp=1)]), "Conflicting sighting")
    assert page.evaluate("JSON.parse(localStorage.raptor_archive)") == data

    # Fresh isolated browser storage, including a new empty trip.
    page = browser.new_page(viewport={"width": 320, "height": 480}, is_mobile=True, has_touch=True)
    page.goto(url)
    history()
    restore(raw, "Trips added 2 · Sightings added 1")
    page.reload()
    page.get_by_role("heading", name="1").wait_for()
    restored = page.evaluate("JSON.parse(localStorage.raptor_archive)")
    assert restored["currentTripId"] == data["currentTripId"]
    assert restored["sightings"] == data["sightings"]
    assert len(restored["trips"]) == 3
    desktop = browser.new_page(viewport={"width": 1280, "height": 800})
    desktop.goto(url)
    assert desktop.get_by_role("button", name="Add Raptor").bounding_box()["width"] == 256
    assert desktop.evaluate("document.documentElement.scrollHeight === innerHeight")
    browser.close()
    server.shutdown()
