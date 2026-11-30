"""Cut a Vibe Life episode from filmed cutscene frames, the Kokoro voice lines and a music bed.

    python3 scripts/film/vibelife-edit.py <lines.json> <frames root> <voice dir> <music> <out.mp4> "<Episode title>"

<lines.json> is the cuts in order with their lines (dumped from the episode's
`*_CUTS` with vite-node); <frames root>/<cut id>/00001.jpg... are what
`scripts/story-shot.mjs --film` writes; <voice dir> is `scripts/film/vo.py`
output. A voice starts at its line's `at`, pushed later only if the line
before has not finished, and the subtitle follows the voice.
"""
import json, os, subprocess, sys

LINES, ROOT, VO, MUSIC, OUT, TITLE = sys.argv[1:7]
FPS = int(os.environ.get("FPS", "12"))
W, H = 1280, 720
TMP = "/tmp/vl-edit"
os.makedirs(TMP, exist_ok=True)
FONT = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"
CAST = {"vibey": ("Vibey", "2dd4a8"), "pip": ("Pip", "ffa64d"), "scrap": ("Scrap", "c9b48a"), "toadstool": ("Toadstool", "ff6b6b"),
        "cow": ("Cow", "f2f2f2"), "pug": ("Pug", "ffd9b3"), "wizard": ("The Wizard", "a78bfa"), "bones": ("Bones", "eaeaf0"),
        "dusty": ("Dusty", "ff9f7a"), "legion": ("Penguin Inspector", "9ec9ff"), "inspector": ("The Grand Inspector", "c7ced9"),
        "narrator": ("", "ffd23f")}


def run(cmd):
    subprocess.run(cmd, check=True)


def dur(f):
    return float(subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", f], capture_output=True, text=True).stdout)


cuts = json.load(open(LINES))

# ---- Picture: a title over black, then each cut, cross-faded --------------------
TITLE_LEN = 4.0
title = f"{TMP}/title.mp4"
esc = TITLE.replace(":", "\\:").replace("'", "’")
run(["ffmpeg", "-y", "-loglevel", "error", "-f", "lavfi", "-i", f"color=c=black:s={W}x{H}:r=24:d={TITLE_LEN}", "-vf",
     f"drawtext=fontfile={FONT}:text='VIBE LIFE':fontcolor=0x2dd4a8:fontsize=96:x=(w-tw)/2:y=h*0.38,"
     f"drawtext=fontfile={FONT}:text='{esc}':fontcolor=0xffd23f:fontsize=40:x=(w-tw)/2:y=h*0.56,"
     f"fade=in:0:12,fade=out:st={TITLE_LEN - 0.7}:d=0.7", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "18", title])
segs = [(title, TITLE_LEN)]
for c in cuts:
    d = f"{ROOT}/{c['id']}"
    n = len([f for f in os.listdir(d) if f.endswith(".jpg")])
    length = n / FPS
    out = f"{TMP}/{c['id']}.mp4"
    last = c is cuts[-1]
    run(["ffmpeg", "-y", "-loglevel", "error", "-framerate", str(FPS), "-i", f"{d}/%05d.jpg", "-vf",
         f"scale={W}:{H}:flags=lanczos,minterpolate=fps=24:mi_mode=blend,fade=in:0:10" + ("" if last else f",fade=out:st={length - 0.4:.2f}:d=0.4"),
         "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "18", out])
    segs.append((out, length))
    c["start"] = sum(s[1] for s in segs[:-1])
with open(f"{TMP}/list.txt", "w") as f:
    for s, _ in segs:
        f.write(f"file '{s}'\n")
video = f"{TMP}/video.mp4"
run(["ffmpeg", "-y", "-loglevel", "error", "-f", "concat", "-safe", "0", "-i", f"{TMP}/list.txt", "-c", "copy", video])
vid_len = dur(video)

# ---- Sound and subtitles ----------------------------------------------------------
events = []
for c in cuts:
    for i, l in enumerate(c["lines"]):
        f = f"{VO}/{c['id']}-{i:02d}-{l['who']}.wav"
        events.append((c["start"] + l["at"], f, l["who"], l["text"]))
ev = []
free = 0.0
for st, f, who, text in sorted(events):
    length = dur(f)
    st = max(st, free + 0.15)
    free = st + length
    ev.append((st, f, who, text, length))
total = max(vid_len, free + 1.5) + 2.5  # hold the last frame under the end card


def ts(t):
    return f"{int(t // 3600)}:{int(t % 3600 // 60):02d}:{t % 60:05.2f}"


def bgr(h):
    return f"&H00{h[4:6]}{h[2:4]}{h[0:2]}&"


ass = ["[Script Info]", "ScriptType: v4.00+", f"PlayResX: {W}", f"PlayResY: {H}", "", "[V4+ Styles]",
       "Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding",
       "Style: Line,DejaVu Sans,32,&H00FFFFFF,&H00FFFFFF,&H00000000,&H80000000,0,0,0,0,100,100,0,0,1,2.4,0,2,80,80,30,1",
       "Style: Card,DejaVu Sans,30,&H00FFFFFF,&H00FFFFFF,&H00000000,&H00000000,1,0,0,0,100,100,2,0,1,0,0,5,80,80,0,1",
       "", "[Events]", "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text"]
inputs, filters = [], []
for i, (st, f, who, text, length) in enumerate(ev):
    end = st + max(length + 0.45, 1.4)
    if i + 1 < len(ev):
        end = min(end, ev[i + 1][0] - 0.05)
    name, col = CAST.get(who, (who.title(), "ffffff"))
    body = ("{\\i1\\c" + bgr(col) + "}" + text) if who == "narrator" else ("{\\b1\\c" + bgr(col) + "}" + name + "  {\\b0\\c&H00FFFFFF&}" + text)
    ass.append(f"Dialogue: 0,{ts(st)},{ts(end)},Line,,0,0,0,,{body}")
    inputs += ["-i", f]
    ms = int(st * 1000)
    filters.append(f"[{i + 1}:a]aresample=44100,aformat=channel_layouts=stereo,adelay={ms}|{ms}[a{i}]")
card0 = total - 3.4
ass.append(f"Dialogue: 1,{ts(card0)},{ts(total)},Card,,0,0,0,,{{\\fad(500,0)\\c{bgr('2dd4a8')}\\fs64}}VIBE LIFE\\N{{\\fs28\\c&H00FFFFFF&}}Penguin Legion designed by Kai Mielke")
open(f"{TMP}/subs.ass", "w").write("\n".join(ass) + "\n")
n = len(ev)
fc = (";".join(filters) + ";" + "".join(f"[a{i}]" for i in range(n)) + f"amix=inputs={n}:normalize=0:dropout_transition=0[vo];"
      f"[{n + 1}:a]aloop=loop=-1:size=2e9,atrim=0:{total:.2f},volume=0.14,afade=in:0:3,afade=out:st={total - 3:.2f}:d=3[mu];"
      f"[vo]asplit=2[vo1][vo2];[mu][vo2]sidechaincompress=threshold=0.04:ratio=4:attack=40:release=500[duck];"
      f"[vo1][duck]amix=inputs=2:normalize=0,loudnorm=I=-16:TP=-1.5[aout];"
      f"[0:v]tpad=stop_mode=clone:stop_duration={total - vid_len + 0.05:.2f},"
      f"drawbox=x=0:y=0:w=iw:h=ih*0.07:color=black:t=fill,drawbox=x=0:y=ih*0.93:w=iw:h=ih*0.07:color=black:t=fill,"
      f"drawbox=x=0:y=0:w=iw:h=ih:color=black@0.55:t=fill:enable='gte(t,{card0:.2f})',"
      f"subtitles={TMP}/subs.ass,fade=out:st={total - 0.8:.2f}:d=0.8[vout]")
run(["ffmpeg", "-y", "-loglevel", "error", "-i", video] + inputs + ["-i", MUSIC, "-filter_complex", fc, "-map", "[vout]", "-map", "[aout]",
     "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "20", "-preset", "medium", "-c:a", "aac", "-b:a", "160k", "-movflags", "+faststart", OUT])
print(OUT, f"{dur(OUT):.1f}s")
