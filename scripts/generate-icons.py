#!/usr/bin/env python3
"""Generate the square favicon / touch / manifest icon set from the badge.

Why: the badge (src/assets/badge.png) is a tall shield, 512x656. Declared
as the page icon it is non-square, and there was no /favicon.ico at all, so
Chrome history / incognito showed the generic globe instead of the badge.

Outputs (committed to the repo; regenerate only if the badge changes):
  favicon.ico                  16/32/48 multi-size ICO (repo root: browsers
                               and Chrome history fetch /favicon.ico by
                               default even without a <link>)
  favicon.svg                  SVG wrapper embedding a square PNG, for
                               browsers that prefer a scalable icon
  apple-touch-icon.png         180x180, repo root (iOS fetches this path
                               by default; no transparency allowed)
  assets/favicon-16x16.png     declared PNG favicons
  assets/favicon-32x32.png
  assets/icon-192.png          web-app-manifest icons
  assets/icon-512.png
  assets/icon-maskable-512.png extra padding for maskable safe zone

Publishing note: these are binary files. The GitHub connector's push-files
is text-only and corrupts binaries, so icon files must be uploaded through
the GitHub web UI (Add file -> Upload files) — see docs/BUS-FACTOR.md.

Requires Pillow:  python3 scripts/generate-icons.py
"""
import base64
import io
import os

from PIL import Image

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
BADGE = os.path.join(ROOT, "src", "assets", "badge.png")
NAVY = (5, 24, 43, 255)  # #05182b, the site theme colour


def square(size, pad_fraction):
    """Badge centred on a square navy canvas.

    pad_fraction is the share of the canvas height left empty above+below
    the badge. Small favicons want the shield as large as possible;
    maskable icons need the badge inside the central safe zone.
    """
    badge = Image.open(BADGE).convert("RGBA")
    canvas = Image.new("RGBA", (size, size), NAVY)
    target_h = int(size * (1 - pad_fraction))
    target_w = int(badge.width * target_h / badge.height)
    resized = badge.resize((target_w, target_h), Image.LANCZOS)
    canvas.alpha_composite(resized, ((size - target_w) // 2, (size - target_h) // 2))
    return canvas


def save(img, relpath):
    path = os.path.join(ROOT, relpath)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    img.save(path, "PNG", optimize=True)
    print(f"{relpath}: {img.width}x{img.height}, {os.path.getsize(path)} bytes")


def main():
    # Declared PNG favicons + manifest icons: shield nearly full height.
    for size, rel in [
        (16, "assets/favicon-16x16.png"),
        (32, "assets/favicon-32x32.png"),
        (192, "assets/icon-192.png"),
        (512, "assets/icon-512.png"),
    ]:
        save(square(size, 0.04), rel)

    # Apple touch icon: opaque, a touch more breathing room.
    save(square(180, 0.08).convert("RGB"), "apple-touch-icon.png")

    # Maskable: badge inside the central ~80% safe zone.
    save(square(512, 0.24), "assets/icon-maskable-512.png")

    # Multi-size ICO at the repo root.
    ico_path = os.path.join(ROOT, "favicon.ico")
    square(48, 0.02).save(
        ico_path, "ICO", sizes=[(16, 16), (32, 32), (48, 48)]
    )
    print(f"favicon.ico: 16/32/48, {os.path.getsize(ico_path)} bytes")

    # SVG favicon embedding a 128px square PNG (text file, so it can be
    # published through the normal text push route).
    buf = io.BytesIO()
    square(128, 0.04).save(buf, "PNG", optimize=True)
    b64 = base64.b64encode(buf.getvalue()).decode("ascii")
    svg = (
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128">'
        "<title>Sky Blue Survival</title>"
        f'<image width="128" height="128" href="data:image/png;base64,{b64}"/>'
        "</svg>\n"
    )
    svg_path = os.path.join(ROOT, "favicon.svg")
    with open(svg_path, "w", encoding="utf-8") as f:
        f.write(svg)
    print(f"favicon.svg: embedded 128px PNG, {os.path.getsize(svg_path)} bytes")


if __name__ == "__main__":
    main()
