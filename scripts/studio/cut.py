"""The studio's cutter: frames, voices, music and subtitles in, a finished film out.

    python3 scripts/studio/cut.py <film.json> <frames dir> <media dir> <out.mp4>

  <film.json>   npx vite-node scripts/studio/dump.mts <film> > film.json
  <frames dir>  what scripts/studio/shoot.mjs wrote: <scene id>/00001.jpg ...
  <media dir>   the voice files named as the dump lists them (<scene>-<line>.mp3),
                plus the music file if the film names one
  env PREVIEW=1 uses scout stills (or black) where a scene has no frames yet,
                so the edit, the subtitles and the mix can be checked before filming.

Everything that decides how it looks comes from the film and the bible (show
frame, fonts, grade per scene, subtitle style, duck level, credit). The order:

  1. Timeline. A title card, each scene (trimmed, graded, letterboxed when the
     show is scope), joined by a cut or a dissolve, and an end card.
  2. Subtitles. One per line, timed to the VOICE FILE when there is one (the
     words, not the script's guess), speaker name above it in their colour
     when the show uses names. Burned in with libass using the bundled fonts.
  3. Sound. The music bed (a file, or a synthesised cue from vl_audio.py),
     ambience, every voice at its line's moment, sound effects. The music is
     ducked under the voices by the show's duckDb with a smooth envelope, then
     the whole mix is loudness-normalised to -16 LUFS for phones and X.

It prints the timeline and warns when a voice runs into the next line, which
is the one timing mistake a script cannot see.
"""
import json
import os
import subprocess
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFont
from scipy.io import wavfile

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "..", "film"))
import vl_audio as A  # noqa: E402

FONTS = os.path.join(HERE, "fonts")
FONT_FILES = {
    "Fredoka SemiBold": "Fredoka-SemiBold.ttf", "Fredoka Medium": "Fredoka-Medium.ttf",
    "Oxanium SemiBold": "Oxanium-SemiBold.ttf", "Cinzel Bold": "Cinzel-Bold.ttf",
    "Instrument Serif": "InstrumentSerif-Regular.ttf", "Big Shoulders": "BigShoulders-Bold.ttf",
    "JetBrains Mono": "JetBrainsMono-Regular.ttf",
}
OW, OH = 1280, 720  # every film is delivered 16:9; scope shows get bars
TITLE, END = 3.5, 4.5
SR = A.SR


def run(cmd):
    r = subprocess.run(cmd, capture_output=True, text=True)
    if r.returncode:
        sys.stderr.write(r.stderr[-3000:])
        raise SystemExit(f"failed: {' '.join(cmd[:8])}")
    return r


def font(name, size, _weight=None):
    return ImageFont.truetype(os.path.join(FONTS, FONT_FILES[name]), size)


def probe(path):
    r = run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", path])
    return float(r.stdout.strip())


def decode(path):
    """Any audio file to float32 stereo at SR."""
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", path, "-f", "f32le", "-ac", "2", "-ar", str(SR), "-"], capture_output=True, check=True).stdout
    return np.frombuffer(raw, np.float32).reshape(-1, 2).copy()


def card(path, lines, show):
    """A black card with centred lines: [(text, font, size, colour, weight)]."""
    im = Image.new("RGB", (OW, OH), (0, 0, 0))
    d = ImageDraw.Draw(im)
    fonts = [font(f, s, w) for _, f, s, _, w in lines]
    hs = [d.textbbox((0, 0), t, font=fo)[3] for (t, *_), fo in zip(lines, fonts)]
    y = (OH - sum(hs) - 22 * (len(lines) - 1)) / 2
    for (t, _, _, col, _), fo, h in zip(lines, fonts, hs):
        w = d.textlength(t, font=fo)
        d.text(((OW - w) / 2, y), t, font=fo, fill=col)
        y += h + 22
    im.save(path)


def ass_time(t):
    t = max(0, t)
    return f"{int(t // 3600)}:{int(t % 3600 // 60):02d}:{t % 60:05.2f}"


def ass_colour(hexs):
    h = hexs.lstrip("#")
    return f"&H00{h[4:6]}{h[2:4]}{h[0:2]}".upper()


def main(film_path, frames, media, out):
    film = json.load(open(film_path))
    show = film["show"]
    fps = show["fps"]
    fw, fh = show["frame"]
    preview = os.environ.get("PREVIEW") == "1"
    tmp = os.environ.get("TMP_DIR", f"/tmp/studio-cut/{film['id']}")
    os.makedirs(tmp, exist_ok=True)
    tf = show["titleFont"]

    # ---- 1. Pieces ------------------------------------------------------------------
    card(f"{tmp}/title.png", [(film["title"], tf, 88, (255, 255, 255), 600)] + ([(film["kicker"], tf, 30, (200, 200, 200), 400)] if film["kicker"] else []), show)
    card(f"{tmp}/end.png", [(e, tf, 64, (255, 255, 255), 600) for e in film["end"]] + [(show["credit"], tf, 26, (190, 190, 190), 400)], show)
    pieces = []  # (file, seconds, join-out)
    pad = f"pad={OW}:{OH}:(ow-iw)/2:(oh-ih)/2:black" if show["bars"] else f"scale={OW}:{OH}"
    for name, sec in (("title", TITLE), ("end", END)):
        run(["ffmpeg", "-y", "-v", "error", "-loop", "1", "-framerate", str(fps), "-i", f"{tmp}/{name}.png", "-t", str(sec),
             "-vf", "fade=in:0:d=0.8,fade=out:st=%.2f:d=0.8,format=yuv420p" % (sec - 0.8), "-c:v", "libx264", "-crf", "16", "-preset", "fast", f"{tmp}/{name}.mp4"])
    pieces.append((f"{tmp}/title.mp4", TITLE, "cut"))
    scene_at = {}
    for sc in film["scenes"]:
        d = os.path.join(frames, sc["id"])
        fr = sorted(f for f in os.listdir(d) if f[:5].isdigit()) if os.path.isdir(d) else []
        t0, t1 = sc["trim"]
        dur = sc["dur"] - t0 - t1
        o = f"{tmp}/{sc['id']}.mp4"
        vf = f"{sc['grade']},scale={fw}:{fh}:flags=lanczos,{pad},format=yuv420p"
        if fr:
            n = len(fr)
            dur = min(dur, n / fps - t0)
            run(["ffmpeg", "-y", "-v", "error", "-framerate", str(fps), "-i", f"{d}/%05d.jpg",
                 "-vf", f"trim=start={t0}:duration={dur},setpts=PTS-STARTPTS,{vf}", "-r", str(fps), "-c:v", "libx264", "-crf", "15", "-preset", "fast", o])
        elif preview:
            stills = sorted(f for f in os.listdir(d) if f.startswith("still")) if os.path.isdir(d) else []
            src = ["-loop", "1", "-framerate", str(fps), "-i", f"{d}/{stills[0]}"] if stills else ["-f", "lavfi", "-i", f"color=black:s={fw}x{fh}:r={fps}"]
            run(["ffmpeg", "-y", "-v", "error", *src, "-t", str(dur), "-vf", vf, "-r", str(fps), "-c:v", "libx264", "-crf", "20", "-preset", "fast", o])
        else:
            raise SystemExit(f"no frames for {sc['id']} in {d} (PREVIEW=1 to cut without them)")
        pieces.append((o, dur, sc["out"]))
    pieces.append((f"{tmp}/end.mp4", END, "cut"))

    # Start time of every piece on the timeline; a dissolve overlaps the next piece.
    starts, t = [], 0.0
    for i, (_, sec, join) in enumerate(pieces):
        starts.append(t)
        t += sec - (join if isinstance(join, (int, float)) and i < len(pieces) - 1 else 0)
    total = t
    for sc, st in zip(film["scenes"], starts[1:-1]):
        scene_at[sc["id"]] = st - sc["trim"][0]

    # ---- 2. Voices and subtitles ---------------------------------------------------------
    events = []  # (start, end, line)
    for sc in film["scenes"]:
        for ln in sc["lines"]:
            path = os.path.join(media, ln["file"])
            vlen = probe(path) if os.path.exists(path) else None
            if ln["voice"] and vlen is None:
                print(f"  !! no voice file {ln['file']}: captioned only")
            s = scene_at[sc["id"]] + ln["at"]
            events.append((s, s + max(vlen or 0, ln["dur"] if not vlen else 0) + 0.25, ln, path if vlen else None, vlen))
    events.sort(key=lambda e: e[0])
    for a, b in zip(events, events[1:]):
        if a[4] and a[0] + a[4] > b[0] + 0.05:
            print(f"  !! {a[2]['file']} runs {a[0] + a[4] - b[0]:.2f}s into the next line: move the next line later")

    sub_font = show["subFont"]
    picture_bottom = (OH + fh) / 2 if show["bars"] else OH
    # Scope films put the subtitles in the bottom bar, off the picture.
    margin_v = 14 if show["bars"] else 40
    ass = [
        "[Script Info]", f"PlayResX: {OW}", f"PlayResY: {OH}", "ScaledBorderAndShadow: yes", "WrapStyle: 0", "",
        "[V4+ Styles]",
        "Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding",
        f"Style: Line,{sub_font},{34 if show["bars"] else 38},&H00FFFFFF,&H00FFFFFF,&H00000000,&H80000000,0,0,0,0,100,100,0.5,0,1,2.2,1.2,2,70,70,{margin_v},1",
        "", "[Events]", "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text",
    ]
    for s, e, ln, _, _ in events:
        text = ln["text"].replace("\n", "\\N")
        if show["names"] and ln["name"]:
            text = f"{{\\fs21\\c{ass_colour(ln['color'])}\\b1}}{ln['name'].upper()}{{\\r}}\\N{text}"
        ass.append(f"Dialogue: 0,{ass_time(s)},{ass_time(e)},Line,,0,0,0,,{{\\fad(120,160)}}{text}")
    open(f"{tmp}/subs.ass", "w").write("\n".join(ass) + "\n")

    # ---- 3. Picture: join, then burn subtitles --------------------------------------------
    inputs, chain, last = [], [], None
    for i, (f, sec, join) in enumerate(pieces):
        inputs += ["-i", f]
        chain.append(f"[{i}:v]settb=1/{fps},fps={fps},format=yuv420p[p{i}]")
    last = "p0"
    for i in range(1, len(pieces)):
        prev_join = pieces[i - 1][2]
        acc_len = starts[i]
        lbl = f"x{i}"
        if isinstance(prev_join, (int, float)):
            chain.append(f"[{last}][p{i}]xfade=transition=fade:duration={prev_join}:offset={acc_len:.4f},settb=1/{fps}[{lbl}]")
        else:
            chain.append(f"[{last}][p{i}]concat=n=2:v=1:a=0,settb=1/{fps}[{lbl}]")
        last = lbl
    chain.append(f"[{last}]ass={tmp}/subs.ass:fontsdir={FONTS},format=yuv420p[vout]")

    # ---- 4. Sound ----------------------------------------------------------------------
    n = int(total * SR) + SR
    music = np.zeros((n, 2), np.float32)
    m = film.get("music")
    if m:
        if m["src"].startswith("synth:"):
            x = A.score(m["src"][6:], int(np.ceil(total)) + 2, 3)
        else:
            x = decode(os.path.join(media, m["src"]))[int(m.get("from", 0) * SR):]
        k = min(n, len(x))
        music[:k] = x[:k] * m.get("gain", 0.5)
    voice = np.zeros((n, 2), np.float32)
    for s, _, ln, path, _ in events:
        if not path:
            continue
        x = decode(path)
        a0 = int(s * SR)
        k = min(len(x), n - a0)
        voice[a0:a0 + k] += x[:k] * 0.95
    fx = np.zeros((n, 2), np.float32)
    amb = film.get("amb")
    if amb:
        rng = np.random.default_rng(5)
        tt = np.arange(n) / SR
        p = A.pink(rng, n / SR + 1)[:n]
        if amb["name"] == "wind":
            x = A.bp(p, 200, 1800) * (0.5 + 0.5 * np.sin(2 * np.pi * tt / 6.0 + np.sin(tt / 3)) ** 2)
        elif amb["name"] == "deep":
            x = A.lp(p, 300) * (0.7 + 0.3 * np.sin(2 * np.pi * tt / 9.0))
        elif amb["name"] == "rumble":
            x = A.lp(p, 160) * (0.6 + 0.4 * np.sin(2 * np.pi * tt / 13.0) ** 2)
        else:  # surf
            x = A.lp(p, 1400) * (0.35 + 0.65 * (0.5 + 0.5 * np.sin(2 * np.pi * tt / 7.5)) ** 3)
        x = x / (np.abs(x).max() + 1e-6) * amb.get("gain", 0.2)
        fx[:, 0] += x
        fx[:, 1] += np.roll(x, 400)
    for sc in film["scenes"]:
        for at, name, *g in sc["sfx"]:
            s = A.sfx(name)
            if s.ndim == 1:
                s = np.stack([s, s], 1)
            a0 = int((scene_at[sc["id"]] + at) * SR)
            k = min(len(s), n - a0)
            if k > 0:
                fx[a0:a0 + k] += s[:k] * (g[0] if g else 0.5)
    # Duck the music under the voices: an envelope that rises in 60 ms and lets go over 500 ms.
    env = np.abs(voice).max(1)
    hop = SR // 100
    blocks = env[: len(env) // hop * hop].reshape(-1, hop).max(1) > 0.02
    g = np.zeros(len(blocks))
    cur = 0.0
    for i, on in enumerate(blocks):
        cur = min(1.0, cur + 1 / 6) if on else max(0.0, cur - 1 / 50)
        g[i] = cur
    duck = 10 ** (-show["duckDb"] / 20)
    gain = 1 - (1 - duck) * np.repeat(g, hop)
    gain = np.concatenate([gain, np.full(n - len(gain), gain[-1] if len(gain) else 1)])
    mix = music * gain[:, None] + voice + fx
    fi, fo = int(1.0 * SR), int(2.5 * SR)
    end = int(total * SR)
    mix[:fi] *= np.linspace(0, 1, fi)[:, None]
    mix[end - fo:end] *= np.linspace(1, 0, fo)[:, None]
    mix[end:] = 0
    mix = mix / max(1e-6, np.abs(mix).max()) * 0.9
    wavfile.write(f"{tmp}/mix.wav", SR, mix[:end].astype(np.float32))

    # ---- 5. Out --------------------------------------------------------------------------
    run(["ffmpeg", "-y", "-v", "error", *inputs, "-i", f"{tmp}/mix.wav", "-filter_complex", ";".join(chain),
         "-map", "[vout]", "-map", f"{len(pieces)}:a", "-af", "loudnorm=I=-16:TP=-1.5:LRA=11",
         "-c:v", "libx264", "-crf", "19", "-preset", "slow", "-profile:v", "high", "-pix_fmt", "yuv420p",
         "-c:a", "aac", "-b:a", "192k", "-ar", "48000", "-movflags", "+faststart", "-t", f"{total:.3f}", out])
    print(f"timeline ({total:.1f}s):")
    for (f, sec, join), st in zip(pieces, starts):
        print(f"  {st:6.2f}  {os.path.basename(f):24s} {sec:5.2f}s  then {join}")
    print(f"wrote {out} ({os.path.getsize(out) // 1024} KB)")


if __name__ == "__main__":
    if len(sys.argv) != 5:
        print(__doc__)
        sys.exit(1)
    main(*sys.argv[1:])
