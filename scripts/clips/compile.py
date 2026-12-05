"""Cut a music compilation from clip-library clips, every cut on the beat.

    python3 scripts/clips/compile.py scripts/clips/compilations/<name>.json [out.mp4]

The edit list (JSON):
  music   path to the bed (an mp3 in public/music works)
  bpm     tempo of the bed; phase = seconds of the first beat (may be < 0)
  shots   [[clip id, beats, start offset s], ...]  played back to back
  open    optional {"title": ..., "sub": ...} lower third over the first shot
  end     optional {"title": ..., "sub": ..., "beats": n} card over the last n beats
  fade    seconds of audio and picture fade at the end (default 2.5)

Clips come from /mnt/project-files/clip-library/clips/<id>.mp4 (1280x720, 24 fps).
Cuts land on the nearest frame to each beat (cumulative, so nothing drifts).
"""
import json
import os
import subprocess
import sys
import tempfile

from PIL import Image, ImageDraw, ImageFilter, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
FONTS = os.path.join(HERE, "..", "studio", "fonts")
CLIPS = "/mnt/project-files/clip-library/clips"
FPS = 24
W, H = 1280, 720


def card(path, title, sub, centre):
    """A transparent PNG with a soft-shadowed title (and sub line)."""
    im = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    big = ImageFont.truetype(os.path.join(FONTS, "BigShoulders-Bold.ttf"), 96 if centre else 60)
    small = ImageFont.truetype(os.path.join(FONTS, "Fredoka-Medium.ttf"), 30 if centre else 24)
    d = ImageDraw.Draw(im)
    tw = d.textlength(title, font=big)
    sw = d.textlength(sub or "", font=small)
    if centre:
        x0, y0 = (W - tw) / 2, H / 2 - 70
        sx, sy = (W - sw) / 2, H / 2 + 40
    else:
        x0, y0 = 56, H - 150
        sx, sy = 60, H - 78
    sh = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    ds = ImageDraw.Draw(sh)
    ds.text((x0 + 3, y0 + 4), title, font=big, fill=(0, 0, 0, 200))
    if sub:
        ds.text((sx + 2, sy + 3), sub, font=small, fill=(0, 0, 0, 200))
    sh = sh.filter(ImageFilter.GaussianBlur(6))
    im = Image.alpha_composite(sh, im)
    d = ImageDraw.Draw(im)
    d.text((x0, y0), title, font=big, fill=(255, 255, 255, 255))
    if sub:
        d.text((sx, sy), sub, font=small, fill=(255, 226, 120, 255))
    im.save(path)


def main():
    spec = json.load(open(sys.argv[1]))
    out = sys.argv[2] if len(sys.argv) > 2 else spec["out"]
    P = 60.0 / spec["bpm"]
    phase = spec.get("phase", 0.0)
    fade = spec.get("fade", 2.5)
    tmp = tempfile.mkdtemp(prefix="comp-")
    beat = 0
    frame = 0
    parts = []
    for n, (cid, beats, off) in enumerate(spec["shots"]):
        beat += beats
        end_f = round(max(0.0, beat * P + phase) * FPS)
        nf = end_f - frame
        frame = end_f
        src = os.path.join(CLIPS, f"{cid}.mp4")
        part = os.path.join(tmp, f"{n:03d}.mp4")
        # loop the clip if a shot asks for more than it holds
        subprocess.run(
            ["ffmpeg", "-v", "error", "-y", "-stream_loop", "-1", "-ss", str(off), "-i", src,
             "-frames:v", str(nf), "-an", "-vf", f"fps={FPS},scale={W}:{H},setsar=1",
             "-c:v", "libx264", "-preset", "veryfast", "-crf", "14", "-pix_fmt", "yuv420p", part],
            check=True)
        parts.append(part)
    total = frame / FPS
    lst = os.path.join(tmp, "list.txt")
    open(lst, "w").write("".join(f"file '{p}'\n" for p in parts))
    joined = os.path.join(tmp, "joined.mp4")
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "concat", "-safe", "0", "-i", lst,
                    "-c", "copy", joined], check=True)

    inputs = ["-i", joined, "-i", spec["music"]]
    chain = "[0:v]null[v0]"
    last = "v0"
    k = 2
    if spec.get("open"):
        o = spec["open"]
        png = os.path.join(tmp, "open.png")
        card(png, o["title"], o.get("sub"), False)
        first = spec["shots"][0][1] * P + phase
        inputs += ["-loop", "1", "-t", str(total), "-i", png]
        chain += (f";[{k}:v]format=rgba,fade=in:st=0.6:d=0.6:alpha=1,"
                  f"fade=out:st={first - 0.8:.3f}:d=0.6:alpha=1[o];[{last}][o]overlay=0:0[v{k}]")
        last = f"v{k}"
        k += 1
    if spec.get("end"):
        e = spec["end"]
        png = os.path.join(tmp, "end.png")
        card(png, e["title"], e.get("sub"), True)
        st = total - e.get("beats", 8) * P
        inputs += ["-loop", "1", "-t", str(total), "-i", png]
        chain += (f";[{k}:v]format=rgba,fade=in:st={st:.3f}:d=0.8:alpha=1[e];"
                  f"[{last}][e]overlay=0:0[v{k}]")
        last = f"v{k}"
        k += 1
    chain += f";[{last}]fade=out:st={total - fade:.3f}:d={fade}[vout]"
    chain += f";[1:a]atrim=0:{total:.3f},afade=out:st={total - fade:.3f}:d={fade}[aout]"
    subprocess.run(["ffmpeg", "-v", "error", "-y", *inputs, "-filter_complex", chain,
                    "-map", "[vout]", "-map", "[aout]", "-t", f"{total:.3f}",
                    "-c:v", "libx264", "-preset", "slow", "-crf", "22", "-maxrate", "4500k", "-bufsize", "9M", "-pix_fmt", "yuv420p",
                    "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", out], check=True)
    print(f"{out}: {len(parts)} shots, {total:.1f}s")


if __name__ == "__main__":
    main()
