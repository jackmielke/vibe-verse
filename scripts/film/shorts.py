"""Cut a short film from world-film shots: crossfades, a title card, captions,
an end card and a synthesised score (vl_audio).

    python3 scripts/film/shorts.py <film.json> <shots dir> <out.mp4>

film.json:
  { "title": "THE DEEP BLUE", "kicker": "a Vibe City nature film",
    "style": "doc" | "board" | "village" | "action",
    "score": "wonder", "amb": "deep" | "rumble" | "wind" | "surf" | null,
    "xfade": 0.8,
    "shots": [ { "key": "deep-01-carrier", "in": 0, "dur": 7.5,
                 "cap": [[0.8, "text"], [4.2, "second line"]], "sfx": [[1.0, "chime"]] } ],
    "end": ["THE DEEP BLUE", "small line"] }
Caption times are seconds from the start of their shot; each caption stays
until the next one or the end of the shot.
"""
import json
import os
import subprocess
import sys

import numpy as np
from scipy.io import wavfile

sys.path.insert(0, os.path.dirname(__file__))
import vl_audio as A  # noqa: E402

FONTS = "/mnt/skills/examples/canvas-design/canvas-fonts"
W, H, FPS = 1280, 544, 24
TITLE = 4.0
END = 5.0

STYLES = {
    # name: (font, size, colour &HBBGGRR, outline, alignment, marginV, italic)
    "doc": ("Instrument Serif", 44, "&H00F2F2F2", 1.2, 2, 34, 1),
    "board": ("JetBrains Mono", 30, "&H0040C8FF", 0.0, 8, 30, 0),
    "village": ("Instrument Serif", 44, "&H00FFFFFF", 2.2, 2, 34, 0),
    "action": ("Big Shoulders", 44, "&H00FFFFFF", 1.5, 2, 34, 0),
}
TITLE_FONT = {"doc": "Instrument Serif", "board": "Big Shoulders", "village": "Italiana", "action": "Big Shoulders"}


def run(cmd):
    r = subprocess.run(cmd, capture_output=True, text=True)
    if r.returncode:
        sys.stderr.write(r.stderr[-3000:])
        raise SystemExit(f"failed: {' '.join(cmd[:6])}")


def ts(t):
    h = int(t // 3600)
    m = int(t % 3600 // 60)
    s = t % 60
    return f"{h}:{m:02d}:{s:05.2f}"


def esc(s):
    return s.replace("\n", "\\N")


def main(spec_path, shots_dir, out):
    spec = json.load(open(spec_path))
    style = spec.get("style", "doc")
    xf = spec.get("xfade", 0.8)
    tmp = f"/tmp/shorts-{os.path.basename(out)}"
    os.makedirs(tmp, exist_ok=True)

    # 1. Pieces: title card, each shot trimmed, end card, all 1280x544@24.
    pieces = []
    tf = TITLE_FONT[style]
    for name, text, sub, dur in (("title", spec["title"], spec.get("kicker", ""), TITLE), ("end", *spec["end"], END)):
        ass = f"{tmp}/{name}.ass"
        big = 92 if style != "doc" else 96
        with open(ass, "w") as f:
            f.write(f"""[Script Info]
PlayResX: {W}
PlayResY: {H}
ScaledBorderAndShadow: yes

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, OutlineColour, BackColour, Bold, Italic, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Big,{tf},{big},&H00FFFFFF,&H00000000,&H00000000,0,0,1,0,0,5,40,40,0,1
Style: Sub,Instrument Serif,30,&H00B8B8B8,&H00000000,&H00000000,0,1,1,0,0,5,40,40,0,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
Dialogue: 0,{ts(0.5)},{ts(dur - 0.4)},Big,,0,0,0,,{{\\fad(700,500)\\pos({W // 2},{H // 2 - 18})\\fsp6}}{esc(text)}
Dialogue: 0,{ts(1.2)},{ts(dur - 0.4)},Sub,,0,0,0,,{{\\fad(700,500)\\pos({W // 2},{H // 2 + 52})}}{esc(sub)}
""")
        p = f"{tmp}/{name}.mp4"
        run(["ffmpeg", "-y", "-f", "lavfi", "-i", f"color=c=black:s={W}x{H}:r={FPS}:d={dur}",
             "-vf", f"ass={ass}:fontsdir={FONTS},format=yuv420p", "-c:v", "libx264", "-crf", "16", "-preset", "fast", p])
        pieces.append((name, p, dur))
    end_piece = pieces.pop()

    for i, s in enumerate(spec["shots"]):
        src = os.path.join(shots_dir, f"{s['key']}.mp4")
        p = f"{tmp}/s{i:02d}.mp4"
        grade = s.get("grade", spec.get("grade", "eq=contrast=1.06:saturation=1.08"))
        run(["ffmpeg", "-y", "-ss", str(s.get("in", 0)), "-i", src, "-t", str(s["dur"]),
             "-vf", f"scale={W}:{H},fps={FPS},{grade},format=yuv420p", "-c:v", "libx264", "-crf", "16", "-preset", "fast", p])
        pieces.append((s["key"], p, s["dur"]))
    pieces.append(end_piece)

    # 2. Crossfade chain. Piece i starts at sum(d[:i]) - i*xf.
    starts, t = [], 0.0
    for k, (_, _, d) in enumerate(pieces):
        starts.append(t)
        t += d - xf
    total = t + xf
    inputs, chain = [], []
    for k, (_, p, _) in enumerate(pieces):
        inputs += ["-i", p]
    prev = "[0:v]settb=1/24[v0]"
    chain.append(prev)
    last = "v0"
    for k in range(1, len(pieces)):
        chain.append(f"[{k}:v]settb=1/24[i{k}]")
        off = starts[k]
        chain.append(f"[{last}][i{k}]xfade=transition=fade:duration={xf}:offset={off:.3f}[v{k}]")
        last = f"v{k}"

    # 3. Captions over the whole timeline.
    font, size, col, outl, align, mv, ital = STYLES[style]
    ass = f"{tmp}/caps.ass"
    lines = []
    for i, s in enumerate(spec["shots"]):
        base = starts[i + 1]
        caps = s.get("cap", [])
        for j, (ct, text) in enumerate(caps):
            a = base + ct
            b = base + (caps[j + 1][0] if j + 1 < len(caps) else s["dur"] - xf - 0.1)
            lines.append(f"Dialogue: 0,{ts(a)},{ts(b)},Cap,,0,0,0,,{{\\fad(350,350)}}{esc(text)}")
    box = "3" if style == "board" else "1"
    back = "&H90000000" if style == "board" else "&H00000000"
    with open(ass, "w") as f:
        f.write(f"""[Script Info]
PlayResX: {W}
PlayResY: {H}
WrapStyle: 0
ScaledBorderAndShadow: yes

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, OutlineColour, BackColour, Bold, Italic, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Cap,{font},{size},{col},&H00101010,{back},0,{ital},{box},{outl if style != 'board' else 8},{0 if style == 'board' else 1.2},{align},120,120,{mv},1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
""" + "\n".join(lines) + "\n")
    chain.append(f"[{last}]ass={ass}:fontsdir={FONTS},format=yuv420p[vout]")

    # 4. Sound: score, ambience, effects.
    SR = A.SR
    n = int(total * SR) + 1
    mix = np.zeros((n, 2), np.float32)
    sc = A.score(spec.get("score", "wonder"), int(np.ceil(total)) + 1, spec.get("seed", 3))
    mix[: min(n, len(sc))] += sc[:n] * spec.get("score_gain", 0.55)
    amb = spec.get("amb")
    if amb:
        rng = np.random.default_rng(5)
        tt = np.arange(n) / SR
        if amb == "deep":
            x = A.lp(A.pink(rng, total + 1)[:n], 300) * 0.5
            x *= 0.7 + 0.3 * np.sin(2 * np.pi * tt / 9.0)
            bub = np.zeros(n)
            for _ in range(int(total * 1.5)):
                at = int(rng.uniform(0, total - 0.3) * SR)
                d = int(0.08 * SR)
                f0 = rng.uniform(500, 1400)
                k = np.arange(d) / SR
                bub[at:at + d] += np.sin(2 * np.pi * np.cumsum(f0 * (1 + k * 6)) / SR) * np.exp(-k * 40) * rng.uniform(0.05, 0.18)
            x = x + bub
        elif amb == "rumble":
            x = A.lp(A.pink(rng, total + 1)[:n], 160) * 0.6
            x *= 0.6 + 0.4 * np.sin(2 * np.pi * tt / 13.0) ** 2
        elif amb == "wind":
            x = A.bp(A.pink(rng, total + 1)[:n], 200, 1800) * 0.35
            x *= 0.5 + 0.5 * np.sin(2 * np.pi * tt / 6.0 + np.sin(tt / 3)) ** 2
        else:  # surf
            p = A.pink(rng, total + 1)[:n]
            x = A.lp(p, 1400) * (0.35 + 0.65 * (0.5 + 0.5 * np.sin(2 * np.pi * tt / 7.5)) ** 3) * 0.4
        x = x / (np.abs(x).max() + 1e-6) * spec.get("amb_gain", 0.18)
        mix[:, 0] += x
        mix[:, 1] += np.roll(x, 400)
    for i, s in enumerate(spec["shots"]):
        for at, name, *g in s.get("sfx", []):
            fx = sound(name)
            if fx.ndim == 1:
                fx = np.stack([fx, fx], 1)
            a0 = int((starts[i + 1] + at) * SR)
            m = min(len(fx), n - a0)
            if m > 0:
                mix[a0:a0 + m] += fx[:m] * (g[0] if g else 0.5)
    # fade in/out
    fi, fo = int(1.0 * SR), int(2.5 * SR)
    mix[:fi] *= np.linspace(0, 1, fi)[:, None]
    mix[-fo:] *= np.linspace(1, 0, fo)[:, None]
    mix = mix / max(1e-6, np.abs(mix).max()) * 0.89
    wav = f"{tmp}/mix.wav"
    wavfile.write(wav, SR, mix.astype(np.float32))

    run(["ffmpeg", "-y", *inputs, "-i", wav, "-filter_complex", ";".join(chain),
         "-map", "[vout]", "-map", f"{len(pieces)}:a", "-c:v", "libx264", "-preset", "slow", "-crf", "19",
         "-profile:v", "high", "-c:a", "aac", "-b:a", "192k", "-t", f"{total:.3f}", "-movflags", "+faststart", out])
    print(f"wrote {out} ({total:.1f} s)")


def sound(name):
    SR = A.SR
    rng = np.random.default_rng(hash(name) % 997)
    if name == "chime":  # village PA ding-dong
        x = np.zeros(int(1.6 * SR))
        for k, m in enumerate([76, 72]):
            b = A.bell(A.midi(m), 1.2, 1.4, 0.6)
            at = int(k * 0.42 * SR)
            x[at:at + len(b)] += b[: len(x) - at]
        return A.reverb(np.stack([x, x], 1), 0.4)
    if name == "whoosh":
        sec = 1.4
        tt = np.arange(int(sec * SR)) / SR
        x = A.bp(A.noise(rng, sec), 300, 2500) * np.sin(np.pi * tt / sec) ** 2
        return np.stack([x, np.roll(x, 600)], 1) * 0.8
    if name == "train":
        sec = 6.0
        tt = np.arange(int(sec * SR)) / SR
        x = A.lp(A.pink(rng, sec), 220) * np.sin(np.pi * tt / sec) ** 1.5
        clack = np.zeros_like(x)
        for k in range(int(sec / 0.32)):
            at = int(k * 0.32 * SR)
            c = A.bp(A.noise(rng, 0.05), 400, 3000) * np.exp(-np.arange(int(0.05 * SR)) / SR * 60)
            clack[at:at + len(c)] += c[: len(x) - at] * (0.6 if k % 2 else 1.0)
        x = x / (np.abs(x).max() + 1e-6) + clack * np.sin(np.pi * tt / sec) * 0.3
        return np.stack([x, x], 1) * 0.6
    if name == "ghost":
        sec = 3.0
        tt = np.arange(int(sec * SR)) / SR
        x = np.sin(2 * np.pi * (220 + 40 * np.sin(2 * np.pi * 0.7 * tt)) * tt) * 0.3 + np.sin(2 * np.pi * 331 * tt) * 0.15
        x *= np.sin(np.pi * tt / sec) ** 2
        return A.reverb(np.stack([x, x], 1), 0.6)
    if name == "roar":
        sec = 2.2
        tt = np.arange(int(sec * SR)) / SR
        f = 70 + 30 * np.sin(2 * np.pi * 3 * tt)
        x = A.saw(f, tt) * 0.5 + A.bp(A.noise(rng, sec), 200, 1200) * 0.8
        x = A.lp(x, 900) * np.minimum(1, tt * 8) * np.exp(-tt * 1.1)
        return A.reverb(np.stack([x, x], 1), 0.4)
    if name == "jet":
        sec = 3.5
        tt = np.arange(int(sec * SR)) / SR
        x = A.bp(A.noise(rng, sec), 400, 5000) * np.exp(-((tt - 1.6) ** 2) * 2.5)
        return np.stack([x, np.roll(x, 1500)], 1) * 0.9
    if name == "bell":
        b = A.bell(A.midi(55), 4.0, 2.5, 0.8)
        return A.reverb(np.stack([b, b], 1), 0.5)
    if name == "sonar":
        b = A.bell(A.midi(81), 3.0, 1.5, 0.3)
        return A.reverb(np.stack([b, b], 1), 0.7)
    return A.sfx(name)


if __name__ == "__main__":
    main(*sys.argv[1:4])
