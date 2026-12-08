"""Regenerate the static preview pages from index.html and the page fragments."""
from pathlib import Path
import re

root = Path(__file__).resolve().parents[1]
home = (root / "index.html").read_text(encoding="utf-8")
discovery = (root / "js/discovery.js").read_text(encoding="utf-8")
titles = {"find": "Find Karaoke", "venue": "Venue profile", "host": "KJ profile",
          "member": "Member dashboard", "management": "Management portal"}

start = home.index('    <section data-home-only')
end = home.index('  </main>', start)
find_start = home.index('    <section class="paper section" id="find"')
find_end = home.index('    <section data-home-only class="community', find_start)
codes = set(re.findall(r'class="listing" data-state="([A-Z]{2})"', home))
states = [(code, name) for code, name in re.findall(r"\['([A-Z]{2})', '([^']+)'\]", discovery)
          if code in codes]
state_markup = "".join(f'<li><a href="index.html?state={code}#find">{name}</a></li>'
                       for code, name in states)

for route, title in titles.items():
    if route == "find":
        body = home[find_start:find_end].replace(
            '<h2 id="find-title">Find Karaoke</h2>\n      <h1 id="region-title" hidden></h1>',
            '<h2 id="find-title" hidden>Find Karaoke</h2>\n      <h1 id="region-title">Find Karaoke</h1>'
        ).replace('aria-labelledby="find-title"', 'aria-labelledby="region-title"')
    else:
        fragment = (root / "pages" / f"{route}.html").read_text(encoding="utf-8").strip()
        body = "    " + fragment.replace("\n", "\n    ") + "\n"
    page = home[:start] + body + home[end:]
    page = page.replace("<title>Addicted to Karaoke | Homepage development preview</title>",
                        f"<title>{title} | Addicted to Karaoke (preview)</title>")
    page = page.replace('<a href="index.html" data-page-link="home" aria-current="page">',
                        '<a href="index.html" data-page-link="home">')
    page = page.replace(f'data-page-link="{route}">', f'data-page-link="{route}" aria-current="page">')
    if route != "find":
        page = page.replace('  <script src="js/discovery.js" defer></script>\n', '')
        page = page.replace('Development preview · Sample listings only · Not connected to live accounts or schedules',
                            'Development preview · Illustrative profiles and records · No live account or database access')
    page = page.replace('<ul class="state-links" id="state-links"></ul>',
                        f'<ul class="state-links" id="state-links">{state_markup}</ul>')
    page = page.replace('        <noscript><p>Enable JavaScript to browse the state directory.</p></noscript>\n', '')
    (root / f"{route}.html").write_text(page, encoding="utf-8")
