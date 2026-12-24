"""What the undersea lounge needs on top of the lounge's own textures: aged iron,
velvet, the depth gauge, sunlight through waves.

  python undersea/textures.py <out dir> [name ...]
"""
import sys, os
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
want_, sys.argv = set(sys.argv[2:]), [sys.argv[0], sys.argv[1], "nothing"]
from textures import *
want = lambda n: not want_ or n in want_
if want("iron"):
    # Riveted plate that has been wet for a century: bronze paint worn to metal, brown where water sat.
    n = 2048; a = fbm(n, n, 3, 3, 8, 11, .58); b = fbm(n, n, 7, 7, 7, 23, .6); d = fbm(n, n, 40, 40, 5, 31, .6); run = fbm(n, n, 46, 2, 6, 47, .55); e = fbm(n, n, 2, 2, 7, 59, .5)
    N = lambda x: (x-x.mean())/x.std()
    a, b, d, run, e = map(N, (a, b, d, run, e)); c = np.ones((n, n, 3), np.float32)*rgb("47382a"); c = mix(c, rgb("2b231b"), ss(-.4, 2.2, a)*.75); c = mix(c, rgb("6a5537"), ss(.1, 2.6, b+.45*d)*.5); c = mix(c, rgb("41483d"), ss(.7, 2.4, e+.4*b)*.4); c = mix(c, rgb("6f3d1c"), ss(.9, 2.4, run*.8+a*.5+d*.25)*.55)
    pit = ss(1.2, 2.6, d); c *= (1-.5*pit+.05*d)[..., None]; scr = np.zeros((n, n), np.float32)
    for k in range(700):
        x, y = rng.random(2)*n; l = rng.uniform(8, 120); t = rng.normal()*.5+(0 if k % 3 else 1.5); cv2.line(scr, (int(x), int(y)), (int(x+l*math.cos(t)), int(y+l*math.sin(t))), float(rng.uniform(.15, .8)), 1, cv2.LINE_AA)
    c = mix(c, rgb("a58a5c"), scr*.5); save("iron_c", c); save("iron_r", np.clip(.47+.07*a-.06*b+.10*pit+.09*ss(.9, 2.4, run*.8+a*.5)-.12*scr, .1, 1), 1024); save("iron_n", normal(wrapblur(b*2.2+a*3+d*.9-pit*2.2-scr*.5, .8), .42), 1024)
if want("velvet"):
    n = 1024; a = fbm(n, n, 5, 5, 6, 71, .55); b = fbm(n, n, 90, 90, 3, 73, .6); a, b = ((x-x.mean())/x.std() for x in (a, b)); save("velvet_c", np.dstack([np.clip(.80+.055*a+.035*b, 0, 1)]*3)); save("velvet_n", normal(wrapblur(b, .7)*1.2+a*1.5, .5), 512)
if want("dial"):
    s = 1024; im = Image.new("RGB", (s, s), (232, 222, 196)); g = ImageDraw.Draw(im); F = lambda k, w="700-normal": ImageFont.truetype(f"/tmp/lg/cormorant-garamond-{w}.ttf", k); C = s/2
    def at(a, r): t = math.radians(a); return C+r*math.sin(t), C-r*math.cos(t)
    for i in range(101): a = -135+2.7*i; big = i % 10 == 0; g.line([at(a, 440), at(a, 440-(62 if big else 40 if i % 5 == 0 else 24))], fill=(28, 24, 20), width=9 if big else 4)
    for i in range(0, 101, 10): g.text(at(-135+2.7*i, 330), str(i), font=F(70), fill=(28, 24, 20), anchor="mm")
    g.text((C, C-150), "DEPTH", font=F(58), fill=(28, 24, 20), anchor="mm"); g.text((C, C+160), "metres under the keel", font=F(44, "500-italic"), fill=(28, 24, 20), anchor="mm")
    t = -135+2.7*12; g.polygon([at(t, 400), at(t+90, 15), at(t+180, 90), at(t-90, 15)], fill=(150, 34, 22)); g.ellipse([C-34, C-34, C+34, C+34], fill=(60, 44, 24)); save("dial_c", np.asarray(im, np.float32)/255)
if want("caustics"):
    # Sunlight through a patch of waves that tiles: where every ray lands, counted. Two depths of focus, and the waves' slopes.
    N = 1024; k = np.fft.fftfreq(N)*N; kx, ky = np.meshgrid(k, k); K = np.hypot(kx, ky); K[0, 0] = 1; P = np.exp(-(4.2/K)**2)*K**-3.3*np.exp(-(K/60)**2); P[0, 0] = 0; H = np.sqrt(P)*(rng.normal(size=K.shape)+1j*rng.normal(size=K.shape)); h = np.fft.ifft2(H).real; H /= h.std(); m = 3; out = []
    for foc in (.0060, .0105):
        up = np.zeros((N*m, N*m), complex); q = np.r_[0:N//2, N*m-N//2:N*m]; up[np.ix_(q, q)] = H; sx, sy = np.fft.ifft2(1j*np.fft.fftfreq(N*m)[None]*N*m*up).real*m*m, np.fft.ifft2(1j*np.fft.fftfreq(N*m)[:, None]*N*m*up).real*m*m; s0 = sx.std()
        y, x = np.mgrid[0:N*m, 0:N*m].astype(np.float32)/(N*m); u = (x+sx/s0*foc) % 1*N; v = (y+sy/s0*foc) % 1*N; i, j = u.astype(int), v.astype(int); fu, fv = u-i, v-j; c = np.zeros(N*N)
        for a, b, w in ((0, 0, (1-fu)*(1-fv)), (1, 0, fu*(1-fv)), (0, 1, (1-fu)*fv), (1, 1, fu*fv)): c += np.bincount((((j+b) % N)*N+(i+a) % N).ravel(), w.ravel(), N*N)
        out.append(wrapblur((c.reshape(N, N)/(m*m)).astype(np.float32), .8)); print("focus", foc, out[-1].max())
    ht = h/h.std(); save("caustics", np.dstack([np.sqrt(np.clip(o/9, 0, 1)) for o in out]+[np.clip(.5+ht/7, 0, 1)]))
if want("polyp"):   # skin of the reef: thousands of little cups. R, G lean, B height; tiles
    from scipy.spatial import cKDTree
    N = 512; rng = np.random.default_rng(9); g = 26; p = (np.stack(np.meshgrid(np.arange(g), np.arange(g)), -1).reshape(-1, 2)+rng.uniform(.1, .9, (g*g, 2)))/g % 1; q = np.stack(np.meshgrid((np.arange(N)+.5)/N, (np.arange(N)+.5)/N), -1).reshape(-1, 2); d, _ = cKDTree(p, boxsize=1).query(q, k=2); a = (d[:, 0]*g).reshape(N, N); e = ((d[:, 1]-d[:, 0])*g).reshape(N, N)
    h = np.clip(e*2.2, 0, 1)**.6*.8-np.exp(-(a/.17)**2)*.55; f = np.fft.fftfreq(N)*N; K = np.hypot(*np.meshgrid(f, f)); n = np.fft.ifft2(np.fft.fft2(rng.normal(size=(N, N)))*np.exp(-(K/70)**2)/np.maximum(K, 3)**.9).real; h = h+n/n.std()*.13; gx = (np.roll(h, -1, 1)-np.roll(h, 1, 1))*2.2; gy = -(np.roll(h, -1, 0)-np.roll(h, 1, 0))*2.2; l = np.sqrt(gx*gx+gy*gy+1); save("polyp", np.dstack([.5-gx/l/2, .5-gy/l/2, np.clip((h-h.min())/np.ptp(h), 0, 1)]))
