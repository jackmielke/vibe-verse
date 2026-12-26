#!/usr/bin/env python3
"""Cut a filmed Build Replay into an mp4 with the replay's captions.

The filmer (scripts/city-replay-film.mjs) reads frames off the WebGL canvas,
which leaves out the page's HUD. It also writes ui.json, the HUD's words for
every frame, so this draws the same captions back on: the date and count,
the place's name (fading in when it changes), the progress bar, and the
intro and finale lines.

    python3 scripts/city-replay-cut.py <frames dir> <out.mp4> [fps=24]
"""
import json
import subprocess
import sys
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter, ImageFont

src = Path(sys.argv[1])
out = sys.argv[2]
fps = int(sys.argv[3]) if len(sys.argv) > 3 else 24
fonts = Path(__file__).parent / "studio" / "fonts"
ui = json.loads((src / "ui.json").read_text())
frames = sorted(src.glob("f*.jpg"))[: len(ui)]
# Stop where the replay does (after it the camera is back on the player),
# and fade the last second out.
end = max((i for i, u in enumerate(ui) if u.get("playing")), default=len(ui) - 1) + 1
frames, ui = frames[:end], ui[:end]
FADE = fps
W, H = Image.open(frames[0]).size
s = H / 540
BIG = ImageFont.truetype(str(fonts / "Fredoka-SemiBold.ttf"), int(40 * s))
KICK = ImageFont.truetype(str(fonts / "Fredoka-SemiBold.ttf"), int(17 * s))
CYAN = (165, 240, 255)
BAND = int(150 * s)


def lines(u):
    if u.get("finale"):
        return "VIBE CITY", "Still being built."
    if u.get("name"):
        return f"{u['date']}  ·  {u['index']} OF {u['count']}".upper(), u["name"]
    return "BUILD REPLAY", "Before anything was here"


def spaced(text):
    return " ".join(text)  # the HUD's wide letter spacing


def band(kick, big, alpha, progress):
    """The caption band (RGBA, W x BAND), shadow included."""
    layer = Image.new("RGBA", (W, BAND), (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)
    k = spaced(kick)
    kw = d.textlength(k, font=KICK)
    bw = d.textlength(big, font=BIG)
    ky, by = int(16 * s), int(38 * s)
    # Shadow: the text in black, blurred at quarter size.
    sh = Image.new("L", (W // 4, BAND // 4), 0)
    sd = ImageDraw.Draw(sh)
    sk = ImageFont.truetype(KICK.path, max(4, KICK.size // 4))
    sb = ImageFont.truetype(BIG.path, max(6, BIG.size // 4))
    sd.text(((W - kw) / 8, ky / 4 + 0.5), k, font=sk, fill=255)
    sd.text(((W - bw) / 8, by / 4 + 0.5), big, font=sb, fill=255)
    sh = sh.filter(ImageFilter.GaussianBlur(2)).resize((W, BAND))
    shadow = Image.new("RGBA", (W, BAND), (0, 0, 0, 255))
    shadow.putalpha(sh.point(lambda v: int(min(255, v * 1.6) * alpha)))
    layer = Image.alpha_composite(shadow, layer)
    d = ImageDraw.Draw(layer)
    a = int(255 * alpha)
    d.text(((W - kw) / 2, ky), k, font=KICK, fill=CYAN + (a,))
    d.text(((W - bw) / 2, by), big, font=BIG, fill=(255, 255, 255, a))
    # Progress bar.
    bwid, bh, y = int(420 * s), max(2, int(4 * s)), int(100 * s)
    x0 = (W - bwid) // 2
    d.rounded_rectangle([x0, y, x0 + bwid, y + bh], radius=bh, fill=(255, 255, 255, 52))
    if progress > 0:
        d.rounded_rectangle([x0, y, x0 + max(bh, int(bwid * progress)), y + bh], radius=bh, fill=(103, 232, 249, 255))
    return layer


ff = subprocess.Popen(
    ["ffmpeg", "-y", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{W}x{H}", "-r", str(fps), "-i", "-",
     "-c:v", "libx264", "-preset", "slow", "-crf", "18", "-pix_fmt", "yuv420p", "-movflags", "+faststart", out],
    stdin=subprocess.PIPE,
)
cache = {}
since = 0
last = None
for i, (f, u) in enumerate(zip(frames, ui)):
    kick, big = lines(u)
    if big != last:
        since, last = 0, big
    since += 1
    alpha = min(1.0, since / (0.3 * fps))
    key = (kick, big, round(alpha, 2), round(u.get("progress", 0), 3))
    if key not in cache:
        if len(cache) > 64:
            cache.clear()
        cache[key] = band(kick, big, alpha, u.get("progress", 0))
    img = Image.open(f).convert("RGBA")
    img.alpha_composite(cache[key], (0, H - BAND - int(26 * s)))
    left = len(frames) - 1 - i
    if left < FADE:
        img = Image.blend(Image.new("RGBA", img.size, (0, 0, 0, 255)), img, left / FADE)
    ff.stdin.write(img.convert("RGB").tobytes())
ff.stdin.close()
ff.wait()
print("wrote", out, len(frames), "frames")
