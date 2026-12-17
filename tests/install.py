"""Load the downloadable ZIP in Chrome for Testing, using an offline lesson."""
import json
from pathlib import Path
from tempfile import TemporaryDirectory
from zipfile import ZipFile

from playwright.sync_api import expect, sync_playwright

from outputs import BODY, SETUP, SOURCE, STYLES, TEX, check_rich, check_table, select


def unpack_release(path):
    manifest = json.loads((SOURCE / "manifest.json").read_bytes())
    version = manifest["version"]
    archive = SOURCE.parent / f"Margin-{version}.zip"
    with ZipFile(archive) as release:
        files = {f.relative_to(SOURCE).as_posix() for f in SOURCE.rglob("*") if f.is_file()}
        assert sorted(release.namelist()) == sorted(files), "ZIP file list differs from extension/"
        for name in files:
            assert release.read(name) == (SOURCE / name).read_bytes(), f"Stale {name} in ZIP"
        release.extractall(path)
    # Chromium rejects Unicode noncharacters even if Python can decode the bytes.
    for block in manifest["content_scripts"]:
        for name in block.get("js", []) + block.get("css", []):
            for char in (path / name).read_text(encoding="utf-8"):
                code = ord(char)
                if 0xFDD0 <= code <= 0xFDEF or (code & 0xFFFF) >= 0xFFFE:
                    raise ValueError(f"{name} contains U+{code:04X}, rejected by Chrome")
    return version


def exercise(context, version):
    worker = context.service_workers[0] if context.service_workers else context.wait_for_event(
        "serviceworker", timeout=8000
    )
    assert worker.url.endswith("/toolbar.js")
    assert worker.evaluate("chrome.runtime.getManifest().version") == version
    page = context.pages[0]
    page.set_default_timeout(6000)
    page.route("https://chatgpt.com/**", lambda route: route.fulfill(
        path=Path(__file__).with_name("lesson.html"), content_type="text/html"
    ))
    page.goto("https://chatgpt.com/c/moon")
    ui = page.locator("margin-study")
    expect(ui).to_have_count(1)
    page.add_style_tag(content=STYLES)
    page.evaluate(SETUP, dict(marked=True, initial=BODY + TEX, response=BODY))
    page.keyboard.press("Alt+Shift+m")
    answer = ui.locator(".answer").last
    expect(answer.locator("math msqrt")).to_have_count(2)
    check_rich(answer)
    assert page.evaluate("sent.length") == 0
    ui.locator("#close").click()
    table = page.locator("#column table").first
    select(page, table)
    check_table(ui.locator("#quote"))
    start = table.bounding_box()["y"]
    ui.locator("#question").fill("Why isn't the average 35%?")
    ui.locator("#send").click()
    expect(ui.locator("#read")).to_be_visible(timeout=7500)
    check_rich(answer)
    assert abs(table.bounding_box()["y"] - start) < 2
    assert page.evaluate("sent.length") == 1
    assert len(context.pages) == 1
    print(f"PASS Margin {version} ZIP, worker, automatic reply, math, selection, send and scroll")


if __name__ == "__main__":
    with TemporaryDirectory() as tmp, sync_playwright() as pw:
        ext = Path(tmp) / "Margin"
        version = unpack_release(ext)
        ctx = pw.chromium.launch_persistent_context(
            Path(tmp) / "profile", channel="chromium", headless=True,
            args=[f"--disable-extensions-except={ext}", f"--load-extension={ext}"],
            viewport={"width": 1440, "height": 920},
        )
        try:
            exercise(ctx, version)
        finally:
            ctx.close()
