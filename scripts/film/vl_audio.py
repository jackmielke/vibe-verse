"""Vibe Life's score and sound effects, synthesised from nothing (numpy + scipy).

    score(name, seconds, seed) -> stereo float32 at SR
    sfx(name, seed)            -> stereo float32 at SR

Every cue is built from a few honest pieces: detuned saw pads through a
lowpass, sine bells with long tails, filtered noise for air and surf, a
kick and a snare made of a falling sine and a burst. A short convolution
reverb glues it together. Nothing here is sampled.
"""
import numpy as np
from scipy.signal import butter, sosfilt, fftconvolve

SR = 44100


def t_(sec):
    return np.arange(int(sec * SR)) / SR


def lp(x, f, order=2):
    return sosfilt(butter(order, min(f, SR / 2 - 100), "low", fs=SR, output="sos"), x)


def hp(x, f, order=2):
    return sosfilt(butter(order, f, "high", fs=SR, output="sos"), x)


def bp(x, lo, hi, order=2):
    return sosfilt(butter(order, [lo, hi], "band", fs=SR, output="sos"), x)


def midi(n):
    return 440.0 * 2 ** ((n - 69) / 12)


def saw(f, t, detune=0.0):
    out = np.zeros_like(t)
    for d in (-detune, 0, detune):
        ph = (t * f * (1 + d)) % 1.0
        out += 2 * ph - 1
    return out / 3


def env(n, a, r, sus=1.0):
    e = np.ones(n) * sus
    na, nr = int(a * SR), int(r * SR)
    if na:
        e[:na] = np.linspace(0, sus, na)
    if nr:
        e[-nr:] *= np.linspace(1, 0, nr)
    return e


def bell(f, sec, decay=1.6, bright=1.0):
    t = t_(sec)
    x = np.sin(2 * np.pi * f * t) + 0.35 * bright * np.sin(2 * np.pi * f * 2.76 * t) * np.exp(-t * 4) + 0.2 * np.sin(2 * np.pi * f * 5.4 * t) * np.exp(-t * 9)
    return x * np.exp(-t / decay) * env(len(t), 0.004, 0.05)


def pluck(f, sec=0.6, bright=3000):
    t = t_(sec)
    x = saw(f, t, 0.003) * np.exp(-t * 7)
    return lp(x, bright) * env(len(t), 0.002, 0.03)


def kick(sec=0.5):
    t = t_(sec)
    f = 45 + 90 * np.exp(-t * 30)
    return np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t * 7)


def snare(rng, sec=0.3):
    t = t_(sec)
    return (bp(rng.standard_normal(len(t)), 1200, 7000) * 0.7 + np.sin(2 * np.pi * 190 * t) * 0.4) * np.exp(-t * 16)


def noise(rng, sec):
    return rng.standard_normal(int(sec * SR))


def pink(rng, sec):
    w = noise(rng, sec)
    b = lp(w, 400) * 3 + lp(w, 2000) + w * 0.2
    return b / (np.abs(b).max() + 1e-9)


def pad(notes, sec, cutoff=1400, detune=0.004, attack=1.5):
    t = t_(sec)
    x = sum(saw(midi(n), t, detune) for n in notes) / max(1, len(notes))
    wob = 1 + 0.15 * np.sin(2 * np.pi * 0.11 * t)
    x = lp(x * wob, cutoff, 2)
    return x * env(len(t), attack, min(2.0, sec / 3))


def place(buf, x, at, gain=1.0, pan=0.0):
    i = int(at * SR)
    if i >= len(buf):
        return
    n = min(len(x), len(buf) - i)
    l, r = np.cos((pan + 1) * np.pi / 4), np.sin((pan + 1) * np.pi / 4)
    buf[i:i + n, 0] += x[:n] * gain * l * 1.41
    buf[i:i + n, 1] += x[:n] * gain * r * 1.41


_IR = None


def reverb(st, wet=0.25, length=2.6):
    global _IR
    if _IR is None:
        rng = np.random.default_rng(7)
        t = t_(length)
        _IR = [lp(rng.standard_normal(len(t)), 6000) * np.exp(-t * 2.6) for _ in range(2)]
        _IR = [ir / np.sqrt((ir ** 2).sum()) for ir in _IR]
    out = st.copy()
    for c in range(2):
        out[:, c] = st[:, c] * (1 - wet) + fftconvolve(st[:, c], _IR[c])[: len(st)] * wet * 2.2
    return out


def norm(st, peak=0.9):
    m = np.abs(st).max()
    return (st / m * peak).astype(np.float32) if m > 0 else st.astype(np.float32)


def stereo(n):
    return np.zeros((int(n), 2))


# ---- The score -----------------------------------------------------------------

PROG = {
    "major": [[48, 55, 64, 67], [45, 52, 60, 64], [41, 48, 57, 64], [43, 50, 59, 62]],  # C Am F G
    "wonder": [[48, 55, 62, 64, 67], [44, 51, 60, 63, 67], [41, 48, 57, 60, 64], [43, 50, 55, 59, 62]],  # Cadd9 Ab F G
    "minor": [[45, 52, 57, 60], [41, 48, 53, 57], [43, 50, 55, 59], [40, 47, 52, 55]],  # Am F G Em
    "dread": [[38, 45, 50, 53], [39, 46, 51, 54], [36, 43, 48, 51], [38, 45, 50, 52]],
    "home": [[43, 50, 59, 62], [40, 47, 55, 59], [36, 43, 52, 55], [38, 45, 54, 57]],  # G Em C D
}


def score(name, sec, seed=0):
    rng = np.random.default_rng(seed + hash(name) % 1000)
    buf = stereo(sec * SR + 1)
    bars = lambda bar: range(int(np.ceil(sec / bar)))

    if name in ("wonder", "home", "memory"):
        prog = PROG["home" if name == "home" else "wonder"]
        bar = 4.0
        for i in bars(bar):
            ch = prog[i % len(prog)]
            place(buf, pad(ch, bar + 2, 1100 if name != "memory" else 800, attack=1.2), i * bar, 0.22)
            arp = ch[1:] + [ch[1] + 12]
            for k in range(8):
                n = arp[(k * 3 + i) % len(arp)] + 12
                b = bell(midi(n), 2.4, 1.2, 0.8 if name != "memory" else 0.4)
                if name == "memory":
                    b = b * (1 + 0.004 * np.sin(2 * np.pi * 5 * t_(len(b) / SR)))
                place(buf, b, i * bar + k * bar / 8, 0.12 if name != "memory" else 0.16, pan=np.sin(k) * 0.5)
        if name == "memory":
            hiss = hp(noise(rng, sec), 3000) * 0.012
            buf[: len(hiss), 0] += hiss
            buf[: len(hiss), 1] += hiss
    elif name in ("bright", "comic"):
        prog = PROG["major"]
        bar = 2.4 if name == "bright" else 2.0
        for i in bars(bar):
            ch = prog[i % 4]
            place(buf, pad(ch, bar + 1, 1800, attack=0.3), i * bar, 0.12)
            for k in range(8):
                n = ch[[0, 2, 1, 3, 2, 1, 3, 2][k]] + 12
                if name == "comic" and k % 2:
                    continue
                place(buf, pluck(midi(n), 0.5, 3500), i * bar + k * bar / 8, 0.22 if name == "comic" else 0.16, pan=(-0.4, 0.4)[k % 2])
            place(buf, kick(), i * bar, 0.25)
            place(buf, kick(), i * bar + bar / 2, 0.18)
            if name == "bright":
                for k in range(4):
                    place(buf, hp(noise(rng, 0.06), 6000) * env(int(0.06 * SR), 0.001, 0.05), i * bar + k * bar / 4 + bar / 8, 0.05)
    elif name in ("dread", "low", "stamp"):
        prog = PROG["dread"]
        bar = 6.0
        t = t_(sec + 0.1)
        drone = (np.sin(2 * np.pi * 36.7 * t) + 0.6 * np.sin(2 * np.pi * 55 * t + np.sin(2 * np.pi * 0.07 * t))) * 0.2
        drone *= 0.7 + 0.3 * np.sin(2 * np.pi * 0.09 * t)
        drone = drone * env(len(t), 2.0, 2.0)
        buf[: len(drone), 0] += drone[: len(buf)]
        buf[: len(drone), 1] += drone[: len(buf)]
        for i in bars(bar):
            place(buf, pad(prog[i % 4], bar + 2, 700, 0.006, 2.5), i * bar, 0.18)
            if name != "low":
                place(buf, bell(midi(prog[i % 4][2] + 24), 4, 2.5, 0.3), i * bar + 3, 0.05, pan=0.6)
        air = bp(noise(rng, sec), 2500, 6000) * 0.012 * (0.6 + 0.4 * np.sin(2 * np.pi * 0.05 * t_(sec)))
        buf[: len(air), 0] += air
        buf[: len(air), 1] += air[::-1] if False else air
    elif name in ("tense", "sneak", "chase", "march"):
        prog = PROG["minor"] if name != "march" else PROG["dread"]
        bpm = {"tense": 96, "sneak": 84, "chase": 152, "march": 100}[name]
        beat = 60 / bpm
        bar = beat * 4
        for i in bars(bar):
            ch = prog[(i // 2) % 4]
            place(buf, pad(ch, bar + 1.5, 900, attack=0.6), i * bar, 0.14)
            for k in range(8 if name != "march" else 4):
                st = i * bar + k * bar / (8 if name != "march" else 4)
                if name == "sneak" and k % 2:
                    continue
                n = ch[0] + (12 if k % 4 == 3 else 0)
                place(buf, pluck(midi(n), 0.35, 1400 if name != "chase" else 2400), st, 0.28)
            if name in ("chase", "march", "tense"):
                place(buf, kick(), i * bar, 0.35)
                if name == "march":
                    for k in range(4):
                        place(buf, snare(rng), i * bar + k * beat, 0.16 if k % 2 else 0.1)
                        place(buf, snare(rng), i * bar + k * beat + beat * 0.66, 0.05)
                else:
                    place(buf, snare(rng), i * bar + beat, 0.18)
                    place(buf, snare(rng), i * bar + 3 * beat, 0.18)
                    if name == "chase":
                        place(buf, kick(), i * bar + 2 * beat, 0.3)
            if name == "march":
                # Low brass on the downbeat: a bright saw an octave under.
                tt = t_(bar * 0.9)
                brass = lp(saw(midi(ch[0] - 12), tt, 0.002) + saw(midi(ch[1] - 12), tt, 0.003), 600) * env(len(tt), 0.08, 0.4)
                place(buf, brass, i * bar, 0.2)
    elif name == "mystery":
        prog = PROG["minor"]
        bar = 5.0
        for i in bars(bar):
            ch = prog[i % 4]
            place(buf, pad(ch, bar + 2, 800, attack=2), i * bar, 0.18)
            for k, n in enumerate([ch[3] + 12, ch[2] + 24, ch[1] + 12]):
                place(buf, bell(midi(n), 3, 1.8, 0.5), i * bar + 0.6 + k * 1.3, 0.1, pan=0.5 - k * 0.5)
    elif name == "sad":
        prog = PROG["minor"]
        bar = 4.5
        for i in bars(bar):
            ch = prog[i % 4]
            place(buf, pad(ch, bar + 2, 700, attack=2), i * bar, 0.2)
            place(buf, bell(midi(ch[3] + 12), 4, 2, 0.3), i * bar + 0.2, 0.12)
            place(buf, bell(midi(ch[2] + 12), 4, 2, 0.3), i * bar + 2.4, 0.08)
    elif name in ("launch", "triumph"):
        prog = PROG["major"] if name == "triumph" else PROG["wonder"]
        bar = 2.4
        for i in bars(bar):
            build = min(1, (i * bar) / max(1, sec * 0.5))
            ch = prog[i % 4]
            place(buf, pad([n + 12 for n in ch] + ch, bar + 1, 1200 + 2600 * build, attack=0.4), i * bar, 0.18)
            place(buf, kick(), i * bar, 0.4)
            place(buf, kick(), i * bar + bar / 2, 0.3 * build)
            place(buf, snare(rng), i * bar + bar / 4, 0.12 * build)
            place(buf, snare(rng), i * bar + 3 * bar / 4, 0.16 * build)
            for k in range(8):
                place(buf, pluck(midi(ch[k % 4] + 24), 0.3, 4000), i * bar + k * bar / 8, 0.08 * build, pan=np.sin(k * 1.3) * 0.6)
    else:
        return score("wonder", sec, seed)
    out = reverb(buf, 0.3)
    fade = int(min(1.5, sec / 4) * SR)
    out[:fade] *= np.linspace(0, 1, fade)[:, None]
    out[-fade:] *= np.linspace(1, 0, fade)[:, None]
    return norm(out, 0.8)


# ---- Sound effects ------------------------------------------------------------------


def sfx(name, seed=0):
    rng = np.random.default_rng(seed + 11)
    if name == "stamp":
        t = t_(0.9)
        thud = np.sin(2 * np.pi * np.cumsum(50 + 70 * np.exp(-t * 25)) / SR) * np.exp(-t * 6)
        slap = bp(noise(rng, 0.9), 800, 5000) * np.exp(-t * 40)
        x = thud * 0.9 + slap * 0.6
        st = np.stack([x, x], 1)
        return norm(reverb(st, 0.35), 0.95)
    if name == "ice":
        sec = 1.6
        x = np.zeros(int(sec * SR))
        for k in range(70):
            i = int(rng.uniform(0, sec * 0.8) * SR * (k / 70) ** 0.7)
            click = hp(noise(rng, 0.03), 2500) * np.exp(-t_(0.03) * 150) * rng.uniform(0.3, 1)
            x[i:i + len(click)] += click[: len(x) - i]
        x += hp(noise(rng, sec), 5000) * 0.05 * np.exp(-t_(sec) * 2)
        return norm(reverb(np.stack([x, np.roll(x, 300)], 1), 0.3), 0.6)
    if name == "pop":
        t = t_(0.5)
        f = 300 + 900 * (1 - np.exp(-t * 18))
        x = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t * 9)
        for k, n in enumerate([84, 88, 91, 96]):
            b = bell(midi(n), 0.8, 0.4)
            x = np.pad(x, (0, max(0, int((0.05 * k) * SR) + len(b) - len(x))))
            x[int(0.05 * k * SR):int(0.05 * k * SR) + len(b)] += b * 0.25
        return norm(reverb(np.stack([x, x], 1), 0.3), 0.6)
    if name in ("surf", "wind"):
        sec = 30
        p = pink(rng, sec)
        t = t_(sec)
        if name == "surf":
            mod = 0.35 + 0.65 * (0.5 + 0.5 * np.sin(2 * np.pi * t / 7.5)) ** 3
            x = lp(p, 1400) * mod
        else:
            mod = 0.4 + 0.6 * (0.5 + 0.5 * np.sin(2 * np.pi * t / 9 + np.sin(t * 0.3)))
            x = bp(p, 300, 1800) * mod
        return norm(np.stack([x, np.roll(x, 4410)], 1), 0.35)
    if name == "march":
        sec = 12
        x = np.zeros(int(sec * SR))
        for k in range(int(sec * 2.2)):
            i = int(k / 2.2 * SR)
            th = lp(noise(rng, 0.12), 300) * np.exp(-t_(0.12) * 30) + np.sin(2 * np.pi * 70 * t_(0.12)) * np.exp(-t_(0.12) * 25) * 0.5
            x[i:i + len(th)] += th[: len(x) - i] * (0.6 + 0.4 * (k % 2))
        x *= np.linspace(0.2, 1, len(x))
        return norm(reverb(np.stack([x, x], 1), 0.3), 0.45)
    if name == "hum":
        sec = 14
        t = t_(sec)
        x = (np.sin(2 * np.pi * 41 * t) + np.sin(2 * np.pi * 41.7 * t) + 0.4 * np.sin(2 * np.pi * 82.3 * t)) * env(len(t), 3, 3)
        x += lp(noise(rng, sec), 120) * 0.6
        return norm(np.stack([x, x], 1), 0.6)
    if name == "flyover":
        sec = 18
        t = t_(sec)
        shape = np.exp(-((t - 6) / 3.2) ** 2)
        x = lp(pink(rng, sec), 200) * 2 + np.sin(2 * np.pi * 33 * t) * 0.5 + np.sin(2 * np.pi * 49.5 * t) * 0.3
        x *= shape
        pan = np.clip((t - 6) / 4, -1, 1)
        st = np.stack([x * np.cos((pan + 1) * np.pi / 4), x * np.sin((pan + 1) * np.pi / 4)], 1) * 1.4
        return norm(reverb(st, 0.3), 0.95)
    if name in ("flash", "whoosh", "suck"):
        sec = 2.4
        t = t_(sec)
        sh = np.exp(-((t - 0.9) / 0.35) ** 2)
        x = bp(noise(rng, sec), 400, 6000) * sh
        x += sum(bell(midi(n), sec, 1.2, 0.6) for n in (79, 83, 86, 91)) * 0.12
        if name == "suck":
            x = x[::-1]
        return norm(reverb(np.stack([x, x], 1), 0.4), 0.7)
    if name == "bump":
        t = t_(0.6)
        x = np.sin(2 * np.pi * np.cumsum(70 + 40 * np.exp(-t * 20)) / SR) * np.exp(-t * 10) + lp(noise(rng, 0.6), 500) * np.exp(-t * 20) * 0.5
        return norm(np.stack([x, x], 1), 0.6)
    if name in ("creak", "fold"):
        sec = 1.2
        t = t_(sec)
        if name == "creak":
            x = bp(saw(180 + 40 * np.sin(2 * np.pi * 1.4 * t), t), 300, 2000) * env(len(t), 0.1, 0.3) * 0.7
        else:
            x = bp(noise(rng, sec), 2000, 8000) * (0.4 + 0.6 * np.abs(np.sin(2 * np.pi * 6 * t))) * env(len(t), 0.05, 0.3)
        return norm(np.stack([x, x], 1), 0.4)
    if name == "countdown":
        sec = 10
        x = np.zeros(int(sec * SR))
        for k in range(10):
            b = np.sin(2 * np.pi * (880 if k < 7 else 1320) * t_(0.12)) * env(int(0.12 * SR), 0.005, 0.05)
            i = int(k * 0.8 * SR)
            x[i:i + len(b)] += b
        return norm(np.stack([x, x], 1), 0.3)
    if name == "ignite":
        sec = 3
        t = t_(sec)
        x = lp(noise(rng, sec), 900) * env(len(t), 0.05, 1.5) * (1 + np.exp(-t * 3))
        return norm(reverb(np.stack([x, np.roll(x, 900)], 1), 0.4), 0.9)
    if name == "roar":
        sec = 16
        t = t_(sec)
        x = lp(pink(rng, sec), 500) * 1.4 + lp(noise(rng, sec), 140) * 2 + np.sin(2 * np.pi * 30 * t) * 0.4
        x *= env(len(t), 0.5, 9) * (1 + 0.08 * np.sin(2 * np.pi * 9 * t))
        return norm(reverb(np.stack([x, np.roll(x, 1200)], 1), 0.35), 0.95)
    if name == "drip":
        sec = 8
        x = np.zeros(int(sec * SR))
        for k in range(14):
            i = int(rng.uniform(0, sec - 0.5) * SR)
            d = bell(rng.uniform(900, 1800), 0.4, 0.08)
            x[i:i + len(d)] += d * rng.uniform(0.3, 1)
        return norm(reverb(np.stack([x, np.roll(x, 2000)], 1), 0.45), 0.4)
    if name == "shimmer":
        sec = 5
        x = np.zeros(int(sec * SR))
        for k, n in enumerate([72, 76, 79, 83, 86, 88, 91, 95, 98]):
            b = bell(midi(n), 3.5, 1.6, 0.6)
            i = int(k * 0.11 * SR)
            x[i:i + len(b)] += b[: len(x) - i] * 0.4
        return norm(reverb(np.stack([x, np.roll(x, 700)], 1), 0.5), 0.6)
    if name == "powerdown":
        sec = 4
        t = t_(sec)
        f = 220 * np.exp(-t * 0.9) + 25
        x = lp(saw(1, t) * 0 + np.sin(2 * np.pi * np.cumsum(f) / SR) + 0.5 * np.sin(2 * np.pi * np.cumsum(f * 2.01) / SR), 1200) * env(len(t), 0.02, 1.5)
        return norm(reverb(np.stack([x, x], 1), 0.4), 0.8)
    if name == "crack":
        x = hp(noise(rng, 0.25), 1500) * np.exp(-t_(0.25) * 35)
        return norm(reverb(np.stack([x, x], 1), 0.25), 0.6)
    if name == "horn":
        sec = 4
        t = t_(sec)
        x = lp(saw(midi(38), t, 0.003) + saw(midi(45), t, 0.003) + 0.6 * saw(midi(50), t, 0.004), 700) * env(len(t), 0.3, 1.5)
        return norm(reverb(np.stack([x, x], 1), 0.5), 0.85)
    if name == "rumble":
        sec = 7
        t = t_(sec)
        x = lp(pink(rng, sec), 160) * 2.2 + np.sin(2 * np.pi * 34 * t) * 0.3
        x *= env(len(t), 1.2, 3)
        return norm(reverb(np.stack([x, np.roll(x, 1500)], 1), 0.4), 0.85)
    return np.zeros((1, 2), dtype=np.float32)
