"""Vibe Life voices: every character gets a home pitch, a range and a mood per line.

    python3 scripts/film/vo.py <lines.json> <outdir>          # one wav per line
    python3 scripts/film/vo.py --audition <outdir>             # every character x every mood

Free and local: Kokoro (kokoro-onnx, model files from the thewh1teagle/kokoro-onnx
GitHub release model-files-v1.0, in $KOKORO_DIR, default /tmp/kokoro).

Why it is built like this: the first episodes gave each character ONE voice,
one speed and one pitch for every line, so a shout and a whisper sounded the
same. Here a line is rendered phrase by phrase, each phrase moved inside the
character's range by its mood plus a small drift, questions lift at the end,
and every character is a blend of two Kokoro voices nobody else uses. The
Grand Inspector and the Penguin Legion are flat on purpose: the villains are
the only voices that never move.
"""
import json, os, re, subprocess, sys, random
import numpy as np
import soundfile as sf
from kokoro_onnx import Kokoro

KD = os.environ.get("KOKORO_DIR", "/tmp/kokoro")
k = Kokoro(f"{KD}/kokoro-v1.0.onnx", f"{KD}/voices-v1.0.bin")

# who: blend, home semitones, (lo, hi) range, speed, formant ("keep" sounds like a real
# person at another pitch; "shift" sounds like a cartoon), extra ffmpeg filter
V = {
    # British, light and quick, with a little metal on it: closer to the real robot's voice.
    "vibey":     dict(blend={"bm_fable": .45, "bf_emma": .35, "bm_daniel": .2}, home=3, rng=(1, 7), speed=1.04, formant="keep",
                      fx="flanger=delay=0.6:depth=0.6:regen=-20:width=35:speed=0.25,aecho=0.6:0.5:7:0.22,highpass=f=110"),
    "pip":       dict(blend={"af_sky": .7, "af_nicole": .3}, home=5, rng=(3, 8), speed=1.12, formant="shift"),
    "scrap":     dict(blend={"am_fenrir": .7, "bm_george": .3}, home=-3, rng=(-5, -1), speed=0.92, formant="keep"),
    "toadstool": dict(blend={"af_bella": .5, "am_puck": .5}, home=4, rng=(2, 7), speed=1.18, formant="shift"),
    "cow":       dict(blend={"am_onyx": 1}, home=-5, rng=(-6, -3), speed=0.8, formant="keep"),
    "pug":       dict(blend={"am_echo": .6, "am_eric": .4}, home=1, rng=(-1, 4), speed=1.08, formant="shift"),
    "wizard":    dict(blend={"bm_fable": .6, "bm_lewis": .4}, home=-2, rng=(-4, 2), speed=0.9, formant="keep"),
    "bones":     dict(blend={"bm_daniel": 1}, home=-1, rng=(-3, 2), speed=1.0, formant="keep", fx="aecho=0.7:0.6:60:0.35,lowpass=f=3200"),
    "dusty":     dict(blend={"am_michael": .5, "am_adam": .5}, home=-2, rng=(-3, 0), speed=0.88, formant="keep"),
    "chief":     dict(blend={"af_kore": 1}, home=0, rng=(-1, 2), speed=1.0, formant="keep"),
    "mort":      dict(blend={"bm_fable": 1}, home=0, rng=(-2, 5), speed=1.0, formant="keep"),
    "inspector": dict(blend={"bm_george": .6, "am_onyx": .4}, home=-4, rng=(-4, -3), speed=0.95, formant="keep", flat=True),
    "legion":    dict(blend={"am_liam": 1}, home=3, rng=(3, 3), speed=1.05, formant="shift", flat=True, chorus=True),
    "frostbeak": dict(blend={"am_adam": .6, "am_eric": .4}, home=0, rng=(-1, 2), speed=1.08, formant="shift"),
    "shimmer":   dict(blend={"bf_isabella": .7, "af_river": .3}, home=0, rng=(-1, 2), speed=0.95, formant="keep"),
    "cinder":    dict(blend={"am_eric": .5, "am_santa": .5}, home=-2, rng=(-3, 0), speed=0.92, formant="keep"),
    "ovoid":     dict(blend={"af_jessica": .5, "af_sky": .5}, home=4, rng=(3, 7), speed=1.0, formant="shift"),
    "narrator":  dict(blend={"bm_lewis": 1}, home=0, rng=(-1, 1), speed=0.9, formant="keep"),
}
# mood: semitones from home (scaled to the range), speed factor, gain dB, phrase drift
M = {
    "calm":     dict(st=0.0, sp=1.0, db=0, drift=0.5),
    "excited":  dict(st=2.5, sp=1.1, db=1.5, drift=0.9),
    "shout":    dict(st=3.5, sp=1.04, db=3, drift=0.7),
    "question": dict(st=0.8, sp=1.0, db=0, drift=0.5, lift=1.8),
    "scared":   dict(st=3.0, sp=1.16, db=0, drift=1.2),
    "sad":      dict(st=-2.0, sp=0.86, db=-2, drift=0.3),
    "whisper":  dict(st=-1.0, sp=0.9, db=-7, drift=0.3, hush=True),
}


def style(blend):
    return sum(k.get_voice_style(n) * w for n, w in blend.items()).astype(np.float32)


STYLES = {}


def phrases(text):
    # Split after , . ! ? ... keeping the mark with its phrase.
    parts = [p.strip() for p in re.split(r"(?<=[,.!?…])\s+", text) if p.strip()]
    return parts or [text]


def shift(wav, sr, st, formant, out):
    raw = out + ".raw.wav"
    sf.write(raw, wav, sr)
    f = f"rubberband=pitch={2 ** (st / 12):.5f}:formant={'preserved' if formant == 'keep' else 'shifted'}:transients=smooth"
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", raw, "-af", f, "-ar", "24000", out], check=True)
    os.remove(raw)
    y, _ = sf.read(out, dtype="float32")
    return y


def render(who, mood, text, out, seed=0):
    v = V[who]
    m = M.get(mood, M["calm"])
    if who not in STYLES:
        STYLES[who] = style(v["blend"])
    lo, hi = v["rng"]
    flat = v.get("flat")
    rnd = random.Random(f"{who}:{text}:{seed}")
    base = v["home"] + (0 if flat else m["st"])
    ps = phrases(text)
    lang = "en-gb" if all(n.startswith("b") for n in v["blend"]) else "en-us"
    chunks = []
    for i, p in enumerate(ps):
        wav, sr = k.create(p, voice=STYLES[who], speed=v["speed"] * (1 if flat else m["sp"]), lang=lang)
        st = base
        if not flat:
            st += rnd.uniform(-m["drift"], m["drift"])
            if m.get("lift") and i == len(ps) - 1:
                st += m["lift"]
            # A long line falls a little toward its end, like speech does.
            st -= 0.4 * i / max(1, len(ps) - 1) if len(ps) > 1 and not m.get("lift") else 0
        st = min(hi + (1.5 if mood in ("shout", "scared") else 0), max(lo, st))
        chunks.append(shift(wav, sr, st, v["formant"], f"{out}.{i}.wav"))
        os.remove(f"{out}.{i}.wav")
        gap = 0.16 if p[-1:] in ",;" else 0.28
        if i < len(ps) - 1:
            chunks.append(np.zeros(int(24000 * gap), dtype=np.float32))
    y = np.concatenate(chunks)
    tmp = out + ".mix.wav"
    sf.write(tmp, y, 24000)
    fx = [f"volume={m['db'] if not flat else 0}dB"]
    if m.get("hush") and not flat:
        fx.append("highpass=f=180,lowpass=f=5200")
    if v.get("fx"):
        fx.append(v["fx"])
    if who == "inspector" and mood == "shout":
        # Over the Bureau's loudspeakers: band-limited, with the sea throwing it back.
        fx.append("highpass=f=320,lowpass=f=3400,acompressor=threshold=0.1:ratio=6,aecho=0.8:0.7:180|420:0.35|0.22")
    if v.get("chorus"):
        # Three inspectors in unison, a hair apart.
        fx.append("asplit=3[a][b][c];[b]adelay=28,rubberband=pitch=1.03[b2];[c]adelay=55,rubberband=pitch=0.97[c2];[a][b2][c2]amix=inputs=3:normalize=0")
    fx.append("loudnorm=I=-17:TP=-1.5")
    filt = ",".join(fx) if not v.get("chorus") else fx[0] + "," + fx[-2] + "," + fx[-1]
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", tmp, "-filter_complex" if v.get("chorus") else "-af", filt, "-ar", "44100", out], check=True)
    os.remove(tmp)
    return out


if __name__ == "__main__":
    if sys.argv[1] == "--audition":
        od = sys.argv[2]
        os.makedirs(od, exist_ok=True)
        LINE = {"calm": "I think we can build it right here.", "excited": "We did it! It actually works!", "shout": "Look out! It's coming this way!",
                "question": "Wait, who left this here?", "scared": "Oh no, oh no, the ice is cracking!", "sad": "It's gone. All of it.", "whisper": "Shh. Something is watching us."}
        for who in sys.argv[3:] or V:
            for mood, text in LINE.items():
                print(render(who, mood, text, f"{od}/{who}-{mood}.wav"))
        sys.exit()
    eps = json.load(open(sys.argv[1]))
    od = sys.argv[2]
    os.makedirs(od, exist_ok=True)
    for cut in eps:
        for i, l in enumerate(cut["lines"]):
            f = f"{od}/{cut['id']}-{i:02d}-{l['who']}.wav"
            render(l["who"], l["mood"], l["text"], f)
            print(f)
