"""Cuts each painting in tools/paintings.json into the pictures the game shows.

    python3 tools/cut.py        (needs pillow)

For each painting it reads the Met's open-access record and photo (kept in tools/cache/), and writes
public/art/<id>-whole.jpg (the painting, the photo's border trimmed), <id>-view.jpg (the square the player paints
in, twice the patch's width) and <id>-patch.jpg (the real patch), then src/shared/paintings.json.

In tools/paintings.json, `trim` is the painting inside the Met's photo as fractions (left, top, right, bottom),
`patch` is the square to repaint in the photo's pixels (left, top, width), and `colours` are six to eight colours
picked from the patch's own paint, lightest first.
"""
import json
import os
import urllib.request

from PIL import Image

MET = "https://collectionapi.metmuseum.org/public/collection/v1/objects/%d"
os.makedirs("tools/cache", exist_ok=True)


def fetch(url, path):
    if not os.path.exists(path):
        request = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
        with urllib.request.urlopen(request) as response, open(path, "wb") as out:
            out.write(response.read())
    return path


paintings = []
for p in json.load(open("tools/paintings.json")):
    record = json.load(open(fetch(MET % p["id"], "tools/cache/%d.json" % p["id"])))
    if not record["isPublicDomain"]:
        raise SystemExit("%d is not in the public domain" % p["id"])
    photo = Image.open(fetch(record["primaryImage"], "tools/cache/%d.jpg" % p["id"])).convert("RGB")
    left, top, right, bottom = (round(f * side) for f, side in zip(p["trim"], photo.size * 2))
    x, y, size = p["patch"]
    view_x = min(max(x - size // 2, left), right - 2 * size)
    view_y = min(max(y - size // 2, top), bottom - 2 * size)
    whole = photo.crop((left, top, right, bottom))
    whole.thumbnail((800, 800), Image.LANCZOS)
    whole.save("public/art/%d-whole.jpg" % p["id"], quality=82, optimize=True, progressive=True)
    view = photo.crop((view_x, view_y, view_x + 2 * size, view_y + 2 * size)).resize((800, 800), Image.LANCZOS)
    view.save("public/art/%d-view.jpg" % p["id"], quality=82, optimize=True, progressive=True)
    patch = photo.crop((x, y, x + size, y + size)).resize((400, 400), Image.LANCZOS)
    patch.save("public/art/%d-patch.jpg" % p["id"], quality=88, optimize=True)
    width, height = right - left, bottom - top
    paintings.append({
        "id": str(p["id"]),
        "title": p["title"],
        "painter": p["painter"],
        "known": p["known"],
        "year": p["year"],
        "credit": "The Metropolitan Museum of Art, New York. " + record["creditLine"],
        "shape": [whole.width, whole.height],
        "patch": [round(v, 4) for v in ((x - left) / width, (y - top) / height, size / width, size / height)],
        "patchInView": [round(v, 4) for v in ((x - view_x) / (2 * size), (y - view_y) / (2 * size), 0.5, 0.5)],
        "colours": p["colours"],
    })
with open("src/shared/paintings.json", "w") as out:
    json.dump(paintings, out, indent=2, ensure_ascii=False)
    out.write("\n")
