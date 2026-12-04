"""Cut the GTA Junior montage from world-film frames.

    python3 scripts/film/gtajr_cut.py <timeline.json> <out.mp4>

timeline.json:
  { "frames": "/tmp/world-film-{key}",   # where each shot's f0000.jpg... live
    "music": "/tmp/gtajr/music.wav",
    "shots": [ { "key": "gta-02-boom", "in": 0.5, "dur": 2.5,
                 "cap": "text", "cap_at": 0.4, "sfx": [[1.25, "boom"]] } ],
    "title_over": 0,          # index of the shot the title card sits on
    "end": 3.75 }

Everything is drawn in PIL frame by frame (1280x720, 24 fps) and piped to
ffmpeg with the music plus synthesised hits. Hard cuts, on the beat.
"""
import json
import math
import os
import subprocess
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

sys.path.insert(0, os.path.dirname(__file__))
import vl_audio as A  # noqa: E402

W, H, FPS = 1280, 720, 24
FONTS = "/mnt/skills/examples/canvas-design/canvas-fonts"
F_BIG = f"{FONTS}/Boldonse-Regular.ttf"
F_HAND = f"{FONTS}/NothingYouCouldDo-Regular.ttf"
F_UI = f"{FONTS}/Outfit-Bold.ttf"
YEL = (255, 210, 63)
NAVY = (22, 26, 58)
PINK = (255, 77, 109)


def font(path, size):
    return ImageFont.truetype(path, size)


def ease_out_back(k):
    k = min(1, max(0, k))
    c = 1.9
    return 1 + (c + 1) * (k - 1) ** 3 + c * (k - 1) ** 2


def logo(t, scale=1.0):
    """The parody logo at time t (s since it starts), on a transparent layer."""
    L = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    # "GTA": slams in from big.
    k = min(1, t / 0.22)
    s = (1.9 - 0.9 * (1 - (1 - k) ** 3)) * scale
    if t >= 0:
        f = font(F_BIG, int(150 * s))
        txt = "GTA"
        layer = Image.new("RGBA", (W, H), (0, 0, 0, 0))
        d = ImageDraw.Draw(layer)
        bb = d.textbbox((0, 0), txt, font=f)
        tw, th = bb[2] - bb[0], bb[3] - bb[1]
        x, y = (W - tw) / 2 - bb[0], H * 0.40 - th / 2 - bb[1] - 30 * scale
        off = int(10 * s)
        d.text((x + off, y + off), txt, font=f, fill=NAVY + (255,), stroke_width=int(10 * s), stroke_fill=NAVY + (255,))
        d.text((x, y), txt, font=f, fill=YEL + (255,), stroke_width=int(10 * s), stroke_fill=NAVY + (255,))
        a = min(1, t / 0.08)
        if a < 1:
            layer.putalpha(layer.getchannel("A").point(lambda v: int(v * a)))
        L = Image.alpha_composite(L, layer)
    # "junior", scrawled in red marker underneath, revealed left to right.
    if t >= 0.55:
        k = min(1, (t - 0.55) / 0.5)
        f = font(F_HAND, int(150 * scale))
        layer = Image.new("RGBA", (W, H), (0, 0, 0, 0))
        d = ImageDraw.Draw(layer)
        txt = "junior"
        bb = d.textbbox((0, 0), txt, font=f)
        tw = bb[2] - bb[0]
        x, y = W / 2 - tw / 2 + 110 * scale - bb[0], H * 0.40 + 30 * scale
        d.text((x + 5, y + 5), txt, font=f, fill=NAVY + (200,), stroke_width=5, stroke_fill=NAVY + (200,))
        d.text((x, y), txt, font=f, fill=PINK + (255,), stroke_width=5, stroke_fill=PINK + (255,))
        layer = layer.rotate(-6, center=(W / 2, H * 0.55), resample=Image.BICUBIC)
        mask = Image.new("L", (W, H), 0)
        ImageDraw.Draw(mask).rectangle([0, 0, int(x - 20 + (tw + 60) * k), H], fill=255)
        layer.putalpha(Image.composite(layer.getchannel("A"), Image.new("L", (W, H), 0), mask))
        L = Image.alpha_composite(L, layer)
    # The age sticker pops in.
    if t >= 1.25:
        k = ease_out_back((t - 1.25) / 0.3)
        r = int(64 * scale * max(0.01, k))
        st = Image.new("RGBA", (W, H), (0, 0, 0, 0))
        d = ImageDraw.Draw(st)
        cx, cy = int(W / 2 + 300 * scale), int(H * 0.40 - 120 * scale)
        d.ellipse([cx - r + 5, cy - r + 6, cx + r + 5, cy + r + 6], fill=NAVY + (255,))
        d.ellipse([cx - r, cy - r, cx + r, cy + r], fill=(255, 255, 255, 255), outline=NAVY + (255,), width=max(1, int(5 * scale)))
        if k > 0.6:
            f1, f2 = font(F_UI, int(17 * scale)), font(F_BIG, int(30 * scale))
            for txt, f, dy in (("AGES", f1, -26), ("4+", f2, 6)):
                bb = d.textbbox((0, 0), txt, font=f)
                d.text((cx - (bb[2] - bb[0]) / 2 - bb[0], cy + dy * scale - (bb[3] - bb[1]) / 2 - bb[1]), txt, font=f, fill=NAVY + (255,))
        st = st.rotate(14, center=(cx, cy), resample=Image.BICUBIC)
        L = Image.alpha_composite(L, st)
    # Small line under it all.
    if t >= 1.7:
        a = min(1, (t - 1.7) / 0.3)
        f = font(F_UI, int(26 * scale))
        d = ImageDraw.Draw(L)
        txt = "V I B E   C I T Y"
        bb = d.textbbox((0, 0), txt, font=f)
        d.text(((W - (bb[2] - bb[0])) / 2 - bb[0], H * 0.40 + 235 * scale), txt, font=f, fill=(255, 255, 255, int(235 * a)), stroke_width=3, stroke_fill=NAVY + (int(220 * a),))
    return L


def caption(img, text, k):
    """A yellow tag, bottom left. k is 0..1 of its slide in."""
    if k <= 0:
        return img
    f = font(F_UI, 32)
    d0 = ImageDraw.Draw(img)
    bb = d0.textbbox((0, 0), text, font=f)
    tw, th = bb[2] - bb[0], bb[3] - bb[1]
    pad = 16
    e = 1 - (1 - min(1, k)) ** 3
    x = int(48 - (1 - e) * (tw + 120))
    y = H - 64 - th - pad
    layer = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)
    d.rounded_rectangle([x + 6, y + 6, x + tw + pad * 2 + 6, y + th + pad * 2 + 6], 10, fill=NAVY + (200,))
    d.rounded_rectangle([x, y, x + tw + pad * 2, y + th + pad * 2], 10, fill=YEL + (255,))
    d.text((x + pad - bb[0], y + pad - bb[1]), text, font=f, fill=NAVY + (255,))
    return Image.alpha_composite(img, layer)


def boom(rng, big=1.0):
    t = A.t_(2.2)
    thump = np.sin(2 * np.pi * np.cumsum(38 + 70 * np.exp(-t * 9)) / A.SR) * np.exp(-t * 3.2)
    crack = A.lp(rng.standard_normal(len(t)), 3500) * np.exp(-t * 9)
    roll = A.lp(rng.standard_normal(len(t)), 500) * np.exp(-t * 1.8) * 0.8
    x = np.tanh((thump * 1.2 + crack * 0.7 + roll) * 1.5 * big)
    return A.reverb(np.stack([x, np.roll(x, 300)], 1), 0.25)


def splat(rng):
    t = A.t_(0.18)
    x = A.bp(rng.standard_normal(len(t)), 300, 2500) * np.exp(-t * 35) + np.sin(2 * np.pi * 160 * t) * np.exp(-t * 40) * 0.5
    return np.stack([x, x], 1) * 0.7


def whoosh(rng):
    sec = 0.9
    tt = A.t_(sec)
    x = A.bp(rng.standard_normal(len(tt)), 400, 3000) * np.sin(np.pi * tt / sec) ** 2
    return np.stack([x, np.roll(x, 500)], 1) * 0.6


def slam(rng):
    t = A.t_(1.2)
    x = np.sin(2 * np.pi * np.cumsum(55 + 140 * np.exp(-t * 25)) / A.SR) * np.exp(-t * 5)
    x += A.lp(rng.standard_normal(len(t)), 2000) * np.exp(-t * 20) * 0.6
    return A.reverb(np.stack([x, x], 1), 0.3)


def frames_of(pattern, key):
    d = pattern.format(key=key)
    fs = sorted(f for f in os.listdir(d) if f.endswith(".jpg"))
    return [os.path.join(d, f) for f in fs]


def main(spec_path, out):
    spec = json.load(open(spec_path))
    shots = spec["shots"]
    end = spec.get("end", 3.75)
    total = sum(s["dur"] for s in shots) + end
    n = int(round(total * FPS))
    tmp = "/tmp/gtajr-cut"
    os.makedirs(tmp, exist_ok=True)

    # Audio first.
    SR = A.SR
    from scipy.io import wavfile
    sr, mus = wavfile.read(spec["music"])
    mus = mus.astype(np.float32)
    mix = np.zeros((int(total * SR) + SR, 2), np.float32)
    m = min(len(mus), len(mix))
    mix[:m] += mus[:m] * spec.get("music_gain", 0.8)
    rng = np.random.default_rng(4)
    starts = np.cumsum([0] + [s["dur"] for s in shots])
    sounds = {"boom": lambda: boom(rng), "bigboom": lambda: boom(rng, 1.6), "splat": lambda: splat(rng),
              "whoosh": lambda: whoosh(rng), "slam": lambda: slam(rng)}
    for i, s in enumerate(shots):
        for at, name, *g in s.get("sfx", []):
            fx = sounds[name]() if name in sounds else A.sfx(name)
            if fx.ndim == 1:
                fx = np.stack([fx, fx], 1)
            a0 = int((starts[i] + at) * SR)
            k = min(len(fx), len(mix) - a0)
            if k > 0:
                mix[a0:a0 + k] += fx[:k] * (g[0] if g else 0.6)
    mix = mix[: int(total * SR)]
    fo = int(1.5 * SR)
    mix[-fo:] *= np.linspace(1, 0, fo)[:, None]
    mix = mix / max(1e-6, np.abs(mix).max()) * 0.89
    wav = f"{tmp}/mix.wav"
    wavfile.write(wav, SR, mix.astype(np.float32))

    ff = subprocess.Popen(["ffmpeg", "-loglevel", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{W}x{H}", "-r", str(FPS), "-i", "-",
                           "-i", wav, "-c:v", "libx264", "-preset", "slow", "-crf", "18", "-pix_fmt", "yuv420p", "-profile:v", "high",
                           "-c:a", "aac", "-b:a", "192k", "-shortest", "-movflags", "+faststart", out], stdin=subprocess.PIPE)
    cache = {}
    title_i = spec.get("title_over", 0)
    for fi in range(n):
        t = fi / FPS
        i = int(np.searchsorted(starts, t, side="right") - 1)
        if i < len(shots):
            s = shots[i]
            lt = t - starts[i]
            if s["key"] not in cache:
                cache.clear()
                cache[s["key"]] = frames_of(spec["frames"], s["key"])
            fr = cache[s["key"]]
            j = min(len(fr) - 1, int((s.get("in", 0) + lt) * FPS))
            img = Image.open(fr[j]).convert("RGB")
            if img.size != (W, H):
                img = img.resize((W, H), Image.LANCZOS)
            img = img.convert("RGBA")
            if i == title_i:
                dark = Image.new("RGBA", (W, H), (10, 12, 30, int(90 * min(1, lt / 0.3))))
                img = Image.alpha_composite(img, dark)
                img = Image.alpha_composite(img, logo(lt - s.get("title_at", 0.3)))
            if s.get("cap"):
                ca = s.get("cap_at", 0.35)
                img = caption(img, s["cap"], (lt - ca) / 0.25)
            if i > 0 and lt < 1 / FPS and s.get("flash"):
                img = Image.alpha_composite(img, Image.new("RGBA", (W, H), (255, 255, 255, 160)))
        else:
            # End card: the logo again on navy.
            lt = t - starts[-1]
            img = Image.new("RGBA", (W, H), (16, 20, 46, 255))
            img = Image.alpha_composite(img, logo(lt + 0.0, 0.8))
            d = ImageDraw.Draw(img)
            if lt > 1.0:
                a = int(255 * min(1, (lt - 1.0) / 0.4))
                f = font(F_UI, 22)
                txt = "World built by Jack and Kai Mielke"
                bb = d.textbbox((0, 0), txt, font=f)
                d.text(((W - (bb[2] - bb[0])) / 2 - bb[0], H - 90), txt, font=f, fill=(200, 205, 230, a))
            k = min(1, (total - t) / 0.6)
            if k < 1:
                img = Image.alpha_composite(img, Image.new("RGBA", (W, H), (0, 0, 0, int(255 * (1 - k)))))
        ff.stdin.write(img.convert("RGB").tobytes())
        if fi % 120 == 0:
            print(f"frame {fi}/{n}", flush=True)
    ff.stdin.close()
    ff.wait()
    print(f"wrote {out} ({total:.2f} s)")


if __name__ == "__main__":
    main(*sys.argv[1:3])
