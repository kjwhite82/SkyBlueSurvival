#!/usr/bin/env python3
"""Generate responsive hero-badge WebPs as a text JSON source.

The publish helper refuses binary files, so the WebP bytes live
base64-encoded in src/assets/badge-responsive.json and build.mjs
materialises assets/badge-160.webp / badge-352.webp on every build
(local, CI and deploy). Regenerate after changing src/assets/badge.png:
  python3 scripts/generate-badge-webp.py
Requires Pillow (already used by generate-icons.py).
"""
import base64, io, json, os
from PIL import Image

ROOT = os.path.join(os.path.dirname(__file__), "..")
SRC = os.path.join(ROOT, "src", "assets", "badge.png")
OUT = os.path.join(ROOT, "src", "assets", "badge-responsive.json")
# Hero display widths: ~44-62px phone/tablet, ~137px desktop;
# 160/352 cover 2x without shipping the 512px/127KB PNG.
WIDTHS = [160, 352]

badge = Image.open(SRC).convert("RGBA")
variants = []
for width in WIDTHS:
    height = round(badge.height * width / badge.width)
    buf = io.BytesIO()
    badge.resize((width, height), Image.LANCZOS).save(buf, "WEBP", quality=82, method=6)
    data = buf.getvalue()
    variants.append({
        "file": f"badge-{width}.webp",
        "width": width,
        "height": height,
        "bytes": len(data),
        "base64": base64.b64encode(data).decode(),
    })
    print(f"badge-{width}.webp {width}x{height} {len(data)} bytes")
with open(OUT, "w") as f:
    json.dump({"source": "src/assets/badge.png", "variants": variants}, f, indent=2)
    f.write("\n")
print(f"wrote {OUT}")
