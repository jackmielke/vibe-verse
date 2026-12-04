# Cuts raw ElevenLabs takes into seamless, level-matched loops for public/music/.
# Each LOOPS entry is (start, latest end) in seconds, trimmed past any fade.
# The main theme is normalised to -15 LUFS and stingers to -14 by hand (loudnorm).
import subprocess, numpy as np, os
import sys
# usage: python3 build-loops.py <raw mp3 dir> <out dir>
SRC=sys.argv[1]; OUT=sys.argv[2]; SR=44100
def load(f):
    raw=subprocess.run(['ffmpeg','-v','error','-i',f'{SRC}/{f}.mp3','-ac','2','-ar',str(SR),'-f','f32le','-'],capture_output=True).stdout
    return np.frombuffer(raw,np.float32).reshape(-1,2).copy()
def save(a,name,lufs):
    tmp=f'{OUT}/{name}.wav'
    subprocess.run(['ffmpeg','-v','error','-y','-f','f32le','-ar',str(SR),'-ac','2','-i','-',tmp],input=a.astype(np.float32).tobytes(),check=True)
    subprocess.run(['ffmpeg','-v','error','-y','-i',tmp,'-af',f'loudnorm=I={lufs}:TP=-1.5:LRA=11:linear=true','-ar',str(SR),'-c:a','libmp3lame','-b:a','128k',f'{OUT}/{name}.mp3'],check=True)
    os.remove(tmp)
H=220
def env(m):
    n=len(m)//H; e=np.log(np.mean(m[:n*H].reshape(n,H)**2,axis=1)+1e-8)
    d=np.maximum(np.diff(e,prepend=e[0]),0); return d-d.mean()
# (start, latest usable end) in seconds: the end must leave X seconds of real music after it
LOOPS={'cinema-lobby':(0,45),'city-day':(0,89),'city-night':(0,90),'deep-blue':(0,60),'loader':(0,24),'menu-hub':(0,55),'safari':(0,60),'snow-war':(0,59),'space':(1.5,58)}
X=3.0
for n,(s,e) in LOOPS.items():
    a=load(n); t=a[int(s*SR):int(min(e*SR,len(a)))]
    m=t.mean(axis=1); E=env(m); x=int(X*SR); xf=x//H
    head=E[:xf]; best=None
    hi=(len(t)-x)//H; lo=hi-int(8*SR/H)
    for L in range(lo,hi):
        seg=E[L:L+xf]; c=float(np.dot(seg,head)/(np.linalg.norm(seg)*np.linalg.norm(head)+1e-9))
        if best is None or c>best[0]: best=(c,L)
    c,Lf=best; L=Lf*H
    # the loop body is t[0:L]; t[L:L+x] is what would have followed, crossfade it into the head
    ramp=np.linspace(0,1,x,dtype=np.float32)[:,None]
    fin=np.sin(ramp*np.pi/2); fout=np.cos(ramp*np.pi/2)
    join=t[L:L+x]*fout+t[:x]*fin
    out=np.concatenate([join,t[x:L]])
    save(out,n,-17)
    print(f'{n:14s} loop {len(out)/SR:6.2f}s  seam match {c:.2f}')
