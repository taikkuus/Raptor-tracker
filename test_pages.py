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
    requests = []
    fail_tiles = False

    def tile(route):
        requests.append(route.request)
        if fail_tiles:
            route.abort()
        else:
            route.fulfill(content_type="image/svg+xml", body='<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256"/>')

    context.route("https://tile.openstreetmap.org/**", tile)
    page = context.new_page()
    page.set_default_timeout(10000)
    page.goto(url)
    add = page.get_by_role("button", name="Add Raptor")
    add.wait_for()
    page.wait_for_function("navigator.serviceWorker.controller !== null")
    assert page.evaluate("navigator.serviceWorker.ready.then(r => r.scope)") == url
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    def check_install(tab):
        session = tab.context.new_cdp_session(tab)
        errors = session.send("Page.getInstallabilityErrors")["installabilityErrors"]
        assert all(e["errorId"] == "in-incognito" for e in errors), errors
        result = session.send("Page.getAppManifest")
        assert result["url"] == url + "app.webmanifest" and not result["errors"]
        manifest = json.loads(result["data"])
        assert manifest["display"] == "standalone"
        assert manifest["id"] == "/Raptor-tracker/"
        assert manifest["start_url"] == manifest["scope"] == "./"
        assert {(icon["purpose"], icon["sizes"]) for icon in manifest["icons"]} == {
            (purpose, size) for purpose in ("any", "maskable") for size in ("192x192", "512x512")
        }
        for icon in manifest["icons"]:
            size = tab.evaluate("""async src => {
                const image = new Image()
                image.src = src
                await image.decode()
                return image.naturalWidth + 'x' + image.naturalHeight
            }""", url + icon["src"])
            assert size == icon["sizes"]

    check_install(page)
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
    previous = page.locator("section").filter(has_text="1 sighting")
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

    # Still offline at 320 x 480. Use synthetic points, including a repeat.
    def archive():
        return page.evaluate("JSON.parse(localStorage.raptor_archive)")

    def tap(label):
        page.get_by_role("button", name=label, exact=True).tap()

    previous.get_by_text("Route map").tap()
    page.get_by_text("1 mapped · 0 without usable GPS").wait_for()
    tap("Close")
    page.locator("section").filter(has_text="0 sightings").get_by_text("Route map").tap()
    page.get_by_text("No GPS points", exact=False).wait_for()
    tap("Close")
    sample = dict(id="sample", name="Sample", started=1000)
    rows = [dict(id=f"fix{i}", tripId="sample", timestamp=3600000*i,
                 locationStatus="success", lat=0, lng=x)
            for i, x in enumerate([179, 179, -179])]
    rows.append(dict(id="missing", tripId="sample", timestamp=900000,
                     locationStatus="error"))
    restore(encode(trips=[sample], sightings=rows[::-1], currentTripId="sample"),
            "Trips added 1 · Sightings added 4")
    card = page.locator("section").filter(has_text="Sample")
    before = archive()
    card.get_by_text("Stats").tap()
    stats = page.get_by_role("dialog", name="Trip statistics")
    stats.get_by_text("Busiest third · Beginning").wait_for()
    for label in ("Beginning", "Middle", "End"):
        assert stats.get_by_text(label, exact=True).evaluate("el => el.scrollWidth <= el.clientWidth")
    stats.locator("p").get_by_text("4 sightings · 2.0 per hour").wait_for()
    assert stats.evaluate("""el => el.scrollWidth <= el.clientWidth &&
        el.getBoundingClientRect().bottom <= visualViewport.height""")
    stats.get_by_role("button", name="Morning watch").tap()
    stats.locator("p").get_by_text("1 sighting · Rate unavailable").wait_for()
    stats.get_by_role("button", name="0 sightings").tap()
    stats.get_by_text("No sightings yet.", exact=False).wait_for()
    tap("Close")
    assert archive() == before and not requests
    card.get_by_text("Route map").tap()
    page.get_by_text("3 mapped · 1 without usable GPS").wait_for()
    coords = page.locator("dialog polyline").get_attribute("points").split()
    assert coords[0] == coords[1] and coords[0] != coords[2]
    assert page.locator("dialog").evaluate("el => el.scrollWidth <= el.clientWidth")
    tap("Next")
    tap("Next")
    page.get_by_text("3 / 3").wait_for()
    tap("Previous")
    tap("Close")
    context.set_offline(False)
    card.get_by_text("Route map").tap()
    page.locator("dialog polyline").wait_for(state="attached")
    assert not requests
    tap("Load street map")
    page.locator(".leaflet-tile-loaded").first.wait_for()
    assert requests and requests[0].headers["referer"] == url.split("/Raptor")[0] + "/"
    assert page.get_by_text("OpenStreetMap contributors").is_visible()
    assert page.locator("dialog").evaluate("el => el.scrollWidth <= el.clientWidth")
    page.locator(".leaflet-control-zoom-in").tap()
    page.wait_for_timeout(400)
    tap("Fit route")
    tap("Next")
    page.get_by_text("2 / 3").wait_for()
    tap("Offline plot")
    page.locator("dialog polyline").wait_for(state="attached")
    tap("Close")
    previous.get_by_text("Route map").tap()
    fail_tiles = True
    tap("Load street map")
    page.get_by_text("Street map unavailable", exact=False).wait_for()
    context.set_offline(True)
    tap("Load street map")
    page.locator("dialog polyline").wait_for(state="attached")
    tap("Close")
    full = archive()
    previous.get_by_text("Delete trip").tap()
    page.get_by_text("Trips to delete 1 · Sightings to delete 1").wait_for()
    tap("Cancel")
    assert archive() == full
    tap("Clear all trips")
    page.get_by_text("Trips to delete 3 · Sightings to delete 5").wait_for()
    with page.expect_download() as saved:
        tap("Back up all trips first")
    snapshot = saved.value.path().read_bytes()
    assert json.loads(snapshot) == full
    tap("Cancel")
    assert archive() == full
    previous.get_by_text("Delete trip").tap()
    tap("Permanently delete trip")
    page.get_by_role("status").filter(has_text="Deleted “Morning watch”. “Sample” is still current.").wait_for()
    page.reload()
    page.get_by_role("heading", name="4").wait_for()
    assert archive()["currentTripId"] == "sample"
    assert archive()["sightings"] == [s for s in full["sightings"] if s["tripId"] == "sample"]
    history()
    remaining = [t for t in archive()["trips"] if t["id"] != "sample"]
    card.get_by_text("Delete trip").tap()
    page.get_by_text("will become current", exact=False).wait_for()
    tap("Cancel")
    assert archive()["currentTripId"] == "sample"
    card.get_by_text("Delete trip").tap()
    tap("Permanently delete trip")
    page.reload()
    page.get_by_role("heading", name="0").wait_for()
    assert archive()["trips"] == remaining and not archive()["sightings"]
    assert archive()["currentTripId"] == remaining[0]["id"]
    assert remaining[0]["name"] in page.locator("header").inner_text()
    history()
    tap("Delete trip")
    tap("Permanently delete trip")
    page.get_by_role("status").filter(has_text="Created and selected").wait_for()
    assert len(archive()["trips"]) == 1 and archive()["currentTripId"] != remaining[0]["id"]
    restore(snapshot, "Trips added 3 · Sightings added 5")
    newest = max(archive()["trips"], key=lambda t: t["started"])
    card.get_by_text("Delete trip").tap()
    tap("Permanently delete trip")
    page.get_by_role("status").filter(has_text=f'Deleted “Sample”. “{newest["name"]}” is now current.').wait_for()
    assert archive()["currentTripId"] == newest["id"]
    assert len(archive()["trips"]) == 3
    restore(snapshot, "Trips added 1 · Sightings added 4")
    tap("Clear all trips")
    tap("Permanently clear all trips")
    page.get_by_role("status").filter(has_text="Cleared all trips and sightings. Created and selected").wait_for()
    page.reload()
    page.get_by_role("heading", name="0").wait_for()
    cleared = archive()
    assert not cleared["sightings"] and len(cleared["trips"]) == 1
    assert cleared["currentTripId"] == cleared["trips"][0]["id"]
    add.tap()
    page.get_by_text("Location secured").wait_for()
    history()
    restore(snapshot, "Trips added 3 · Sightings added 5")
    assert len(archive()["sightings"]) == 6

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
    check_install(desktop)
    desktop.locator("header button").click()
    desktop.get_by_text("Trips & backups").click()
    desktop.get_by_text("Route map").click()
    desktop.get_by_text("Close", exact=True).click()
    desktop.get_by_text("Clear all trips").click()
    desktop.get_by_text("Cancel").click()
    page = browser.new_page(viewport={"width": 320, "height": 420}, is_mobile=True, has_touch=True)
    page.context.route("https://tile.openstreetmap.org/**", tile)
    requests.clear()
    page.goto(url)
    history()
    restore(Path("docs/demo.json").read_bytes(), "Trips added 3 · Sightings added 10")
    original = archive()
    assert original["currentTripId"] == "demo0"
    def check_order(labels):
        assert len(labels) == 4
        for label, title, count in zip(labels, ["Trip ·", "No fix", "East ridge", "West ridge"],
                                      ["0 sightings", "1 sighting", "3 sightings", "6 sightings"]):
            assert title in label and count in label, label
        assert labels[0].count("Trip ·") == 1
    check_order(page.locator("section").all_inner_texts())
    page.locator("section").filter(has_text="West ridge").get_by_text("Stats").tap()
    check_order(page.locator("dialog button[aria-pressed]").all_inner_texts())
    assert "West ridge" in page.locator("dialog button[aria-pressed=true]").inner_text()
    page.locator("dialog").get_by_text("Close").tap()
    page.context.set_offline(True)
    page.get_by_text("Sightings map", exact=True).tap()
    dialog = page.locator("dialog")
    markers = dialog.locator(".cluster-count")
    markers.first.wait_for()
    assert sorted(markers.all_text_contents()) == ["2", "6"]
    assert dialog.evaluate("d => d.scrollWidth <= d.clientWidth")
    dialog.get_by_text("8 of 10 mapped").wait_for()
    dialog.get_by_text("Choose trips").tap()
    check_order(dialog.locator("label").all_inner_texts())
    assert dialog.locator("label strong").nth(2).inner_text().startswith("East ridge ·")
    assert dialog.get_by_label("East ridge").locator("..").inner_text().splitlines()[-1] == "3 sightings"
    assert dialog.locator("input:checked").count() == 4
    assert dialog.evaluate("d => d.scrollWidth <= d.clientWidth")
    dialog.get_by_text("None", exact=True).tap()
    dialog.get_by_text("Choose at least one trip.").wait_for()
    dialog.get_by_label("No fix").check()
    dialog.get_by_text("0 of 1 mapped").wait_for()
    assert markers.count() == 0
    dialog.get_by_label("No fix").uncheck()
    dialog.get_by_label("West ridge").check()
    dialog.get_by_text("5 of 6 mapped").wait_for()
    markers.first.wait_for()
    assert sorted(markers.all_text_contents()) == ["1", "4"]
    check_order(dialog.locator("label").all_inner_texts())
    assert dialog.locator("input:checked").count() == 1
    assert archive() == original
    dialog.get_by_text("All trips").tap()
    dialog.get_by_text("Choose trips").tap()
    dialog.get_by_text("Fit all").tap()
    assert sorted(markers.all_text_contents()) == ["2", "6"]
    assert not requests
    page.context.set_offline(False)
    fail_tiles = False
    dialog.get_by_text("Load street map").tap()
    dialog.locator(".leaflet-tile-loaded").first.wait_for()
    assert requests
    dialog.get_by_text("Hide street map").tap()
    dialog.get_by_text("Close", exact=True).tap()

    # Local midnight during an active session, without a focus event.
    daily = browser.new_page(viewport={"width": 320, "height": 480}, has_touch=True,
                             is_mobile=True, timezone_id="America/Los_Angeles")
    daily.set_default_timeout(4000)
    daily.clock.set_fixed_time("2026-03-08T07:59:59Z")
    daily.goto(url)
    record = daily.get_by_role("button", name="Add Raptor")
    menu = daily.locator("header button")
    def mode(value):
        menu.tap()
        daily.get_by_label("Daily trip settings").select_option(value)

    def archive():
        return daily.evaluate("JSON.parse(localStorage.raptor_archive)")

    record.tap()
    original = archive()
    mode("ask")
    daily.clock.set_fixed_time("2026-03-08T08:00:00Z")
    record.tap()
    daily.get_by_text("Cancel sighting").tap()
    assert len(archive()["sightings"]) == 1
    record.tap()
    daily.get_by_text("Start a new trip", exact=True).tap()
    assert len(archive()["trips"]) == 2
    assert daily.evaluate("document.documentElement.scrollWidth <= innerWidth")
    record.evaluate("button => {button.click(); button.click()}")
    rows = archive()["sightings"]
    assert len(rows) == 4 and all(s["tripId"] == archive()["currentTripId"] for s in rows[:3])
    daily.get_by_text("Undo Last Entry").tap()
    daily.get_by_text("Tap again to confirm").tap()
    assert [s["id"] for s in archive()["sightings"]] == [s["id"] for s in rows[1:]]
    menu.tap()
    daily.get_by_text("Trips & backups").tap()
    daily.get_by_text("Resume").tap()
    daily.reload()
    record.wait_for()
    assert not daily.locator("dialog").is_visible()
    assert archive()["currentTripId"] == original["currentTripId"]
    daily.clock.set_fixed_time("2026-03-09T07:00:00Z")
    daily.evaluate("window.dispatchEvent(new Event('focus'))")
    daily.get_by_text("Continue current trip").tap()
    daily.reload()
    record.wait_for()
    mode("auto")
    assert len(archive()["trips"]) == 2
    daily.clock.set_fixed_time("2026-03-10T07:00:00Z")
    record.tap()
    assert len(archive()["trips"]) == 3
    assert archive()["sightings"][0]["tripId"] == archive()["currentTripId"]
    daily.clock.set_fixed_time("2026-03-11T07:00:00Z")
    daily.evaluate("document.dispatchEvent(new Event('visibilitychange'))")
    daily.reload()
    record.wait_for()
    assert len(archive()["trips"]) == 4
    daily.clock.set_fixed_time("2026-03-12T07:00:00Z")
    daily.reload()
    record.wait_for()
    assert len(archive()["trips"]) == 4
    menu.tap()
    daily.get_by_text("Trips & backups").tap()
    original["sightings"] = []
    daily.locator("input[type=file]").set_input_files({
        "name": "restore.json", "mimeType": "application/json", "buffer": json.dumps(original).encode()
    })
    daily.get_by_text("Existing matches skipped", exact=False).wait_for()
    daily.get_by_text("Done").tap()
    daily.reload()
    record.wait_for()
    assert archive()["currentTripId"] == original["currentTripId"] and len(archive()["trips"]) == 4

    browser.close()
    server.shutdown()
