#!/usr/bin/env python3
"""Read-only geocoding candidate export. No database writes or credentials beyond the public key.
Census matches are interpolated STREET-RANGE estimates, NOT verified building pins.
Run from a network-enabled machine: python a2k-20/scripts/geocode-venues.py
"""
import argparse
import csv
import io
import json
from pathlib import Path
import re
import urllib.parse
import urllib.request
import uuid

ROOT = Path(__file__).resolve().parents[1]
ENDPOINT = "https://geocoding.geo.census.gov/geocoder/locations/addressbatch"


def fetch_venues(state):
    source = (ROOT / "js/public-data.js").read_text(encoding="utf-8")
    api = re.search(r"const publicApi = '([^']+)';", source).group(1)
    key = re.search(r"const publicKey = '([^']+)';", source).group(1)
    rows = []
    for offset in range(0, 1000000, 200):
        filters = dict(select="id,name,address_line1,city,state,postal_code,latitude,longitude",
                       published="eq.true", publication_status="eq.published",
                       order="state.asc,city.asc,id.asc", limit=200, offset=offset,
                       or_="(latitude.is.null,longitude.is.null)")
        filters["or"] = filters.pop("or_")
        if state:
            filters["state"] = "eq." + state
        request = urllib.request.Request(api + "venues?" + urllib.parse.urlencode(filters),
                                         headers={"apikey": key, "Accept": "application/json"})
        with urllib.request.urlopen(request, timeout=30) as response:
            page = json.load(response)
        if not isinstance(page, list):
            raise ValueError("Unexpected public venue response")
        rows.extend(page)
        if len(page) < 200:
            return rows
    raise RuntimeError("Page limit exceeded")


def census_candidates(venues):
    # Only business address and an opaque batch number are sent; no names or account data.
    buf = io.StringIO()
    writer = csv.writer(buf)
    for i, venue in enumerate(venues, 1):
        writer.writerow([i, venue["address_line1"], venue["city"], venue["state"], venue.get("postal_code") or ""])
    boundary = uuid.uuid4().hex
    body = (
        f'--{boundary}\r\nContent-Disposition: form-data; name="benchmark"\r\n\r\nPublic_AR_Current\r\n'
        f'--{boundary}\r\nContent-Disposition: form-data; name="addressFile"; filename="addresses.csv"\r\n'
        'Content-Type: text/csv\r\n\r\n'
    ).encode() + buf.getvalue().encode("utf-8") + f"\r\n--{boundary}--\r\n".encode()
    request = urllib.request.Request(ENDPOINT, data=body,
        headers={"Content-Type": "multipart/form-data; boundary=" + boundary, "Accept": "text/csv"})
    with urllib.request.urlopen(request, timeout=180) as response:
        result = response.read().decode("utf-8-sig")
    matches = {}
    for row in csv.reader(io.StringIO(result)):
        if not row:
            continue
        if not row[0].isdigit() or len(row) < 3:
            raise ValueError("Unexpected geocoding response; no output saved")
        i = int(row[0])
        if i < 1 or i > len(venues) or i in matches:
            raise ValueError("Unexpected or duplicate batch identifier")
        matches[i] = row
    return matches


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--state", choices=["IA", "NE", "IL", "MI", "MN", "IN", "WI"])
    parser.add_argument("--output", default="venue-geocode-review.csv")
    args = parser.parse_args()
    venues = fetch_venues(args.state)
    if not venues:
        print("No missing coordinates in selected published venues.")
        return
    matches = census_candidates(venues)
    fields = ["id","name","address_line1","city","state","postal_code","latitude","longitude",
              "match_status","match_type","matched_address","candidate_latitude","candidate_longitude",
              "source","precision","review_status"]
    with open(args.output, "x", encoding="utf-8", newline="") as out:
        writer = csv.DictWriter(out, fieldnames=fields)
        writer.writeheader()
        for i, venue in enumerate(venues, 1):
            row = matches.get(i, [])
            status = row[2] if len(row) > 2 else "No result"
            kind = row[3] if len(row) > 3 else ""
            address = row[4] if len(row) > 4 else ""
            lat = lon = ""
            if status == "Match" and len(row) > 5:
                try:
                    x,y = map(float,row[5].split(","))
                    if -180 <= x <= 180 and -90 <= y <= 90 and (x or y):
                        lat,lon = y,x
                except (ValueError, TypeError):
                    pass
            writer.writerow({**venue, "match_status":status, "match_type":kind, "matched_address":address,
                "candidate_latitude":lat, "candidate_longitude":lon,
                "source":"US Census Public_AR_Current", "precision":"street_range_interpolated" if lat != "" else "",
                "review_status":"Needs address and building-pin review" if lat != "" else "Unresolved"})
    print(f"Exported {len(venues)} records to {args.output}. No database writes; all candidates require review.")


if __name__ == "__main__":
    main()
