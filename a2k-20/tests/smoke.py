"""Run with Python Playwright and Chromium installed; uses a local HTTP server."""
from pathlib import Path
from threading import Thread
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from functools import partial
from playwright.sync_api import sync_playwright
import os

root = Path(__file__).resolve().parents[1]
server = ThreadingHTTPServer(('127.0.0.1', 0), partial(SimpleHTTPRequestHandler, directory=str(root)))
Thread(target=server.serve_forever, daemon=True).start()
base = f'http://127.0.0.1:{server.server_port}/'
try:
    with sync_playwright() as p:
        launch = {'headless': True}
        if os.environ.get('CHROMIUM_PATH'):
            launch['executable_path'] = os.environ['CHROMIUM_PATH']
        browser = p.chromium.launch(**launch)
        page = browser.new_page(viewport={'width': 1280, 'height': 850})
        errors = []
        page.on('pageerror', lambda error: errors.append(str(error)))
        page.goto(base)
        for selector in ['.brand-mark img', '.stage img']:
            logo = page.locator(selector)
            assert logo.get_attribute('src') == 'assets/logo.jpg'
            logo.evaluate('(img) => img.decode()')
            assert logo.evaluate('(img) => img.naturalWidth > 0')
        assert page.get_by_role('button', name='Cards').get_attribute('aria-pressed') == 'true'
        assert page.locator('#listings').evaluate("(el) => getComputedStyle(el).gap") == '7px'
        page.get_by_role('button', name='List').click()
        assert page.locator('#listings').evaluate("(el) => el.classList.contains('list')")
        assert page.locator('.listing:visible').count() == 3
        page.reload()
        assert page.get_by_role('button', name='List').get_attribute('aria-pressed') == 'true'
        page.get_by_role('button', name='Cards').click()
        assert page.locator('.listing:visible').count() == 3
        assert page.locator('.site-footer .container > *').evaluate_all('(elements) => elements.slice(0, 3).map(el => el.tagName)') == ['STRONG', 'P', 'NAV']
        assert page.locator('.state-directory h2').count() == 0
        assert page.get_by_role('navigation', name='Karaoke listings by state').count() == 1
        assert page.locator('#state-links a').all_text_contents() == ['Indiana', 'Iowa', 'Nebraska']
        assert page.locator('#state option').count() == 51
        assert page.locator('.listing:visible').count() == 3
        for name, expected in [('Tonight', 'IA'), ('Tomorrow', 'NE'), ('This weekend', 'IN')]:
            button = page.get_by_role('button', name=name, exact=True)
            button.click()
            assert button.get_attribute('aria-pressed') == 'true'
            assert page.locator('.listing:visible').count() == 1
            assert page.locator('.listing:visible').get_attribute('data-state') == expected
            page.get_by_role('button', name='List', exact=False).click()
            assert page.locator('.listing:visible').count() == 1
            page.get_by_role('button', name='Cards', exact=False).click()
        page.get_by_role('button', name='Any night', exact=True).click()
        assert page.locator('.listing:visible').count() == 3
        page.get_by_role('button', name='Tomorrow', exact=True).click()
        page.get_by_role('button', name='Clear').click()
        assert page.get_by_role('button', name='Any night', exact=True).get_attribute('aria-pressed') == 'true'
        assert page.locator('.listing:visible').count() == 3
        page.locator('#state-links a', has_text='Iowa').click()
        assert page.locator('#region-title').inner_text() == 'Karaoke in Iowa'
        assert page.locator('#state-links a').count() == 3
        assert page.locator('.listing:visible').count() == 1
        assert page.locator('.listing:visible').get_attribute('data-state') == 'IA'
        assert page.locator('[data-home-only]:visible').count() == 0
        page.locator('#search').fill('not-a-match')
        assert page.locator('#empty-state').is_visible()
        page.get_by_role('button', name='Clear').click()
        assert page.locator('.listing:visible').count() == 1
        page.locator('#state').select_option('NE')
        assert 'state=NE' in page.url
        assert page.locator('.listing:visible').get_attribute('data-state') == 'NE'
        page.go_back()
        assert page.locator('#region-title').inner_text() == 'Karaoke in Iowa'
        page.goto(base + '?state=mn#find')
        assert page.locator('#region-title').inner_text() == 'Karaoke in Minnesota'
        assert page.locator('.listing:visible').count() == 0
        assert 'No sample listings for Minnesota' in page.locator('#empty-state').inner_text()
        page.goto(base + '?state=XX#find')
        assert page.locator('.listing:visible').count() == 3
        page.goto(base)
        for width in [320, 390, 768, 1280]:
            page.set_viewport_size({'width': width, 'height': 850})
            for view in ['Cards', 'List']:
                page.get_by_role('button', name=view).click()
                assert page.evaluate('document.documentElement.scrollWidth <= innerWidth'), f'Horizontal overflow at {width}: {view}'
        for route, heading in [('find', 'Find Karaoke'), ('venue', 'Example Stage & Grill'), ('host', 'Jamie'), ('member', 'Welcome back, Mr Steve'), ('management', 'Management Portal')]:
            page.goto(base + '?page=' + route)
            assert page.get_by_role('heading', level=1, name=heading, exact=True).is_visible()
            assert page.locator('[data-page-link="' + route + '"]').get_attribute('aria-current') == 'page'
            assert page.locator('[data-home-only]:visible').count() == 0
            if route == 'venue':
                page.get_by_role('button', name='Reviews', exact=True).click()
                assert page.locator('#venue-reviews').is_visible()
                assert not page.locator('#venue-about').is_visible()
            if route == 'management':
                page.get_by_role('button', name='Open approvals', exact=True).click()
                assert page.locator('#management-approvals').is_visible()
            for width in [320, 390, 768, 1280]:
                page.set_viewport_size({'width': width, 'height': 850})
                assert page.evaluate('document.documentElement.scrollWidth <= innerWidth'), f'Horizontal overflow: {route} at {width}'
        assert not errors, errors
        browser.close()
        print('PASS: covered-state footer and 50-state selector; regional navigation, direct URLs, filters, empty states, browser history, responsive widths and no JS errors.')
finally:
    server.shutdown()
