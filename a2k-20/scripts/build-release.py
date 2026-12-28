"""Package the checked-in, tested preview into an independent root-site snapshot.

Run from any directory. Never modifies the preview or the parked legacy site.
Release HTML intentionally uses real root query URLs (HTTP 200 on static hosting).
Use --home-only to promote only approved Home HTML and its three changed scripts.
"""
from argparse import ArgumentParser
from pathlib import Path
import re
import shutil

parser = ArgumentParser(description=__doc__)
parser.add_argument("--home-only", action="store_true", help="Update only Home and its three changed scripts")
args = parser.parse_args()

preview = Path(__file__).resolve().parents[1]
root = preview.parent
release = root / "a2k-live"
release.mkdir(exist_ok=True)
if args.home_only:
    if not (root / "index.html").is_file() or not (release / "js").is_dir():
        parser.error("--home-only requires an existing production snapshot")
    for filename in ("home.js", "public-data.js", "review-modal.js"):
        shutil.copyfile(preview / "js" / filename, release / "js" / filename)
else:
    for folder in ("assets", "css", "js"):
        shutil.copytree(preview / folder, release / folder, dirs_exist_ok=True)

    # Account return paths are constrained to the root or preview public shells.
    account = release / "js/account-nav.js"
    s = account.read_text(encoding="utf-8")
    s = s.replace(r"^\/a2k-20\/", r"^\/(?:a2k-20\/)?")
    account.write_text(s, encoding="utf-8")

    # Production fallback images belong to the frozen snapshot, not the dev tree.
    for filename in ("member.js", "venue-profile.js"):
        path = release / "js" / filename
        path.write_text(path.read_text(encoding="utf-8").replace(
            "'assets/venue-placeholder.webp'", "'/a2k-live/assets/venue-placeholder.webp'"
        ).rstrip("\n") + "\n", encoding="utf-8")

    # Keep the existing anonymous aggregate-only statistics separate from preview.
    analytics = release / "js/analytics.js"
    s = analytics.read_text(encoding="utf-8")
    s = s.replace(r"\/a2k-20\/", r"\/").replace("path:'/a2k-20/'+type", "path:'/a2k/'+type")
    s = s.replace("A2K 2.0 preview —", "A2K 2.0 —").replace("public preview pages only", "production public pages only")
    analytics.write_text(s, encoding="utf-8")

pages = ("index",) if args.home_only else ("index", "find", "host", "venue", "signin", "member")
for name in pages:
    page = (preview / f"{name}.html").read_text(encoding="utf-8")
    page = re.sub(r'  <script>if\(location\.pathname\.startsWith\(\'/a2k-20/\'\)\)\{.*?</script>\n', '', page)
    page = re.sub(r'(?P<attr>href|src)="(?P<path>(?:css|js|assets)/[^"]+)"',
                  r'\g<attr>="/a2k-live/\g<path>"', page)
    page = page.replace(" | Homepage development preview", " | Find Karaoke Near You").replace(" (preview)</title>", "</title>")
    page = page.replace('href="/#members"', 'href="/legacy.html#members"').replace('site=preview', 'site=main')
    page = page.replace('Version 2.0.0-alpha · Build 076 · <time datetime="2026-12-10">December 10, 2026</time>',
                        'Version 2.0.0 · Build 082 · <time datetime="2026-12-16">December 16, 2026</time>')
    # Keep the preview's tested build/date when promoting a new numbered build.
    page = re.sub(r'Version 2\.0\.0-alpha · Build (\d+) ·', r'Version 2.0.0 · Build \1 ·', page)
    page = re.sub(r'    <p class="preview-notice">[^<]*</p>\n', '', page)
    if name == "index":
        page = page.replace('  <meta name="theme-color"', '  <script src="/a2k-live/js/root-entry.js"></script>\n  <meta name="theme-color"', 1)
    if name == "member":
        # Management, onboarding, and other not-yet-replaced tools retain
        # their existing session/role checks in the legacy site.
        page = page.replace('        <a class="member-own-host"', '        <a class="member-own-host" href="/legacy.html#signin">Account tools &amp; management</a>\n        <a class="member-own-host"', 1)
    if name in ("member", "signin") and 'name="robots"' not in page:
        page = page.replace("  <title>", '  <meta name="robots" content="noindex">\n  <title>', 1)
    (root / f"{name}.html").write_text(page, encoding="utf-8")

# Keep root-entry source with the release build, not the public preview.
if not args.home_only:
    shutil.copyfile(preview / "scripts/root-entry.js", release / "js/root-entry.js")
