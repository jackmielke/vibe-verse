"""The evening outside: clouds ray marched into the physical skies.

  python sky.py <work dir> [fast]

Writes for golden and blue:
  sky_<n>.exr       the whole sphere, scene linear, in Blender's equirect
                    convention (what lights the room in Cycles)
  skywin_<n>.npy    the half the windows see (azimuth +-95 degrees round -X,
                    elevation -1..62), what the browser shows
The sea half of the sphere is a plain dark reflection of the sky, enough to
light the ceiling; the browser draws its own water.
"""
import sys, math, os
import numpy as np, numba as nb, OpenEXR
W = sys.argv[1]; FAST = len(sys.argv) > 2

# Sun: seen through the glass wall (which faces -X), a little to the right.
SUN_AZ = math.pi - math.radians(16)      # azimuth of the sun, atan2(y, x)
SUN_EL = {"golden": math.radians(6.0), "blue": math.radians(-4.0)}

@nb.njit(fastmath=True, inline="always")
def h3(x, y, z):
    n = (x * 374761393 + y * 668265263 + z * 1274126177) & 0xFFFFFFFF
    n = ((n ^ (n >> 13)) * 1274126177) & 0xFFFFFFFF
    return ((n ^ (n >> 16)) & 0xFFFFFF) / 16777215.0

@nb.njit(fastmath=True)
def vn(x, y, z):
    ix = math.floor(x); iy = math.floor(y); iz = math.floor(z)
    fx = x - ix; fy = y - iy; fz = z - iz
    ix = int(ix); iy = int(iy); iz = int(iz)
    ux = fx*fx*fx*(fx*(fx*6-15)+10); uy = fy*fy*fy*(fy*(fy*6-15)+10); uz = fz*fz*fz*(fz*(fz*6-15)+10)
    a = h3(ix,iy,iz)*(1-ux)+h3(ix+1,iy,iz)*ux; b = h3(ix,iy+1,iz)*(1-ux)+h3(ix+1,iy+1,iz)*ux
    c = h3(ix,iy,iz+1)*(1-ux)+h3(ix+1,iy,iz+1)*ux; d = h3(ix,iy+1,iz+1)*(1-ux)+h3(ix+1,iy+1,iz+1)*ux
    return (a*(1-uy)+b*uy)*(1-uz)+(c*(1-uy)+d*uy)*uz

@nb.njit(fastmath=True)
def worley(x, y, z):
    ix = int(math.floor(x)); iy = int(math.floor(y)); iz = int(math.floor(z))
    m = 9.0
    for i in range(-1, 2):
        for j in range(-1, 2):
            for k in range(-1, 2):
                a = ix+i; b = iy+j; c = iz+k
                dx = a+h3(a,b,c)-x; dy = b+h3(a+57,b,c)-y; dz = c+h3(a,b+113,c)-z
                d = dx*dx+dy*dy+dz*dz
                if d < m: m = d
    return math.sqrt(m)

@nb.njit(fastmath=True)
def fbm(x, y, z, o):
    s = 0.0; a = 0.5; t = 0.0
    for i in range(o):
        s += a*vn(x, y, z); t += a; a *= 0.5
        x = x*2.03+17.1; y = y*2.03+9.2; z = z*2.03+3.7
    return s/t

BASE = 1900.0; TOP = 2650.0
@nb.njit(fastmath=True)
def dens(x, y, z, fine):
    hh = (z-BASE)/(TOP-BASE)
    if hh <= 0 or hh >= 1: return 0.0
    # Streets of cloud lying across the wind, with open sky between them.
    wx = x + 900*(vn(x*0.0002, y*0.0002, 5.5)-0.5)*2
    cov = fbm(wx*0.00011+3.3, y*0.00007+8.1, 1.7, 3)
    cov = (cov-0.47)*3.6
    if cov <= -0.35: return 0.0
    shape = fbm(wx*0.0011, y*0.0008, z*0.0013, 3)
    prof = min(1.0, hh*6.0)*(1-hh)**0.6
    d = (shape-0.52)*2.6 + cov - (1-prof)*0.75
    if d <= 0: return 0.0
    if fine:
        w = worley(x*0.0036, y*0.0036, z*0.0045)*0.6+worley(x*0.0088, y*0.0088, z*0.01)*0.28+fbm(x*0.02,y*0.02,z*0.02,2)*0.12
        d -= w*0.62*(1-min(1.0, d*0.55))
        if d <= 0: return 0.0
    return min(1.0, d)*0.0075

@nb.njit(fastmath=True)
def cirrus(x, y):
    x *= 0.001; y *= 0.001
    wx = fbm(x*0.07, y*0.07, 2.2, 5)-0.5; wy = fbm(x*0.07+31, y*0.07, 7.7, 5)-0.5
    u = x*0.86+y*0.51+wx*8; v = -x*0.51+y*0.86+wy*4.5
    a = fbm(u*0.06, v*0.55, 3.1, 4)*0.62+fbm(u*0.22, v*2.3, 6.1, 5)*0.38
    m = fbm(x*0.045+4, y*0.045+1, 9.4, 4)
    puff = fbm(u*1.1, v*1.7, 1.4, 4)
    t = max(0.0, a-0.44)*1.6*max(0.0, min(1.0, (m-0.45)*5.0))*(0.45+1.1*puff)
    return t

@nb.njit(fastmath=True)
def hg(c, g): return (1-g*g)/(4*math.pi*max(1e-4,(1+g*g-2*g*c))**1.5)

@nb.njit(fastmath=True)
def samp(img, u, v):
    H, Wd, _ = img.shape
    x = (u % 1.0)*Wd-0.5; y = min(max(v*H-0.5, 0.0), H-1.001)
    ix = int(math.floor(x)); iy = int(y); fx = x-ix; fy = y-iy
    x0 = ix % Wd; x1 = (ix+1) % Wd; y1 = min(iy+1, H-1)
    r = np.zeros(3)
    for c in range(3):
        r[c] = (img[iy,x0,c]*(1-fx)+img[iy,x1,c]*fx)*(1-fy)+(img[y1,x0,c]*(1-fx)+img[y1,x1,c]*fx)*fy
    return r

@nb.njit(fastmath=True)
def ray(base, az, el, sun_az, sun_el, sunE, amb, cirE, steps, jit):
    da = az-sun_az
    b = samp(base, 0.5+da/(2*math.pi), 0.5-el/math.pi)
    if el <= 0.0006: return b
    ce = math.cos(el); se = math.sin(el)
    dx = ce*math.cos(az); dy = ce*math.sin(az)
    sx = math.cos(sun_el)*math.cos(sun_az); sy = math.cos(sun_el)*math.sin(sun_az); sz = math.sin(sun_el)
    cs = dx*sx+dy*sy+se*sz
    # Earth curves away: use an effective elevation for far layers.
    R = 6371000.0
    def_t = lambda h: 0.0
    # cirrus
    h = 8200.0
    t = -R*se+math.sqrt(R*R*se*se+2*R*h+h*h)
    tau = cirrus(t*dx, t*dy)*min(1.0, 0.35/max(0.12, se))
    a = 1-math.exp(-tau)
    ph = hg(cs, 0.72)*0.75+hg(cs, 0.1)*0.35
    air = math.exp(-t/160000.0)
    for c in range(3):
        L = cirE[c]*ph + amb[c]*0.55
        b[c] = b[c]*(1-a*0.75*air)+L*a*air
    # low clouds
    t0 = -R*se+math.sqrt(R*R*se*se+2*R*BASE+BASE*BASE)
    t1 = -R*se+math.sqrt(R*R*se*se+2*R*TOP+TOP*TOP)
    if t0 > 120000: return b
    t1 = min(t1, t0+16000)
    n = steps; ds = (t1-t0)/n
    T = 1.0; Lx = np.zeros(3); tm = 0.0; wsum = 0.0
    ph1 = hg(cs, 0.78)*0.7+hg(cs, -0.15)*0.3
    for i in range(n):
        tt = t0+(i+jit)*ds
        z = se*tt+tt*tt*ce*ce/(2*R)
        x = dx*tt; y = dy*tt
        d = dens(x, y, z, True)
        if d <= 0: continue
        od = 0.0; st = 45.0; q = 0.0
        for j in range(7):
            q += st*0.5
            od += dens(x+sx*q, y+sy*q, z+max(sz,0.03)*q, j < 3)*st
            q += st*0.5; st *= 1.75
        hh = (z-BASE)/(TOP-BASE)
        ms = math.exp(-od)*ph1 + 0.45*math.exp(-od*0.35)*0.11 + 0.22*math.exp(-od*0.12)*0.085
        k = math.exp(-d*ds)
        w = T*(1-k)
        for c in range(3):
            Lx[c] += w*(sunE[c]*ms*(1-math.exp(-d*260))*1.35 + amb[c]*(0.35+0.65*hh))
        tm += w*tt; wsum += w
        T *= k
        if T < 0.01: break
    if wsum > 0:
        tm /= wsum
        air = math.exp(-tm/52000.0)
        for c in range(3):
            b[c] = b[c]*(1-(1-T)*air)+Lx[c]*air
    return b

@nb.njit(parallel=True, fastmath=True)
def render(base, az0, az1, el0, el1, w, h, sun_az, sun_el, sunE, amb, cirE, steps):
    out = np.zeros((h, w, 3), np.float32)
    for j in nb.prange(h):
        el = el1+(el0-el1)*(j+0.5)/h
        for i in range(w):
            az = az0+(az1-az0)*(i+0.5)/w
            r = ray(base, az, el, sun_az, sun_el, sunE, amb, cirE, steps, h3(i, j, 7))
            for c in range(3): out[j,i,c] = r[c]
    return out

def load(p):
    ch = OpenEXR.File(p).channels()
    return (ch.get("RGB") or ch.get("RGBA")).pixels[..., :3].astype(np.float64)

def save(p, a):
    OpenEXR.File({"compression": OpenEXR.ZIP_COMPRESSION, "type": OpenEXR.scanlineimage}, {"RGB": a.astype(np.float32)}).write(p)

LIGHT = {
    # sun colour on the clouds, the sky's fill on them, sun colour on the cirrus
    "golden": (np.array([340., 172., 66.]), np.array([2.6, 2.0, 2.1]), np.array([215., 122., 58.])),
    "blue": (np.array([0.10, 0.035, 0.03]), np.array([0.012, 0.015, 0.032]), np.array([1.1, 0.34, 0.30])),
}
S = 4 if FAST else 1
for n in ("golden", "blue"):
    base = load(f"{W}/skybase_{n}.exr")
    sunE, amb, cirE = LIGHT[n]
    # Browser strip: azimuth runs right to left as seen from inside, so u grows with the angle clockwise.
    win = render(base, math.pi+math.radians(95), math.pi-math.radians(95), math.radians(-1), math.radians(62), 4096//S, 1358//S, SUN_AZ, SUN_EL[n], sunE, amb, cirE, 56)
    np.save(f"{W}/skywin_{n}.npy", win)
    if FAST: continue
    full = render(base, math.pi, -math.pi, -math.pi/2, math.pi/2, 2048, 1024, SUN_AZ, SUN_EL[n], sunE, amb, cirE, 32)
    # The sea: a rough mirror of the sky, darker straight down.
    H = 1024
    up = full[:512][::-1]
    import cv2
    refl = cv2.GaussianBlur(np.concatenate([up]*3, 1), (0, 0), 22)[:, 2048:4096]
    e = (np.arange(512)+0.5)/512*np.pi/2
    F = 0.03+0.97*(1-np.sin(np.maximum(e, 0.10)))**5
    deep = np.array([0.012, 0.03, 0.04])*up.mean((0, 1))
    full[512:] = refl*F[:, None, None]+deep
    save(f"{W}/sky_{n}.exr", full)
