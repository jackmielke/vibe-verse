#!/usr/bin/env python3
"""
Cut one episode of The Daily from a plan file.

    python3 scripts/daily/cut.py scripts/daily/episodes/2026-12-03.json

A plan names the narration, the theme, a list of shots (pieces of films we
already have, or stills with a slow push) and the captions, and writes
public/daily/<date>.mp4 and .jpg. 1280x720: a 1280x544 picture between two
bars, a title on the first shot, Vibey's words in the bottom bar, an end card.
Needs ffmpeg and Pillow. Footage paths in plans are wherever you put them;
see README.md for where they came from.
"""
import json, os, subprocess, sys, tempfile
from PIL import Image, ImageDraw, ImageFilter, ImageFont

W, H, PH = 1280, 720, 544
BAR = (H - PH) // 2
FPS = 24
FONT = "/usr/share/fonts/opentype/inter/Inter-SemiBold.otf"
FONT_B = "/usr/share/fonts/opentype/inter/InterDisplay-Bold.otf"
FONT_L = "/usr/share/fonts/opentype/inter/Inter-Medium.otf"
GOLD = (252, 211, 120)

def run(cmd):
    r = subprocess.run(cmd, capture_output=True, text=True)
    if r.returncode:
        sys.exit(" ".join(cmd) + "\n" + r.stderr[-2000:])
    return r.stdout

def font(path, size):
    return ImageFont.truetype(path, size)

# How to turn each kind of source into a clean 1280x544 picture.
CROPS = {
    # Vibe Life masters: picture 1280x536 at y=92, subtitles below it.
    "vl": "crop=1280:536:0:92,scale=1280:544",
    # Flight films: 1280x544 with captions burned in near the bottom; keep
    # the top 420 rows and zoom to fill.
    "flight": "crop=988:420:146:0,scale=1280:544",
    # Ghost Line: its station-board captions sit at the top instead.
    "ghost": "crop=1088:462:96:82,scale=1280:544",
    # GTA Junior montage: captions burned in bottom-left from y~600.
    "gta": "crop=1280:544:0:40",
    "none": "scale=1280:544:force_original_aspect_ratio=increase,crop=1280:544",
}

def shot(i, s, tmp):
    out = os.path.join(tmp, f"s{i:02d}.mp4")
    d = s["d"]
    if s.get("image"):
        # A still with a slow push in.
        img = Image.open(s["image"]).convert("RGB")
        if s.get("box"):
            img = img.crop(tuple(s["box"]))
        img = img.resize((2560, int(2560 * img.height / img.width)), Image.LANCZOS)
        src = os.path.join(tmp, f"s{i:02d}.png")
        img.save(src)
        n = int(d * FPS)
        z = s.get("zoom", 0.08)
        vf = (f"scale=2560:-2,crop=2560:1088:0:(ih-1088)/2,"
              f"zoompan=z='1+{z}*on/{n}':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d={n}:s=1280x544:fps={FPS}")
        run(["ffmpeg", "-v", "error", "-y", "-loop", "1", "-i", src, "-vf", vf, "-frames:v", str(n),
             "-c:v", "libx264", "-preset", "veryfast", "-crf", "16", "-pix_fmt", "yuv420p", out])
    else:
        vf = CROPS[s.get("crop", "none")] + f",fps={FPS},setsar=1"
        run(["ffmpeg", "-v", "error", "-y", "-ss", str(s["t"]), "-i", s["src"], "-t", str(d), "-an",
             "-vf", vf, "-c:v", "libx264", "-preset", "veryfast", "-crf", "16", "-pix_fmt", "yuv420p", out])
    return out

def text_png(path, draw_fn, shadow=False):
    im = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    draw_fn(ImageDraw.Draw(im))
    if shadow:
        # A soft dark halo, so a title reads over a bright sky or a white hull.
        a = im.getchannel("A").filter(ImageFilter.MaxFilter(9)).filter(ImageFilter.GaussianBlur(18))
        halo = Image.new("RGBA", (W, H), (0, 0, 0, 0))
        halo.putalpha(a.point(lambda v: min(255, int(v * 1.6))))
        im = Image.alpha_composite(halo, im)
    im.save(path)

def centered(d, y, text, f, fill, spacing=0):
    if spacing:
        # letter-spaced, for the title
        widths = [d.textlength(c, font=f) for c in text]
        total = sum(widths) + spacing * (len(text) - 1)
        x = (W - total) / 2
        for c, w in zip(text, widths):
            d.text((x, y), c, font=f, fill=fill)
            x += w + spacing
    else:
        w = d.textlength(text, font=f)
        d.text(((W - w) / 2, y), text, font=f, fill=fill)

def main(plan_path):
    plan = json.load(open(plan_path))
    root = os.path.dirname(os.path.abspath(plan_path))
    rel = lambda p: p if os.path.isabs(p) else os.path.normpath(os.path.join(root, p))
    for s in plan["shots"]:
        if "src" in s: s["src"] = rel(s["src"])
        if "image" in s: s["image"] = rel(s["image"])
    tmp = tempfile.mkdtemp(prefix="daily-")
    clips = [shot(i, s, tmp) for i, s in enumerate(plan["shots"])]
    end = plan.get("end_card", 3.5)

    # Picture: shots back to back with short dissolves, then the end card.
    xf = 0.4
    inputs, filt, last, t = [], [], None, 0.0
    for i, c in enumerate(clips):
        inputs += ["-i", c]
        lab = f"[{i}:v]settb=1/{FPS},setpts=PTS-STARTPTS[v{i}]"
        filt.append(lab)
    cur = "v0"
    t = plan["shots"][0]["d"]
    for i in range(1, len(clips)):
        nxt = f"x{i}"
        off = t - xf
        filt.append(f"[{cur}][v{i}]xfade=transition=fade:duration={xf}:offset={off:.3f}[{nxt}]")
        cur, t = nxt, off + plan["shots"][i]["d"]
    total = t + end
    # fade to black for the end card
    filt.append(f"[{cur}]tpad=stop_mode=add:stop_duration={end}:color=black,fade=t=out:st={t-0.6:.3f}:d=0.6[pic]")
    filt.append(f"[pic]pad={W}:{H}:0:{BAR}:black[base]")

    # Overlays: title, captions, end card.
    ovs = []
    title = os.path.join(tmp, "title.png")
    def draw_title(d):
        centered(d, 250, "THE DAILY", font(FONT_B, 64), (255, 255, 255, 235), spacing=14)
        centered(d, 336, plan["kicker"], font(FONT_L, 26), GOLD + (255,))
    text_png(title, draw_title, shadow=True)
    ovs.append((title, plan.get("title_in", 0.3), plan.get("title_out", 3.2)))
    off = plan["vo_offset"]
    for j, (a, b, line) in enumerate(plan["captions"]):
        p = os.path.join(tmp, f"c{j:02d}.png")
        text_png(p, lambda d, line=line: centered(d, H - BAR + 24, line, font(FONT, 27), (240, 240, 240, 255)))
        ovs.append((p, a + off, b + off + 0.25))
    card = os.path.join(tmp, "card.png")
    def draw_card(d):
        centered(d, 290, "THE DAILY", font(FONT_B, 54), (255, 255, 255, 240), spacing=12)
        centered(d, 368, plan.get("sign_off", "Every day so far is in What's New"), font(FONT_L, 22), (200, 200, 210, 255))
    text_png(card, draw_card)
    ovs.append((card, t + 0.2, total))

    n = len(clips)
    cur = "base"
    for k, (p, a, b) in enumerate(ovs):
        inputs += ["-loop", "1", "-t", f"{total:.3f}", "-i", p]
        idx = n + k
        fa = 0.35
        filt.append(f"[{idx}:v]format=rgba,fade=t=in:st={a:.3f}:d={fa}:alpha=1,fade=t=out:st={b-fa:.3f}:d={fa}:alpha=1[o{k}]")
        filt.append(f"[{cur}][o{k}]overlay=0:0:enable='between(t,{a:.3f},{b:.3f})'[b{k}]")
        cur = f"b{k}"

    # Sound: the theme under Vibey, ducked while he talks, faded at the end.
    vo_i = n + len(ovs)
    mu_i = vo_i + 1
    inputs += ["-i", rel(plan["vo"]), "-i", rel(plan["music"])]
    ms = plan.get("music_start", 0)
    filt.append(f"[{vo_i}:a]aformat=sample_rates=48000:channel_layouts=stereo,adelay={int(off*1000)}|{int(off*1000)},volume=1.6,apad[vo]")
    filt.append(f"[vo]asplit=2[vo1][vo2]")
    filt.append(f"[{mu_i}:a]aformat=sample_rates=48000:channel_layouts=stereo,atrim=start={ms},asetpts=PTS-STARTPTS,volume={plan.get('music_gain', 0.55)},afade=t=out:st={total-2.5:.3f}:d=2.5,apad[mu]")
    filt.append("[mu][vo1]sidechaincompress=threshold=0.03:ratio=6:attack=40:release=500[duck]")
    filt.append(f"[duck][vo2]amix=inputs=2:normalize=0:duration=longest,atrim=0:{total:.3f},alimiter=limit=0.9[aout]")

    out = rel(plan["out"])
    os.makedirs(os.path.dirname(out), exist_ok=True)
    fs = os.path.join(tmp, "filter.txt")
    open(fs, "w").write(";\n".join(filt))
    run(["ffmpeg", "-v", "error", "-y", *inputs, "-filter_complex_script", fs, "-map", f"[{cur}]", "-map", "[aout]",
         "-t", f"{total:.3f}", "-c:v", "libx264", "-preset", "slow", "-crf", str(plan.get("crf", 27)), "-pix_fmt", "yuv420p",
         "-c:a", "aac", "-b:a", "128k", "-movflags", "+faststart", out])
    poster = out[:-4] + ".jpg"
    run(["ffmpeg", "-v", "error", "-y", "-ss", str(plan.get("poster_at", 1.6)), "-i", out, "-frames:v", "1",
         "-vf", "scale=960:-2", "-q:v", "4", poster])
    print(f"{out}  {total:.1f}s  {os.path.getsize(out)/1e6:.1f} MB")

if __name__ == "__main__":
    main(sys.argv[1])
