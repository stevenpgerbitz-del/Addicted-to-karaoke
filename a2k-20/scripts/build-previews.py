"""Regenerate the static preview pages from index.html and the page fragments."""
from pathlib import Path
import re

root = Path(__file__).resolve().parents[1]
home = (root / "index.html").read_text(encoding="utf-8")
titles = {"find": "Find Karaoke", "venue": "Venue profile", "host": "Host profile",
          "management": "Management portal", "signin": "Sign In", "member": "My Account"}

start = home.index('    <section data-home-only')
end = home.index('  </main>', start)
find = (root / "find.html").read_text(encoding="utf-8")
find_start = find.index('    <section class="paper section" id="find"')
find_end = find.index('  </main>', find_start)

for route, title in titles.items():
    if route == "find":
        body = find[find_start:find_end]
    else:
        fragment = (root / "pages" / f"{route}.html").read_text(encoding="utf-8").strip()
        body = "    " + fragment.replace("\n", "\n    ") + "\n"
    page = home[:start] + body + home[end:]
    # Review pop-up is used only on Home and venue pages.
    if route != "venue":
        page = re.sub(r'  <link rel="stylesheet" href="css/review-modal\.css(?:\?[^"]*)?">\n', "", page)
        page = re.sub(r'  <script src="js/review-modal\.js(?:\?[^"]*)?" defer></script>\n', "", page)
    # Analytics belongs only on public browsing pages, never account workflows.
    if route not in ("find", "venue", "host"):
        page = re.sub(r'  <script src="js/analytics\.js(?:\?[^"]*)?" defer></script>\n', '', page)
    page = page.replace('  <link rel="stylesheet" href="css/home.css?build=020">\n', '')
    page = re.sub(r'  <script src="js/home\.js(?:\?[^"]*)?" defer></script>\n', '', page)
    if route in ("find", "venue"):
        page = re.sub(
            r'  <script src="js/public-data\.js(?:\?[^"]*)?" defer></script>',
            lambda match: match.group(0) + '\n  <script src="js/avatar-resolver.js?build=077" defer></script>\n  <script src="js/show-data.js?build=077-schedule-avatar-r-place" defer></script>',
            page,
        )
    if route == "find":
        page = page.replace('  <script src="js/show-data.js?build=077-schedule-avatar-r-place" defer></script>', '  <script src="js/show-data.js?build=077-schedule-avatar-r-place" defer></script>\n  <link rel="stylesheet" href="css/find.css?build=049">\n  <script src="js/search-aliases.js?build=021" defer></script>\n  <script src="js/discovery.js?build=077-schedule-avatar" defer></script>')
    page = page.replace("<title>Addicted to Karaoke | Homepage development preview</title>",
                        f"<title>{title} | Addicted to Karaoke (preview)</title>")
    if route not in ("find", "venue", "signin", "member"):
        page = page.replace('  <main class="container" id="main" tabindex="-1">\n', '  <main class="container" id="main" tabindex="-1">\n    <p class="preview-notice">Development preview · Illustrative profiles and records · No live account or database access</p>\n')
    if route != "find":
        page = re.sub(r'  <script src="js/discovery\.js(?:\?[^"]*)?" defer></script>\n', '', page)
        page = page.replace('Development preview · Live public directory and community totals',
                            'Development preview · Illustrative profiles and records · No live account or database access')
    if route in ("host", "venue"):
        page = page.replace('  <meta name="theme-color"', "  <script>if(location.pathname.startsWith('/a2k-20/')){const b=document.createElement('base');b.href='/a2k-20/';document.head.append(b);}</script>\n  <meta name=\"theme-color\"")
    if route == "host":
        page = page.replace('  <script src="js/account-nav.js?build=067" defer></script>', '  <script src="js/account-nav.js?build=067" defer></script>\n  <link rel="stylesheet" href="css/hosts.css?build=042">\n  <link rel="stylesheet" href="css/text-editor.css?build=071">\n  <script src="js/text-editor.js?build=070" defer></script>\n  <script src="js/avatar-resolver.js?build=077" defer></script>\n  <script src="js/host-profile.js?build=077" defer></script>')
        page = re.sub(r'    <p class="preview-notice">[^<]*</p>\n', '', page)
    if route == "member":
        page = page.replace('<title>My Account | Addicted to Karaoke (preview)</title>', '<title>My Account | Addicted to Karaoke</title>\n  <meta name="robots" content="noindex">')
        page = page.replace('  <script src="js/account-nav.js?build=067" defer></script>', '  <script src="js/account-nav.js?build=067" defer></script>\n  <link rel="stylesheet" href="css/member.css?build=074">\n  <link rel="stylesheet" href="css/text-editor.css?build=071">\n  <script src="js/text-editor.js?build=070" defer></script>\n  <script src="js/avatar-resolver.js?build=077" defer></script>\n  <script src="js/member.js?build=077" defer></script>')
    if route == "signin":
        page = page.replace('  <script src="js/account-nav.js?build=067" defer></script>', '  <script src="js/account-nav.js?build=067" defer></script>\n  <link rel="stylesheet" href="css/signin.css?build=034">\n  <script src="js/avatar-resolver.js?build=077" defer></script>\n  <script src="js/signin.js?build=077-avatar" defer></script>')
    if route == "venue":
        page = page.replace('  <script src="js/show-data.js?build=077-schedule-avatar-r-place" defer></script>',
                            '  <script src="js/show-data.js?build=077-schedule-avatar-r-place" defer></script>\n  <script src="js/venue-favorites.js?build=050" defer></script>\n  <script src="js/venue-profile.js?build=082-avatar" defer></script>')
        page = page.replace('Development preview · Illustrative profiles and records · No live account or database access',
                            'Development preview · Live public venue profile · Read only')
    elif route != "find":
        page = re.sub(r'  <script src="js/show-data\.js(?:\?[^"]*)?" defer></script>\n', '', page)
    page = page.replace('        <noscript><p>Enable JavaScript to browse the state directory.</p></noscript>\n', '')
    (root / f"{route}.html").write_text(page, encoding="utf-8")
