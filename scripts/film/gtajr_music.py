"""An original laid-back West Coast style groove for the GTA Junior montage,
synthesised from nothing (numpy + scipy, helpers from vl_audio).

    python3 scripts/film/gtajr_music.py <seconds> <out.wav> [intro_beats]

96 BPM, swung 16ths, a two-chord vamp (Em9 to A13), a rubbery sub bass, a
portamento whistle lead and a clap on 2 and 4. The first `intro_beats` have no
drums, so the title card breathes and the beat drops on the first shot.
"""
import os
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(__file__))
import vl_audio as A  # noqa: E402

SR = A.SR
BPM = 96
BEAT = 60 / BPM
SWING = 0.14  # of a 16th


def glide(notes, sec, wave="sine"):
    """A portamento line: notes = [(start_s, midi, dur_s)], gliding 60 ms into each."""
    n = int(sec * SR)
    f = np.zeros(n)
    amp = np.zeros(n)
    prev = None
    for at, m, d in notes:
        i0, i1 = int(at * SR), min(n, int((at + d) * SR))
        if i0 >= n:
            continue
        tgt = A.midi(m)
        seg = np.full(i1 - i0, tgt)
        if prev is not None:
            g = min(len(seg), int(0.06 * SR))
            seg[:g] = np.linspace(prev, tgt, g)
        f[i0:i1] = seg
        e = np.ones(i1 - i0)
        a, r = min(len(e), int(0.02 * SR)), min(len(e), int(0.08 * SR))
        e[:a] = np.linspace(0, 1, a)
        e[-r:] *= np.linspace(1, 0, r)
        amp[i0:i1] = e
        prev = tgt
    t = np.arange(n) / SR
    vib = 1 + 0.012 * np.sin(2 * np.pi * 5.5 * t) * np.minimum(1, t * 0 + 1)
    ph = np.cumsum(f * vib) / SR
    if wave == "sine":
        x = np.sin(2 * np.pi * ph) + 0.08 * np.sin(4 * np.pi * ph)
    else:
        x = 2 * (ph % 1.0) - 1
    return x * amp


def clap(rng):
    t = A.t_(0.25)
    x = np.zeros(len(t))
    for k in range(3):
        i = int(k * 0.011 * SR)
        b = A.bp(rng.standard_normal(len(t) - i), 900, 5000) * np.exp(-np.arange(len(t) - i) / SR * (60 if k < 2 else 18))
        x[i:] += b
    return x * 0.6


def hat(rng, open_=False):
    sec = 0.18 if open_ else 0.05
    t = A.t_(sec)
    return A.hp(rng.standard_normal(len(t)), 7000) * np.exp(-t * (18 if open_ else 80)) * 0.5


def main(sec, out, intro_beats=6):
    sec = float(sec)
    intro = int(intro_beats) * BEAT
    rng = np.random.default_rng(11)
    n = int((sec + 2) * SR)
    buf = np.zeros((n, 2))
    s16 = BEAT / 4

    def at16(bar, k):
        """Time of the k-th 16th of a bar, swung."""
        return intro + bar * 4 * BEAT + k * s16 + (SWING * s16 if k % 2 else 0)

    bars = int((sec - intro) / (4 * BEAT)) + 2
    # Chords: Em9 (E G B D F#) and A13 (A C# G B F#), two bars each.
    CH = [[52, 55, 59, 62, 66], [57, 61, 67, 71, 66]]
    ROOT = [40, 45]

    # Intro pad + lead pickup under the title.
    if intro > 0:
        p = A.pad(CH[0], intro + 0.6, cutoff=1500, attack=0.8)
        A.place(buf, p, 0, 0.16, -0.2)
        A.place(buf, A.pad(CH[0], intro + 0.6, cutoff=1500, attack=0.8, detune=0.006), 0, 0.16, 0.2)

    for b in range(bars):
        c = (b // 2) % 2
        t0 = intro + b * 4 * BEAT
        if t0 > sec + 1:
            break
        # Rhodes-ish stabs: chord on the "and" of 1 and on 3.
        for k in (2, 8, 11):
            for m in CH[c]:
                A.place(buf, A.lp(A.bell(A.midi(m), 0.9, 0.5, 0.4), 2500), at16(b, k), 0.05, ((m % 5) - 2) * 0.15)
        # Pad underneath, quiet.
        A.place(buf, A.pad(CH[c], 4 * BEAT + 0.3, cutoff=1100, attack=0.4), t0, 0.07)
        # Drums.
        for k in (0, 7, 10):
            A.place(buf, A.kick(0.45), at16(b, k), 0.9 if k == 0 else 0.7)
        for k in (4, 12):
            A.place(buf, A.snare(rng, 0.25), at16(b, k), 0.35)
            A.place(buf, clap(rng), at16(b, k) + 0.004, 0.45, 0.1)
        for k in range(16):
            A.place(buf, hat(rng, open_=(k == 14)), at16(b, k), 0.22 if k % 2 == 0 else 0.13, 0.35)
        # Bass: root, octave hop, a slide into the next chord.
        r = ROOT[c]
        line = [(0, r, 0.9), (6, r, 0.35), (7, r + 12, 0.25), (10, r + 7, 0.3), (12, r, 0.5), (15, ROOT[1 - c] if b % 2 else r + 10, 0.25)]
        bl = []
        for k, m, d in line:
            bl.append((at16(b, k) - t0, m, d * BEAT))
        bx = glide(bl, 4 * BEAT + 0.2)
        bx = A.lp(np.tanh(bx * 1.8), 420)
        A.place(buf, bx, t0, 0.55)

    # The whistle lead: an 8-bar phrase, played twice through, after 4 bars of groove.
    PH = [
        (0, 76, 0.75), (0.75, 79, 0.25), (1, 83, 1.5), (2.75, 81, 0.25), (3, 79, 1),
        (4, 78, 0.5), (4.5, 76, 0.5), (5, 73, 1.25), (6.5, 76, 0.5), (7, 74, 1),
        (8, 76, 0.75), (8.75, 79, 0.25), (9, 83, 1), (10, 86, 1.0), (11, 83, 1),
        (12, 81, 0.5), (12.5, 79, 0.5), (13, 78, 2.0),
    ]
    for rep, start_bar in enumerate((2, 8, 14)):
        t0 = intro + start_bar * 4 * BEAT
        if t0 > sec - 2:
            break
        notes = [(b * BEAT, m - (12 if rep == 1 else 0), d * BEAT) for b, m, d in PH]
        lead = glide(notes, 16 * BEAT + 0.5)
        lead = A.lp(lead, 3200)
        st = np.stack([lead, np.roll(lead, 900)], 1)
        st = A.reverb(st, 0.35)
        i = int(t0 * SR)
        m = min(len(st), n - i)
        buf[i:i + m] += st[:m] * 0.16

    # A gentle tape stop at the very end of the music.
    buf = A.reverb(buf, 0.12)
    buf = buf[: int(sec * SR)]
    fo = int(2.0 * SR)
    buf[-fo:] *= np.linspace(1, 0, fo)[:, None]
    from scipy.io import wavfile
    wavfile.write(out, SR, A.norm(buf, 0.85))
    print(f"wrote {out}")


if __name__ == "__main__":
    main(*sys.argv[1:4])
