"""Run against a local Vite dev/preview server with Python Playwright and Chrome."""
import re
import sys
from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
MODS = re.findall(r"id: '([^']+)'", (ROOT / 'app/src/mods.js').read_text(encoding='utf8'))
BASE = sys.argv[1] if len(sys.argv) > 1 else 'http://localhost:5173'
EXPECTED = {'moon-mod': (4, 66), 'moon-wiped': (4, 66), 'topaz-0.9': (9, 99),
            'cavern-2.7': (190, 1716)}


def snapshot(page):
    page.wait_for_function("document.querySelector('iframe')?.contentWindow?.SRBridge")
    page.wait_for_timeout(500)
    return page.evaluate("""() => {
      const w = document.querySelector('iframe').contentWindow;
      const bridge = w.SRBridge, ad = bridge.attach(w);
      const stages = bridge.readStages(ad);
      if (bridge.isFrozen(ad)) throw Error('frozen');
      return [stages.stages.map(s => s.state), bridge.readState(ad).items.bag];
    }""")


def check(page, mod):
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.set_default_timeout(10000)
    page.goto(f'{BASE}/launcher.html?mod={mod}', wait_until='domcontentloaded')
    page.get_by_text('侧栏', exact=True).click()
    page.locator('.side-tabs button').nth(2).click()
    page.locator('.pip').first.wait_for()
    count = page.locator('.pip').count()
    page.locator('.pip').last.click()
    page.locator('.commit-dock .primary').click()
    page.locator('.commit-dock .msg.ok').wait_for()
    if mod in ('moon-mod', 'moon-wiped', 'topaz-0.9', 'topaz-discontinued', 'stick-fell'):
        page.get_by_text('全部关卡', exact=True).click()
        confirm = page.locator('.commit-dock .primary')
        if confirm.is_enabled():
            confirm.click()
        assert all(x & 2 for x in snapshot(page)[0]), 'uncleared branch'
    page.locator('.side-tabs button').nth(1).click()
    page.locator('.cell').first.wait_for()
    items = int(page.locator('.total').inner_text())
    if mod in EXPECTED:
        assert (count, items) == EXPECTED[mod], (count, items)
    if items <= 120:
        assert page.locator('.cell').count() == items
    if mod == 'cavern-2.7':
        for query in ['Beacon', 'Chainsword']:
            page.locator('.search').fill(query)
            assert page.locator('.cell[title*="Lv7"]').count() >= 4
    last = page.evaluate("""() => {
      const w = document.querySelector('iframe').contentWindow;
      return w.SRItems.attach(w).items.at(-1).id;
    }""")
    page.locator('.search').fill(str(last))
    page.locator(f'.cell[title$="id {last}"]').click()
    page.locator('.confirm-bar .primary').click()
    before = snapshot(page)
    assert before[1][0]['id'] == last and sum(bool(x & 2) for x in before[0]) > 1
    page.reload(wait_until='domcontentloaded')
    assert snapshot(page) == before, 'stage or inventory mismatch after reload'
    assert not errors, errors[:2]
    print(mod, count, items, 'OK', flush=True)


if __name__ == '__main__':
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(channel='chrome')
        for mod_id in MODS:
            tab = browser.new_page()
            try:
                check(tab, mod_id)
            finally:
                tab.close()
