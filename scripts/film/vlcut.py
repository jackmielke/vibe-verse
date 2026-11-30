"""Cut one Vibe Life episode: opening crawl, graded widescreen picture, subtitles, score, sound and end card.

    python3 scripts/film/vlcut.py <season.json> <episode n> <frames root> <voice dir> <out.mp4>

<season.json> comes from `npx vite-node scripts/film/vibelife-dump.mts`; <frames root>/<cut id>/00001.jpg...
is what `scripts/story-shot.mjs --film` writes (FPS env, default 24, W=1280 H=536); <voice dir> is
`scripts/film/vo.py` output. Fonts are read from FONTS (default /tmp/fonts: Fredoka, Oxanium, Orbitron,
Cinzel from Google Fonts, all OFL). The score and every sound effect are synthesised by vl_audio.py.

Env: PREVIEW=1 renders stills in place of missing frames (each cut's frames dir may also hold
<cut>-<t>.jpg scouting stills), so the whole edit can be checked before anything is filmed.
"""
import json, math, os, subprocess, sys
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont
from scipy.io import wavfile
from scipy.signal import resample_poly

sys.path.insert(0, os.path.dirname(__file__))
import vl_audio as A  # noqa: E402

SEASON, EPN, ROOT, VO, OUT = sys.argv[1], int(sys.argv[2]), sys.argv[3], sys.argv[4], sys.argv[5]
FPS = int(os.environ.get("FPS", "24"))
FONTS = os.environ.get("FONTS", "/tmp/fonts")
W, H, PH = 1280, 720, 536
BAR = (H - PH) // 2
SR = A.SR
TMP = os.environ.get("TMP_DIR", f"/tmp/vlcut/ep{EPN}")
os.makedirs(TMP, exist_ok=True)
season = json.load(open(SEASON))
ep = next(e for e in season if e["n"] == EPN)
nxt = next((e for e in season if e["n"] == EPN + 1), None)
ROMAN = ["", "I", "II", "III", "IV", "V", "VI", "VII", "VIII"]

CAST = {"vibey": ("VIBEY", "2dd4a8"), "pip": ("PIP", "ffa64d"), "scrap": ("SCRAP", "d8c49a"), "toadstool": ("TOADSTOOL", "ff7b7b"),
        "cow": ("COW", "f2f2f2"), "pug": ("PUG", "ffd9b3"), "wizard": ("THE WIZARD", "b39dff"), "bones": ("BONES", "eaeaf0"),
        "dusty": ("DUSTY", "ff9f7a"), "legion": ("PENGUIN INSPECTOR", "9ec9ff"), "inspector": ("THE GRAND INSPECTOR", "d7dde8"),
        "frostbeak": ("FROSTBEAK", "8fd3ff"), "shimmer": ("SHIMMER", "ffc6f0"), "cinder": ("CINDER", "ff8a5c"),
        "ovoid": ("OVOID", "fff1a8"), "chick": ("THE CHICK", "ffe27a"), "narrator": ("", "ffd23f")}


def font(name, size):
    return ImageFont.truetype(f"{FONTS}/{name}.ttf", size)


def run(cmd):
    subprocess.run(cmd, check=True)


def frames_of(cid):
    d = f"{ROOT}/{cid}"
    return sorted(f for f in os.listdir(d) if f[:5].isdigit() and f.endswith(".jpg")) if os.path.isdir(d) else []


# ---- Titles: drawn with PIL, piped to ffmpeg ------------------------------------------------

rng = np.random.default_rng(42)
STARS = [(rng.uniform(0, W * 1.3), rng.uniform(0, H), rng.uniform(0.3, 1.0), rng.uniform(0, 6.28), rng.uniform(0.6, 1.8)) for _ in range(700)]
NEB = None


def starfield(t, drift=6.0):
    global NEB
    if NEB is None:
        # a faint teal and violet nebula, so the black has depth
        n = np.zeros((H // 4, W // 4, 3), np.float32)
        r = np.random.default_rng(3)
        for col, cx, cy, s in [((20, 60, 70), 0.75, 0.3, 0.35), ((45, 20, 70), 0.2, 0.75, 0.4), ((10, 30, 50), 0.5, 0.5, 0.6)]:
            yy, xx = np.mgrid[0:H // 4, 0:W // 4]
            g = np.exp(-(((xx / (W / 4) - cx) ** 2 + (yy / (H / 4) - cy) ** 2) / (s * s * 0.5)))
            n += g[..., None] * np.array(col, np.float32)
        n += r.normal(0, 2, n.shape)
        NEB = Image.fromarray(np.clip(n, 0, 255).astype(np.uint8)).resize((W, H), Image.BICUBIC).filter(ImageFilter.GaussianBlur(8))
    im = NEB.copy()
    d = ImageDraw.Draw(im)
    for x, y, b, ph, sz in STARS:
        xx = (x - t * drift * b) % (W * 1.3) - W * 0.15
        a = b * (0.75 + 0.25 * math.sin(t * 2.2 + ph))
        c = int(255 * a)
        r = sz * 0.5
        d.ellipse([xx - r, y - r, xx + r, y + r], fill=(c, c, min(255, c + 20)))
    return im


def glow_text(im, xy, text, f, fill, glow=(45, 212, 168), radius=10, strength=1.6, anchor="mm", spacing=0):
    layer = Image.new("RGBA", im.size, (0, 0, 0, 0))
    ImageDraw.Draw(layer).text(xy, text, font=f, fill=glow + (255,), anchor=anchor)
    g = layer.filter(ImageFilter.GaussianBlur(radius))
    a = np.array(g).astype(np.float32)
    a[..., 3] = np.clip(a[..., 3] * strength, 0, 255)
    im.alpha_composite(Image.fromarray(a.astype(np.uint8)))
    ImageDraw.Draw(im).text(xy, text, font=f, fill=fill, anchor=anchor)


def solve_persp(src, dst):
    # coefficients mapping output (dst) points to input (src) points, for Image.transform
    m = []
    for (x, y), (u, v) in zip(dst, src):
        m.append([x, y, 1, 0, 0, 0, -u * x, -u * y])
        m.append([0, 0, 0, x, y, 1, -v * x, -v * y])
    return np.linalg.solve(np.array(m, float), np.array([c for p in src for c in p], float)).tolist()


def crawl_sheet():
    sw = 1500
    ft, fn, fb = font("Cinzel-Bold", 92), font("Oxanium-SemiBold", 54), font("Fredoka-SemiBold", 66)
    lines = []

    def wrap(text, f, width):
        words, cur, out = text.split(), "", []
        for w_ in words:
            t = (cur + " " + w_).strip()
            if f.getlength(t) > width and cur:
                out.append(cur)
                cur = w_
            else:
                cur = t
        return out + [cur]

    y = 40
    items = [("n", f"EPISODE {ROMAN[EPN]}", fn), ("t", ep["title"].upper(), ft), ("gap", "", None)]
    for p in ep["crawl"]:
        items += [("p", ln, fb) for ln in wrap(p, fb, sw - 120)] + [("gap", "", None)]
    for kind, text, f in items:
        if kind == "gap":
            y += 70
            continue
        lines.append((kind, text, f, y))
        y += {"n": 90, "t": 150, "p": 86}[kind]
    sheet = Image.new("RGBA", (sw, y + 200), (0, 0, 0, 0))
    d = ImageDraw.Draw(sheet)
    gold = (255, 214, 92, 255)
    for kind, text, f, yy in lines:
        if kind == "p":
            # justified, the way the old serials did it, except the last line of a paragraph
            ws = text.split()
            total = sum(f.getlength(w_) for w_ in ws)
            gap = (sw - 120 - total) / max(1, len(ws) - 1)
            last = f.getlength(text) < (sw - 120) * 0.8
            x = 60
            for w_ in ws:
                d.text((x, yy), w_, font=f, fill=gold)
                x += f.getlength(w_) + (f.getlength(" ") if last else gap)
        else:
            d.text((sw / 2, yy + 40), text, font=f, fill=gold if kind == "t" else (120, 240, 210, 255), anchor="mm")
    return sheet


def render(path, n, draw):
    p = subprocess.Popen(["ffmpeg", "-y", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{W}x{H}", "-r", "24", "-i", "-",
                          "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "16", "-preset", "medium", path], stdin=subprocess.PIPE)
    for i in range(n):
        p.stdin.write(draw(i / 24).convert("RGB").tobytes())
    p.stdin.close()
    p.wait()


def opening(path):
    sheet = crawl_sheet()
    sh = sheet.height
    LOGO, CRAWL0 = 4.2, 9.6
    speed = 96.0  # sheet pixels per second
    crawl_len = (sh + 900) / speed
    total = CRAWL0 + min(crawl_len, 21.0) + 1.5
    f_pre = font("Fredoka-SemiBold", 34)
    f_logo = font("Orbitron-ExtraBold", 210)
    f_logo2 = font("Orbitron-Medium", 34)
    vis = 1500  # how much of the sheet the plane shows
    hor_y, bot_y = 175, H + 30
    dst = [(W / 2 - 190, hor_y), (W / 2 + 190, hor_y), (W / 2 + 760, bot_y), (W / 2 - 760, bot_y)]

    def draw(t):
        im = starfield(t).convert("RGBA")
        if t < LOGO:
            # the opening line, cool teal, alone on black
            a = min(1, t / 0.8) * min(1, (LOGO - 0.3 - t) / 0.6)
            if a > 0:
                lay = Image.new("RGBA", im.size, (0, 0, 0, 0))
                ImageDraw.Draw(lay).multiline_text((W / 2, H / 2), "Not so long ago, on the far north shore\nof an island called Vibe . . .",
                                                   font=f_pre, fill=(90, 210, 220, int(255 * a)), anchor="mm", align="center", spacing=14)
                im.alpha_composite(lay)
        elif t < CRAWL0 + 2:
            # the logo hits full screen and falls away into the stars
            k = (t - LOGO) / (CRAWL0 + 2 - LOGO)
            s = 1.9 * math.exp(-k * 3.4) + 0.02
            a = min(1, (1 - k) * 3)
            lay = Image.new("RGBA", (1700, 520), (0, 0, 0, 0))
            glow_text(lay, (850, 210), "VIBE LIFE", f_logo, (255, 226, 120, 255), glow=(255, 170, 40), radius=14, strength=1.2)
            ImageDraw.Draw(lay).text((850, 390), "A   S T O R Y   O F   T H E   V I B E   V E R S E", font=f_logo2, fill=(120, 240, 210, 255), anchor="mm")
            lay = lay.resize((max(1, int(1700 * s * 0.7)), max(1, int(520 * s * 0.7))), Image.LANCZOS)
            if a < 1:
                arr = np.array(lay)
                arr[..., 3] = (arr[..., 3] * a).astype(np.uint8)
                lay = Image.fromarray(arr)
            im.alpha_composite(lay, (int(W / 2 - lay.width / 2), int(H / 2 - lay.height / 2)))
        if t >= CRAWL0:
            off = (t - CRAWL0) * speed - vis + 120
            # crop the window of the sheet the plane currently shows
            win = Image.new("RGBA", (sheet.width, vis), (0, 0, 0, 0))
            win.paste(sheet.crop((0, int(max(0, off)), sheet.width, int(max(0, off)) + vis)), (0, int(max(0, -off))))
            src = [(0, 0), (win.width, 0), (win.width, win.height), (0, win.height)]
            plane = win.transform((W, H), Image.PERSPECTIVE, solve_persp(src, dst), Image.BICUBIC)
            # fade into the distance
            arr = np.array(plane).astype(np.float32)
            ramp = np.clip((np.arange(H) - hor_y) / 260.0, 0, 1)[:, None]
            arr[..., 3] *= ramp
            tail = max(0.0, min(1.0, (total - 0.2 - t) / 1.3))
            arr[..., 3] *= tail
            im.alpha_composite(Image.fromarray(arr.astype(np.uint8)))
        return im

    render(path, int(total * 24), draw)
    return total


def ending(path):
    total = 9.0
    f_s, f_t, f_c, f_l = font("Oxanium-SemiBold", 26), font("Cinzel-Bold", 64), font("Fredoka-SemiBold", 26), font("Orbitron-ExtraBold", 58)
    last = nxt is None

    def draw(t):
        im = starfield(t + 40, 3).convert("RGBA")
        lay = Image.new("RGBA", im.size, (0, 0, 0, 0))
        d = ImageDraw.Draw(lay)
        a1 = max(0, min(1, (t - 0.4) / 0.8)) * max(0, min(1, (4.6 - t) / 0.6))
        if last:
            d.text((W / 2, H / 2 - 30), "THE END", font=f_t, fill=(255, 214, 92, int(255 * a1)), anchor="mm")
            d.text((W / 2, H / 2 + 40), "OF SEASON ONE", font=f_s, fill=(120, 240, 210, int(255 * a1)), anchor="mm")
        else:
            d.text((W / 2, H / 2 - 50), "NEXT TIME, ON VIBE LIFE", font=f_s, fill=(120, 240, 210, int(255 * a1)), anchor="mm")
            d.text((W / 2, H / 2 + 20), f"EPISODE {ROMAN[EPN + 1]}", font=f_s, fill=(255, 255, 255, int(200 * a1)), anchor="mm")
            d.text((W / 2, H / 2 + 80), nxt["title"].upper(), font=f_t, fill=(255, 214, 92, int(255 * a1)), anchor="mm")
        a2 = max(0, min(1, (t - 5.0) / 0.8)) * max(0, min(1, (total - 0.2 - t) / 0.8))
        if a2 > 0:
            lay2 = Image.new("RGBA", im.size, (0, 0, 0, 0))
            glow_text(lay2, (W / 2, H / 2 - 60), "VIBE LIFE", f_l, (255, 226, 120, 255), glow=(255, 170, 40), radius=8, strength=1.0)
            d2 = ImageDraw.Draw(lay2)
            d2.text((W / 2, H / 2 + 20), "Penguin Legion designed by Kai Mielke", font=f_c, fill=(235, 235, 240, 255), anchor="mm")
            d2.text((W / 2, H / 2 + 62), "Filmed inside the Vibe Verse. Play it at myvibeverse.com", font=f_c, fill=(150, 160, 175, 255), anchor="mm")
            arr = np.array(lay2)
            arr[..., 3] = (arr[..., 3] * a2).astype(np.uint8)
            lay.alpha_composite(Image.fromarray(arr))
        im.alpha_composite(lay)
        return im

    render(path, int(total * 24), draw)
    return total


# ---- Picture: each cut graded, letterboxed, with grain and a little bloom ---------------------

GRADE = {
    "day": "eq=contrast=1.05:saturation=1.12:gamma=0.98,colorbalance=rs=-0.02:bs=0.03:rh=0.03:bh=-0.02",
    "warm": "eq=contrast=1.07:saturation=1.15,colorbalance=rs=0.02:bs=-0.02:rm=0.04:bm=-0.03:rh=0.05:bh=-0.05",
    "night": "eq=contrast=1.1:saturation=1.05:gamma=0.95,colorbalance=rs=-0.06:gs=0.01:bs=0.09:rh=0.06:bh=-0.03",
    "cold": "eq=contrast=1.08:saturation=0.8:gamma=0.97,colorbalance=rs=-0.06:bs=0.08:rm=-0.03:bm=0.05",
    "frozen": "eq=contrast=1.1:saturation=0.62:gamma=0.96,colorbalance=rs=-0.08:gs=0.02:bs=0.12:rh=-0.03:bh=0.05",
    "sepia": "colorchannelmixer=.393:.769:.189:0:.349:.686:.168:0:.272:.534:.131,eq=contrast=1.06:gamma=1.02",
    "aurora": "eq=contrast=1.08:saturation=1.25:gamma=0.97,colorbalance=rs=-0.04:gs=0.03:bs=0.06",
    "dawn": "eq=contrast=1.05:saturation=1.1,colorbalance=rs=0.04:bs=0.02:rm=0.05:gm=-0.01:rh=0.06:gh=0.02:bh=-0.04",
}


def cut_video(c, out, hold=0.0):
    cid = c["id"]
    if os.environ.get("REUSE_CUTS") and os.path.exists(out):
        return float(subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", out], capture_output=True, text=True).stdout)
    look = c.get("notes", {}).get("look", "day")
    fr = frames_of(cid)
    grade = GRADE.get(look, GRADE["day"])
    grain = 9 if look == "sepia" else 5
    post = (f"{grade},split[a][b];[b]curves=all='0/0 0.74/0 1/1',gblur=sigma=16[g];[a][g]blend=all_mode=screen:all_opacity=0.2,"
            f"vignette=angle=PI/4.6" + (f",noise=alls={grain}:allf=t" if look == "sepia" else "") + ",format=yuv420p")
    if fr:
        n = len(fr)
        length = n / FPS
        interp = "" if FPS >= 24 else ",minterpolate=fps=24:mi_mode=blend"
        src = ["-framerate", str(FPS), "-i", f"{ROOT}/{cid}/%05d.jpg"]
        vf = f"scale={W}:{PH}:flags=lanczos{interp},{post}"
    else:
        # PREVIEW: hold each scouting still until the next one
        stills = sorted((float(f[len(cid) + 1:-4].replace("_", ".")), f) for f in os.listdir(f"{ROOT}/{cid}") if f.startswith(cid + "-")) if os.path.isdir(f"{ROOT}/{cid}") else []
        length = c["dur"]
        lst = f"{TMP}/{cid}-stills.txt"
        with open(lst, "w") as f:
            if not stills:
                stills = [(0, None)]
            for i, (t, name) in enumerate(stills):
                nx = stills[i + 1][0] if i + 1 < len(stills) else length
                f.write(f"file '{ROOT}/{cid}/{name}'\nduration {max(0.1, nx - (t if i else 0)):.2f}\n" if name else "")
            if stills[0][1]:
                f.write(f"file '{ROOT}/{cid}/{stills[-1][1]}'\n")
        if stills[0][1] is None:
            src = ["-f", "lavfi", "-i", f"color=c=0x101418:s={W}x{PH}:r=24:d={length}"]
        else:
            src = ["-f", "concat", "-safe", "0", "-i", lst]
        vf = f"scale={W}:{PH},fps=24,{post}"
    # a line that runs long holds the cut's last frame rather than talking over the next cut
    tp = f",tpad=stop_mode=clone:stop_duration={hold:.3f}" if hold > 0 else ""
    cut_len = length
    length = length + hold
    fade = f",fade=in:0:6,fade=out:st={length - 0.25:.2f}:d=0.25"
    run(["ffmpeg", "-y", "-loglevel", "error"] + src + ["-t", f"{cut_len:.3f}", "-vf",
         vf + tp + f",pad={W}:{H}:0:{BAR}:black" + fade, "-t", f"{length:.3f}", "-r", "24", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "15", "-preset", "veryfast", out])
    return length


# ---- Sound ------------------------------------------------------------------------------------


def load(path):
    sr, x = wavfile.read(path)
    if x.dtype == np.int16:
        x = x.astype(np.float32) / 32768.0
    elif x.dtype == np.int32:
        x = x.astype(np.float32) / 2147483648.0
    x = x.astype(np.float32)
    if x.ndim == 1:
        x = np.stack([x, x], 1)
    if sr != SR:
        x = resample_poly(x, SR, sr, axis=0)
    return x


def load_mp3(path):
    wav = f"{TMP}/{os.path.basename(path)}.wav"
    if not os.path.exists(wav):
        run(["ffmpeg", "-y", "-loglevel", "error", "-i", path, "-ar", str(SR), "-ac", "2", wav])
    return load(wav)


def add(buf, x, at, gain=1.0):
    i = int(at * SR)
    if i >= len(buf) or i + len(x) <= 0:
        return
    if i < 0:
        x, i = x[-i:], 0
    n = min(len(x), len(buf) - i)
    buf[i:i + n] += x[:n] * gain


def fades(x, a=1.0, r=1.0):
    x = x.copy()
    na, nr = min(len(x), int(a * SR)), min(len(x), int(r * SR))
    if na:
        x[:na] *= np.linspace(0, 1, na)[:, None]
    if nr:
        x[-nr:] *= np.linspace(1, 0, nr)[:, None]
    return x


def ts(t):
    return f"{int(t // 3600)}:{int(t % 3600 // 60):02d}:{t % 60:05.2f}"


def bgr(h):
    return f"&H00{h[4:6]}{h[2:4]}{h[0:2]}&"


def main():
    cuts = ep["cuts"]
    intro = f"{TMP}/intro.mp4"
    outro = f"{TMP}/outro.mp4"
    intro_len = opening(intro) if not os.environ.get("REUSE_TITLES") or not os.path.exists(intro) else float(open(f"{TMP}/intro.len").read())
    open(f"{TMP}/intro.len", "w").write(str(intro_len))
    outro_len = ending(outro)
    # voices first, in each cut's own time: a long take is sped up a touch, then the cut waits for it
    plan = {}
    for c in cuts:
        free, lines = 0.0, []
        for i, l in enumerate(c["lines"]):
            f = f"{VO}/{c['id']}-{i:02d}-{l['who']}.wav"
            x = None
            if os.path.exists(f):
                x = load(f)
                L = len(x) / SR
                want = l.get("dur", L)
                if L > want * 1.12:
                    r = min(1.1, L / (want * 1.05))
                    fx = f"{TMP}/{c['id']}-{i:02d}-tempo.wav"
                    run(["ffmpeg", "-y", "-loglevel", "error", "-i", f, "-filter:a", f"atempo={r:.3f}", fx])
                    x = load(fx)
            st = max(l["at"], free + 0.12)
            length = len(x) / SR if x is not None else l.get("dur", 2.5)
            free = st + length
            lines.append((st, x, l, length))
        plan[c["id"]] = (lines, free)
    segs, t = [(intro, intro_len)], intro_len
    for c in cuts:
        out = f"{TMP}/{c['id']}.mp4"
        n = len(frames_of(c["id"]))
        base = n / FPS if n else c["dur"]
        hold = max(0.0, plan[c["id"]][1] + 0.6 - base)
        length = cut_video(c, out, hold)
        c["start"] = t
        c["len"] = length
        segs.append((out, length))
        t += length
    pic_end = t
    segs.append((outro, outro_len))
    total = t + outro_len
    with open(f"{TMP}/list.txt", "w") as f:
        for s, _ in segs:
            f.write(f"file '{s}'\n")
    video = f"{TMP}/video.mp4"
    run(["ffmpeg", "-y", "-loglevel", "error", "-f", "concat", "-safe", "0", "-i", f"{TMP}/list.txt", "-c", "copy", video])

    # voices: each at its line's time, pushed later only if the line before has not finished
    ev = []
    for c in cuts:
        for st, x, l, length in plan[c["id"]][0]:
            ev.append((c["start"] + st, x, l, length, c["start"] + c["len"]))
    buf = np.zeros((int((total + 1) * SR), 2), np.float32)
    voice = np.zeros_like(buf)
    for st, x, l, length, _ in ev:
        if x is not None:
            add(voice, x, st, 1.0)

    # score: the opening theme, then each cut's own cue, overlapped by a second either side
    epic = load_mp3(os.environ.get("EPIC", "/mnt/project-files/vibeverse-trailers/audio/music-epic.mp3"))
    music = np.zeros_like(buf)
    add(music, fades(epic[: int((intro_len + 1.5) * SR)], 0.3, 2.5), 0.4, 0.9)
    for k, c in enumerate(cuts):
        name = c.get("notes", {}).get("score", "wonder")
        sc = A.score(name, c["len"] + 2.0, seed=EPN * 100 + k)
        add(music, fades(sc, 1.2, 1.5), c["start"] - 1.0, 0.55)
    tail = epic[int(len(epic) - outro_len * SR - 2 * SR):] if len(epic) > (outro_len + 2) * SR else epic
    add(music, fades(tail, 1.5, 3), pic_end - 1.0, 0.75)
    # duck the music under the voices
    env = np.abs(voice).max(1)
    k = int(0.25 * SR)
    cs = np.concatenate([[0.0], np.cumsum(env, dtype=np.float64)])
    lo = np.clip(np.arange(len(env)) - k // 2, 0, len(env))
    hi = np.clip(np.arange(len(env)) + k // 2, 0, len(env))
    env = ((cs[hi] - cs[lo]) / np.maximum(1, hi - lo)).astype(np.float32)
    duck = 1 - 0.6 * np.clip(env / 0.03, 0, 1)
    music *= duck[:, None]

    fx = np.zeros_like(buf)
    for c in cuts:
        for at, name in c.get("notes", {}).get("sfx", []):
            add(fx, A.sfx(name, seed=int(at * 10)), c["start"] + at, 0.6)

    buf = music + fx * 1.0 + voice * 1.15
    peak = np.abs(buf).max()
    buf = np.tanh(buf / max(peak, 1e-6) * 1.4) / np.tanh(1.4) * 0.95
    wav = f"{TMP}/mix.wav"
    wavfile.write(wav, SR, buf[: int(total * SR)].astype(np.float32))

    # subtitles live in the lower letterbox bar
    ass = ["[Script Info]", "ScriptType: v4.00+", f"PlayResX: {W}", f"PlayResY: {H}", "WrapStyle: 0", "", "[V4+ Styles]",
           "Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding",
           f"Style: Line,Fredoka SemiBold,30,&H00F4F4F4,&H00FFFFFF,&H00000000,&H00000000,0,0,0,0,100,100,0.4,0,1,1.2,0,2,110,110,{BAR // 2 - 20},1",
           f"Style: Name,Oxanium SemiBold,19,&H00FFFFFF,&H00FFFFFF,&H00000000,&H00000000,0,0,0,0,100,100,4,0,1,0,0,8,110,110,{H - BAR + 10},1",
           "", "[Events]", "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text"]
    for i, (st, x, l, length, cut_end) in enumerate(ev):
        end = st + max(length + 0.4, 1.3)
        if i + 1 < len(ev):
            end = min(end, ev[i + 1][0] - 0.04)
        name, col = CAST.get(l["who"], (l["who"].upper(), "ffffff"))
        text = l["text"].replace("\n", " ")
        if l["who"] == "narrator":
            ass.append(f"Dialogue: 0,{ts(st)},{ts(end)},Line,,0,0,0,,{{\\fad(150,150)\\c{bgr('ffe7a3')}}}{text}")
        else:
            ass.append(f"Dialogue: 0,{ts(st)},{ts(end)},Name,,0,0,0,,{{\\fad(120,120)\\c{bgr(col)}}}{name}")
            ass.append(f"Dialogue: 0,{ts(st)},{ts(end)},Line,,0,0,0,,{{\\fad(120,120)}}{text}")
    open(f"{TMP}/subs.ass", "w").write("\n".join(ass) + "\n")
    run(["ffmpeg", "-y", "-loglevel", "error", "-i", video, "-i", wav, "-filter_complex",
         f"[0:v]noise=alls={os.environ.get('GRAIN', '5')}:allf=t,subtitles={TMP}/subs.ass:fontsdir={FONTS}[v];[1:a]loudnorm=I=-15:TP=-1.2:LRA=11[a]",
         "-map", "[v]", "-map", "[a]", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", os.environ.get("CRF", "19"), "-preset", "medium",
         "-c:a", "aac", "-b:a", "192k", "-ar", "48000", "-movflags", "+faststart", OUT])
    print(OUT, f"{total:.1f}s")


if __name__ == "__main__":
    main()
