"""Builds every sound in public/assets/sfx, plus manifest.json and CREDITS.md.

Synthesised here, or edited from CC0 recordings in one npm package:
    mkdir -p /tmp/npm && cd /tmp/npm      # any folder outside the repo
    npm pack game-sound-effects@0.2.6     -> unpack to <sources>/game-sound-effects/package
Needs numpy, scipy and ffmpeg.
    python art/sound/build.py [--sources /tmp/npm] [--only radio_loop,fire_loop]

Loops: the audio between loopStart and loopEnd is exactly periodic, and real
periodic audio is written on both sides of it. MP3 padding, which differs between
browsers, shifts the whole file, so the seam stays clean without gapless support.
"""
import argparse, json, os, subprocess
import numpy as np
from scipy.signal import butter, sosfilt, fftconvolve, lfilter

SR = 44100
HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.normpath(os.path.join(HERE, "../../public/assets/sfx"))
ap = argparse.ArgumentParser()
ap.add_argument("--sources", default="/tmp/npm")
ap.add_argument("--only", default="")
args = ap.parse_args()
G = f"{args.sources}/game-sound-effects/package/public/sounds"
rng = np.random.default_rng(1)

# ------------------------------------------------------------------ toolbox
n_ = lambda s: int(round(s * SR))
T = lambda s: np.arange(n_(s)) / SR
db = lambda d: 10 ** (d / 20)
noise = lambda s: rng.standard_normal(n_(s))

def filt(x, kind, f, order=2):
    return sosfilt(butter(order, f, kind, fs=SR, output="sos"), x, axis=0)
lp = lambda x, f, o=2: filt(x, "low", f, o)
hp = lambda x, f, o=2: filt(x, "high", f, o)
bp = lambda x, a, b, o=2: filt(x, "band", [a, b], o)

def modes(s, *fda, jitter=0.0):
    """Sum of decaying sines: (frequency, time to -60 dB, amplitude)."""
    t = T(s); y = np.zeros(len(t))
    for f, d, a in fda:
        f *= 1 + jitter * rng.uniform(-1, 1)
        y += a * np.exp(-6.9 * t / d) * np.sin(2 * np.pi * f * t + rng.uniform(0, .6))
    return y * np.minimum(1, t / .0004)

def burst(s, decay, attack=.0005):
    t = T(s); return noise(s) * np.exp(-6.9 * t / decay) * np.minimum(1, t / attack)

def put(mix, x, t, g=1.0):
    i = n_(t); e = min(len(mix), i + len(x)); k = min(len(x) // 4, 700)
    x = np.concatenate([x[:-k], x[-k:] * np.linspace(1, 0, k)]) if k else x      # no hard stops
    if e > i: mix[i:e] += g * x[: e - i]
    return mix

def wrap(mix, x, t, g=1.0):
    """Add x to a loop, wrapping its tail round to the start."""
    np.add.at(mix, (n_(t) + np.arange(len(x))) % len(mix), g * x)

def src(path, rate=1.0):
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", f"{G}/{path}.mp3", "-f", "f32le", "-ac", "1",
                          "-ar", str(SR), "-"], capture_output=True, check=True).stdout
    x = np.frombuffer(raw, np.float32).astype(float)
    return speed(x, rate) if rate != 1 else x

def speed(x, rate):
    """Play x at a rate (scalar, or one value per output sample)."""
    pos = np.arange(0, len(x) - 1, rate) if np.isscalar(rate) else np.cumsum(rate) - rate[0]
    return np.interp(pos, np.arange(len(x)), x)

def cut(x, a, b, fi=.002, fo=.02):
    y = x[n_(a):n_(b)].copy(); return fades(y, fi, fo)

def fades(y, fi=.001, fo=.02):
    i, o = max(1, n_(fi)), max(1, n_(fo))
    shape = (-1,) + (1,) * (y.ndim - 1)
    y[:i] *= np.linspace(0, 1, i).reshape(shape)
    y[-o:] *= (np.cos(np.linspace(0, np.pi, o)) * .5 + .5).reshape(shape)
    return y

unit = lambda x: x / (np.abs(x).max() + 1e-12)
rmsn = lambda x: x / (np.sqrt(np.mean(x ** 2)) + 1e-12)

def seamless(x, L, X):
    """L seconds of periodic audio from L+X seconds, by an equal power crossfade."""
    a, b = n_(L), n_(X); y = x[:a].copy(); w = np.linspace(0, np.pi / 2, b)
    if y.ndim == 2: w = w[:, None]
    y[:b] = x[:b] * np.sin(w) + x[a:a + b] * np.cos(w)
    return y

def slow(L, lo, hi, cycles=5):
    """Slow periodic random curve in [lo, hi] over L seconds."""
    t = T(L) / L; y = sum(rng.uniform(.4, 1) / k ** .5 * np.sin(2 * np.pi * (k * t + rng.random())) for k in range(1, cycles + 1))
    y = (y - y.min()) / (y.max() - y.min()); return lo + (hi - lo) * y

def tones(L, *fa):
    """Steady tones rounded to whole cycles in L, so they loop."""
    t = T(L); return sum(a * np.sin(2 * np.pi * round(f * L) / L * t + rng.uniform(0, 6)) for f, a in fa)

def impulse(rt=.28, bright=4500, early=((.0043, .5), (.0071, .42), (.0113, .33), (.0167, .24))):
    ir = lp(noise(rt) * np.exp(-6.9 * T(rt) / rt), bright) * .12
    ir[: n_(.008)] *= np.linspace(0, 1, n_(.008))
    for t, a in early: ir[n_(t)] += a * rng.choice([-1, 1])
    return hp(ir, 180, 1)
ROOM = impulse()

def room(x, wet=.18, ir=None):
    ir = ROOM if ir is None else ir
    w = fftconvolve(x, ir); y = np.zeros(len(w)); y[: len(x)] = x
    return y + wet * w

# ------------------------------------------------------------------ registry
SOUNDS, CREDIT = {}, {}
SYNTH = ("Synthesised by art/sound/build.py", "Knock Knock project", "original work")
def oga(slug, what): return (f"“{what}”, opengameart.org/content/{slug}, via npm game-sound-effects", "OpenGameArt contributor (the package records the page, not the name)", "CC0 1.0")
def fs(i, by, what): return (f"“{what}”, freesound.org/s/{i} (FSD50K), via npm game-sound-effects", by, "CC0 1.0")
def ken(pack): return (f"{pack}, kenney.nl, via npm game-sound-effects", "Kenney", "CC0 1.0")

def sound(id, lufs, loop=False, credit=(), kbps=80):
    """lufs: how loud this should be in the room; becomes the manifest gain."""
    def deco(fn): SOUNDS[id] = (fn, lufs, loop, kbps); CREDIT[id] = list(credit) or [SYNTH]; return fn
    return deco

# ------------------------------------------------------------------ switches
BREAKER = oga("sfx-circuit-breaker", "Circuit Breaker"); LEVER = [BREAKER, SYNTH]

def bakelite(up, v):
    """Recorded breaker toggle, thickened with a hollow bakelite body and its spring."""
    m = np.zeros(n_(.34)); r = [1, .95, 1.045][v] * (.86 if up else .78)
    f = 1.0 if up else .84
    put(m, unit(hp(src("opengameart/lever-1" if up else "opengameart/lever-2", r), 90)), .012, .8)
    t0 = .024 / r                                    # where the recording's snap lands
    put(m, modes(.2, (212 * f, .075, .55), (437 * f, .055, .4), (905 * f, .032, .3), (1630 * f, .018, .22), (2890 * f, .011, .14), jitter=.03), t0, .9)
    put(m, bp(burst(.03, .008), 1200, 6500), t0, .16)
    put(m, bp(burst(.012, .005), 2200, 7000), max(0, t0 - .022), .07)       # spring takes up
    put(m, modes(.2, (3420 * f, .11, .02), (4710 * f, .08, .012)), t0 + .002)
    put(m, modes(.05, (560 * f, .025, .2), (1240 * f, .015, .1)), t0 + rng.uniform(.026, .034), .5)
    return room(m, .12)
@sound("switch_on", -26.5, credit=LEVER)
def _(): return [bakelite(True, v) for v in range(3)]
@sound("switch_off", -27.5, credit=LEVER)
def _(): return [bakelite(False, v) for v in range(3)]

@sound("fuse_trip", -17, credit=[SYNTH, BREAKER, ken("Impact Sounds")], kbps=112)
def _():
    m = np.zeros(n_(1.7)); t = T(.5)
    thump = np.sin(2 * np.pi * np.cumsum(52 + 120 * np.exp(-t / .022)) / SR) * np.exp(-6.9 * t / .3) * np.minimum(1, t / .0015)
    put(m, thump, .004, 1.0)
    put(m, lp(burst(.3, .13), 2600), .003, .55)
    put(m, bp(burst(.05, .02), 900, 7000), .003, .5)
    arc = hp(noise(.24), 700) * (np.abs(np.sin(2 * np.pi * 50 * T(.24))) ** 5) * np.exp(-6.9 * T(.24) / .3)
    put(m, lp(arc, 7000), .014, .3)
    # sparks: dense at first, then thinning out
    ts = .05 + rng.exponential(.24, 85)
    for x in ts[ts < 1.25]:
        d = rng.uniform(.002, .009); a = rng.uniform(.25, 1) ** 2 * np.exp(-x / .5)
        put(m, bp(burst(.02, d), rng.uniform(1500, 3500), rng.uniform(5000, 9500)), x, .55 * a)
    fz = hp(noise(.9), 3000) * np.exp(-T(.9) / .2) * lp(rng.random(n_(.9)) < .01, 200) * 25
    put(m, fz, .06, .05)
    # the handle falls: strike, bounce
    put(m, unit(src("opengameart/lever-2", .55)), .165, .75)
    put(m, unit(src("impact-sounds/impactMetal_heavy_002", .8)), .196, .32)
    put(m, unit(src("impact-sounds/impactWood_heavy_001", .7)), .196, .55)
    put(m, unit(src("opengameart/lever-2", .7)), .315, .2)
    m = np.tanh(1.5 * unit(m)) / np.tanh(1.5)
    return [room(m, .3, impulse(.5, 3500))]

@sound("fuse_reset", -21.5, credit=[SYNTH, BREAKER, ken("Impact Sounds")], kbps=96)
def _():
    m = np.zeros(n_(1.35))
    s = bp(noise(.24), 350, 2600) * (T(.24) / .24) ** 1.5 * (.6 + .4 * np.sin(2 * np.pi * 47 * T(.24)))
    put(m, s, 0, .1)
    for i in range(3): put(m, unit(src("opengameart/lever-1", 1.25)), .05 + .065 * i, .09 + .03 * i)
    put(m, unit(src("opengameart/lever-1", .56)), .245, .9)
    put(m, unit(src("impact-sounds/impactMetal_heavy_000", .9)), .282, .22)
    put(m, modes(.4, (88, .25, .7), (171, .17, .45), (333, .1, .3)), .282, .8)
    t = T(.95); e = np.minimum(1, t / .12) * np.exp(-t / .3)        # the panel comes alive
    hum = sum(a * np.sin(2 * np.pi * 100 * k * t + k) for k, a in ((1, 1), (2, .5), (3, .3), (4, .12), (6, .06)))
    put(m, fades(hum * e, .001, .5), .3, .11)
    return [fades(room(m, .22), .001, .1)]

@sound("power_down", -23)
def _():
    d = 1.15; t = T(d); f = 100 * (.34 + .66 * np.exp(-(t / .5) ** 1.6)); ph = 2 * np.pi * np.cumsum(f) / SR
    x = sum(np.sin(k * ph + k * k) * a * np.exp(-t * k * .75) for k, a in ((1, 1), (2, .7), (3, .5), (4, .28), (5, .2), (7, .12), (9, .07)))
    air = lp(noise(d), 700, 1) * .5 * np.exp(-t / .25)
    m = (x + air) * np.minimum(1, t / .03) * np.cos(np.minimum(1, t / d) * np.pi / 2) ** 1.5
    put(m, modes(.1, (640, .03, 1), (1480, .02, .5)) + .4 * bp(burst(.1, .008), 1500, 5000), .01, .5)
    return [fades(room(m, .15), .001, .1)]

# ------------------------------------------------------------------ appliances
FR = fs(433860, "jodybruchon", "refrigerator hum")
def fridge_rec(): return rmsn(lp(hp(src("freesound/fridge-3"), 42), 3200, 1)[n_(.3):n_(14.2)])

@sound("fridge_loop", -35, loop=True, credit=[FR], kbps=72)
def _():
    L, X = 11.0, 2.5; y = seamless(fridge_rec(), L, X); return [y * slow(L, .9, 1.06, 4)]

def shudder(times, amps):
    m = np.zeros(n_(max(times) + .5))
    for t, a in zip(times, amps):
        put(m, modes(.4, (47, .26, 1), (78, .2, .6), (131, .13, .35), (246, .07, .15), jitter=.04), t, a)
        for k in range(3): put(m, bp(burst(.04, .014), 700, 3200), t + .012 + .021 * k + rng.uniform(0, .006), .13 * a * .6 ** k)   # shelf rattle
    return m
CLK = lambda f: modes(.08, (780 * f, .025, .8), (1720 * f, .016, .6), (3300 * f, .01, .3)) + .3 * bp(burst(.08, .006), 1500, 6000)

@sound("fridge_start", -28, credit=[FR, SYNTH])
def _():
    d = 1.9; t = T(d); hum = speed(fridge_rec(), .35 + .65 * (1 - np.exp(-t / .22)))
    m = hum * .16 * np.minimum(1, t / .3) * np.clip((d - t) / .9, 0, 1)
    put(m, CLK(1), .01, .35); put(m, shudder([0, .085, .18, .29], [1, .7, .42, .2]), .035, .55)
    return [room(m, .1)]
@sound("fridge_stop", -28, credit=[FR, SYNTH])
def _():
    d = 1.5; t = T(d); m = speed(fridge_rec(), np.maximum(.25, 1 - np.clip(t - .05, 0, 9) * 1.5)) * .16 * np.minimum(1, t / .05) * np.clip(1 - (t - .06) / .5, 0, 1)
    put(m, CLK(.85), .03, .4); put(m, shudder([0, .1, .215, .35, .51], [.8, 1, .62, .34, .15]), .07, .6)
    return [room(m, .1)]

@sound("kettle_loop", -31, loop=True, credit=[oga("boiling-water-loops", "Boiling water loops"), SYNTH], kbps=88)
def _():
    # 6 s of rising simmer, played once, then a boil that loops
    I, L = 6.0, 9.0
    boil = rmsn(seamless(np.pad(src("opengameart/cooking-2"), (0, n_(.3))), L, .75))
    lid = rmsn(seamless(src("opengameart/cooking-1"), 4.5, .35)); lid = np.concatenate([lid, lid])[: n_(L)]
    steam = rmsn(seamless(bp(noise(L + 1), 500, 2600, 1), L, 1)) * slow(L, .75, 1.1)
    body = rmsn(lp(hp(boil, 120), 4200, 1)) * .7 + rmsn(lp(lid, 2200, 1)) * .45 + steam * .28
    bub = np.zeros(n_(L))
    def bubble():
        s = rng.uniform(.02, .05); t = T(s); f0 = rng.uniform(380, 1000)
        return np.sin(2 * np.pi * (f0 * t + f0 * 5 * t * t)) * np.exp(-t / s * 5) * np.minimum(1, t / .002)
    for _ in range(80): wrap(bub, bubble(), rng.uniform(0, L), rng.uniform(.2, .8))
    body += bub * .5
    t = T(I); k = t / I
    pre = body[-n_(I):]                                   # periodic run-up, so it meets loopStart exactly
    soft = lp(pre, 480, 1)                                # an element warming: dull, then opening up
    ticks = np.zeros(n_(I))
    for x in rng.uniform(.4, I * .75, 22): put(ticks, bubble(), x, .35 * rng.random())
    w = np.clip((k - .35) / .65, 0, 1) ** 1.5
    intro = pre * w + soft * (1 - w) * (.05 + 1.1 * np.minimum(1, k * 1.8) ** 1.5) + ticks * (1 - w)
    return [(intro * np.minimum(1, t / .4), body)]

@sound("fan_loop", -34, loop=True, kbps=72)
def _():
    L = 8.0; t = T(L); rot = round(21.5 * L) / L
    air = rmsn(seamless(bp(noise(L + 1), 160, 1500, 1), L, 1)); high = rmsn(seamless(bp(noise(L + 1), 1800, 5200, 1), L, 1))
    blade = .5 + .5 * np.sin(2 * np.pi * rot * 4 * t); wob = 1 + .06 * np.sin(2 * np.pi * rot * t)
    y = air * (.78 + .3 * blade ** 2) * wob + high * .13 * (.7 + .4 * blade)
    y += tones(L, (rot * 4, .28), (rot * 8, .12), (100, .22), (200, .13), (300, .05), (417, .03))
    return [y * slow(L, .95, 1.04, 3)]

@sound("toaster_loop", -39, loop=True, kbps=72)
def _():
    L = 9.0; t = T(L)
    buzz = sum(np.sin(2 * np.pi * 100 * k * t + k * k * .7) / k ** .85 for k in range(1, 26))
    buzz = bp(np.concatenate([buzz, buzz]), 180, 2400, 1)[n_(L):] * slow(L, .85, 1.1)
    y = rmsn(buzz) * .55 + rmsn(seamless(lp(noise(L + 1), 700, 1), L, 1)) * .4
    for _ in range(13):                                  # wires and case ticking as they expand
        f = rng.uniform(1900, 4200); wrap(y, modes(.12, (f, .05, 1), (f * 1.62, .03, .6), (f * .43, .03, .5)), rng.uniform(0, L), rng.uniform(.6, 1.9))
    return [y]
@sound("toaster_down", -25, credit=[SYNTH, BREAKER, ken("RPG Audio")])
def _():
    m = np.zeros(n_(.75)); t = T(.17)
    put(m, bp(noise(.17), 500, 3800) * np.sin(np.pi * t / .17) ** .7 * (.75 + .25 * np.sin(2 * np.pi * 90 * t)), 0, .1)
    put(m, unit(src("rpg-audio/metalLatch", .85)), .15, .6); put(m, unit(src("opengameart/lever-1", 1.15)), .165, .45)
    put(m, modes(.4, (287, .12, .5), (662, .16, .3), (1310, .22, .16), (2240, .25, .09), (3170, .2, .05), jitter=.02), .172, .8)   # sprung cage
    put(m, modes(.3, (1310, .2, .1), (2240, .2, .06)), .235, .5)
    return [room(m, .12)]

CT = oga("ticking-clock-0", "Ticking clock")
@sound("clock_tick", -40, credit=[CT, SYNTH])
def _():
    x = src("opengameart/clock_tick-1"); out = []
    for i, r in ((1, 1.0), (2, .87)):
        a = max(0, n_(i) + int(np.argmax(np.abs(x[n_(i) - n_(.1): n_(i) + n_(.15)]))) - n_(.1) - n_(.012))
        y = unit(hp(speed(x[a: a + n_(.11)], r), 220)); m = np.zeros(n_(.16)); put(m, fades(y, .001, .03), 0, .8)
        put(m, modes(.1, (690 * r, .05, .2), (1420 * r, .035, .12)), .012)          # wooden case
        out.append(room(m, .1))
    return out

@sound("stove_ignite", -25, credit=[fs(256308, "Kodack", "lighter"), SYNTH], kbps=96)
def _():
    m = np.zeros(n_(1.9))
    for i, x in enumerate((.02, .20, .38)):              # piezo clicks
        put(m, bp(burst(.03, .006), 1800, 9000), x, .5); put(m, modes(.06, (1150, .03, .4), (2630, .02, .3), jitter=.03), x, .7)
    t = T(1.4); hiss = bp(noise(1.4), 1500, 6000, 1) * np.minimum(1, t / .2) * np.exp(-t / .35)
    put(m, hiss, .05, .035)
    put(m, unit(lp(src("freesound/lighter-3", .75), 5000)) , .30, .22)
    t = T(1.45); w = noise(1.45); env = np.minimum(1, t / .035) * (np.exp(-t / .13) + .16 * np.clip(1 - t / 1.4, 0, 1))
    put(m, lp(w, 420) * env, .42, 3.0); put(m, bp(w, 400, 1500, 1) * env, .42, .7)       # whoomp
    put(m, np.sin(2 * np.pi * np.cumsum(58 + 45 * np.exp(-t / .05)) / SR) * np.minimum(1, t / .02) * np.exp(-t / .09), .42, .5)
    return [fades(room(m, .15), .001, .15)]

@sound("stove_loop", -39, loop=True, kbps=72)
def _():
    L = 8.0; low = rmsn(seamless(bp(noise(L + 1), 90, 520, 1), L, 1)); hi = rmsn(seamless(bp(noise(L + 1), 1300, 4200, 1), L, 1))
    fl = rmsn(seamless(lp(noise(L + 1), 11, 2), L, 1))
    return [low * (1 + .17 * np.clip(fl, -2, 2)) + hi * .16 * slow(L, .85, 1.1) + tones(L, (100, .16), (200, .06), (147, .1))]

@sound("light_on", -27)
def _():
    m = np.zeros(n_(.9)); put(m, CLK(1.1), .004, .8); put(m, CLK(1.45), .021, .3)
    put(m, modes(.7, (3187, .5, .07), (4873, .38, .05), (6920, .24, .03), (2110, .3, .025), jitter=.01), .03)    # filament ting
    t = T(.6); put(m, (np.sin(2 * np.pi * 100 * t) + .5 * np.sin(2 * np.pi * 200 * t)) * np.exp(-t / .1) * np.minimum(1, t / .03), .03, .045)
    return [room(m, .16)]
@sound("light_off", -29)
def _():
    m = np.zeros(n_(.7)); put(m, CLK(.8), .004, .8); put(m, modes(.1, (240, .06, .5)), .004)
    put(m, modes(.5, (2790, .3, .035), (4110, .22, .025), jitter=.01), .05); return [room(m, .16)]

# ------------------------------------------------------------------ ambience
@sound("fire_loop", -29, loop=True, credit=[oga("fireplace-sound-loop", "Fireplace sound loop"), SYNTH], kbps=128)
def _():
    L = 14.0; x = src("opengameart/campfire-1"); x = x[: n_(15.0)]
    base = seamless(hp(x, 55), L, .9); base = rmsn(base)
    other = np.roll(base, n_(6.37))                      # same fire, elsewhere in time: width without phase
    mid = lp(base, 220, 1)                               # keep the low rumble in the middle
    hiL, hiR = base - mid, other - lp(other, 220, 1)
    L_, R_ = mid * .8 + hiL * .9 + hiR * .35, mid * .8 + hiR * .9 + hiL * .35
    breathe = slow(L, .82, 1.1, 6); y = np.stack([L_ * breathe, R_ * breathe], 1)
    def pop(big):
        s = .16 if big else .03; p = bp(burst(s, rng.uniform(.004, .012)), rng.uniform(700, 1800), rng.uniform(4500, 9500)) 
        if big: p = p + .5 * modes(s, (rng.uniform(260, 520), .06, 1), (rng.uniform(700, 1300), .03, .7))
        return p
    t = 0
    while t < L - .01:                                   # logs settling: pops in little runs
        run = rng.integers(1, 7); pan = rng.uniform(.25, .75); a = rng.uniform(.5, 2.2)
        for k in range(run):
            p = pop(k == 0 and rng.random() < .4); at = t + rng.exponential(.05) * k; g = a * rng.uniform(.3, 1)
            for c, w in enumerate((np.cos(pan * np.pi / 2), np.sin(pan * np.pi / 2))):
                tmp = np.zeros(len(y)); wrap(tmp, room(p, .12), at % L, g * w); y[:, c] += tmp
        t += rng.exponential(.55) + .05
    return [y]

@sound("wind_loop", -36, loop=True, credit=[oga("wind1", "Wind"), SYNTH], kbps=88)
def _():
    L = 18.0; x = src("opengameart/wind-4")[: n_(14.9)]
    r = lp(rmsn(seamless(x, 12.0, 2.5)), 650)                 # heard through log walls
    reps = np.concatenate([r, r[: n_(8)]]); a = seamless(reps, L, 1.9); ch = []
    gust = slow(L, .35, 1.15, 5)
    for c in range(2):
        bed = rmsn(np.roll(a, n_(5.3) * c)) * .8
        whis = np.zeros(n_(L)); t = T(L)
        for f0, g in ((235, .55), (392, .3), (610, .12)):     # eaves moaning, pitch following the gust
            nz = seamless(lp(noise(L + 1), 5), L, 1), seamless(lp(noise(L + 1), 5), L, 1)
            dev = np.cumsum((gust - gust.mean()) * f0 * .16) / SR; ph = 2 * np.pi * (round(f0 * L) / L * t + dev)
            whis += g * (rmsn(nz[0]) * np.cos(ph) + rmsn(nz[1]) * np.sin(ph)) * gust ** 2.2
        ch.append(bed * gust * slow(L, .85, 1.1, 3) + .42 * whis)
    y = np.stack(ch, 1); mid = y.mean(1, keepdims=True); y = mid + (y - mid) * .75
    # gentle double lowpass, run twice round so that the filter state is periodic too
    return [lp(np.concatenate([y, y]), 900, 1)[len(y):]]

# ------------------------------------------------------------------ hands and feet
@sound("footstep_wood", -33, credit=[ken("Impact Sounds"), SYNTH])
def _():
    out = []
    for i in range(5):
        m = np.zeros(n_(.42)); r = rng.uniform(.82, .9)
        put(m, unit(lp(src(f"impact-sounds/footstep_wood_00{i}", r), 3800, 1)), 0, .8)
        put(m, modes(.3, (92, .13, .6), (148, .1, .35), (263, .06, .16), jitter=.07), .012, .55)       # joists answering
        out.append(room(m, .14))
    return out
PP = oga("various-paper-sound-effects", "Various paper sound effects"); P2 = oga("100-cc0-sfx", "100 CC0 SFX")
@sound("paper_pick", -29, credit=[PP, P2])
def _():
    m = np.zeros(n_(.62)); put(m, unit(hp(src("opengameart/paper-1", 1.05), 260)), 0, .8)
    put(m, unit(hp(src("opengameart/paper-4", 1.1), 500)), .12, .22); return [room(fades(m, .003, .05), .08)]
@sound("paper_put", -30, credit=[P2, SYNTH])
def _():
    m = np.zeros(n_(.55)); put(m, unit(hp(src("opengameart/paper-5", 1.25), 220)), 0, .7)
    put(m, modes(.15, (175, .06, .5), (390, .035, .25)) + .3 * lp(burst(.15, .02), 2500), .27, .6)     # a palm smooths it flat
    return [room(fades(m, .003, .05), .08)]
@sound("hover", -46)
def _():
    m = modes(.06, (1240, .022, .5), (2350, .012, .25), (610, .03, .3)); m += .05 * bp(burst(.06, .006), 1500, 4500)
    return [fades(lp(m, 4500, 1), .0008, .015)]

# ------------------------------------------------------------------ music: an original waltz in F
hz = lambda m: 440 * 2 ** ((m - 69) / 12)
def pluck(m, d, bright=.5, damp=.996):
    """Karplus-Strong string with a light body, tuned to the cent."""
    f = hz(m); per = SR / f; N = int(per - .5); fr = per - .5 - N
    ex = lp(rng.uniform(-1, 1, N + 1), 900 + 6500 * bright, 1); ex -= ex.mean(); ex -= .7 * np.roll(ex, int(N * .18))
    x = np.zeros(n_(d)); x[: min(len(x), N + 1)] = ex[: len(x)]
    g = damp ** (110 / f * 1.2 + .3); a = np.zeros(N + 3); a[0] = 1        # y[n] = x[n] + g*lowpassed, interpolated y[n-N]
    for k, c in ((0, (1 - fr) * .5), (1, .5), (2, fr * .5)): a[N + k] -= g * c
    y = lfilter([1], a, x)
    y = y + .35 * bp(y, 170, 420, 1); return fades(y / (np.abs(y).max() + 1e-9), .001, min(.08, d / 3))
def reed(m, d, vib=.006, soft=1.0):
    """Clarinet-like: odd harmonics, breath, vibrato that arrives late."""
    t = T(d + .09); f = hz(m); v = vib * np.clip((t - .22) / .3, 0, 1) * np.sin(2 * np.pi * 5.1 * t + rng.uniform(0, 1))
    f_t = f * (1 + v - .012 * np.exp(-t / .03)); ph = 2 * np.pi * np.cumsum(f_t) / SR
    e = np.minimum(1, t / .055) ** 1.3 * np.where(t < d, 1, np.clip(1 - (t - d) / .09, 0, 1) ** 1.5) * (.82 + .18 * np.sin(np.pi * np.clip(t / d, 0, 1)))
    y = sum(a * np.sin(k * ph) * e ** (1 + k * .13) for k, a in ((1, 1), (2, .07), (3, .42 * soft), (4, .05), (5, .2 * soft), (7, .09 * soft), (9, .04 * soft)) if k * f < 9000)
    return y + .02 * bp(noise(d + .09)[: len(t)], f, f * 4, 1) * e
def bell(m, d=2.2, hard=1.0):
    """Celesta: struck bar over a wooden resonator."""
    f = hz(m); return modes(d, (f, d * .9, 1), (f * 1.0015, d * .7, .35), (f * 2.0, d * .5, .22), (f * 4.02, d * .22, .16 * hard), (f * 6.7, .12, .05 * hard)) + .015 * hard * bp(burst(d, .01), 900, 5000)

BEAT = 60 / 126
CH = dict(F=(41, 57, 60, 65), Dm=(38, 57, 62, 65), Gm=(43, 58, 62, 67), C7=(36, 58, 60, 64), Fc=(36, 57, 60, 65), D7=(38, 57, 60, 66), F7=(41, 57, 63, 65), Bb=(46, 58, 62, 65), Bo=(47, 56, 62, 65))
BARS = "F F Dm Dm Gm C7 F C7  F F Dm D7 Gm C7 F F7  Bb Bo Fc D7 Gm C7 F C7".split()
TUNE = [  # (midi, beats) per bar; 0 is a rest
    [(72, 2), (69, 1)], [(72, 1), (74, 1), (72, 1)], [(69, 2), (65, 1)], [(69, 3)],
    [(70, 1), (69, 1), (67, 1)], [(76, 2), (74, 1)], [(72, 3)], [(70, 1), (69, 1), (67, 1)],
    [(72, 2), (69, 1)], [(72, 1), (74, 1), (72, 1)], [(69, 2), (74, 1)], [(78, 3)],
    [(79, 2), (74, 1)], [(76, 1), (74, 1), (70, 1)], [(69, 1.5), (67, .5), (69, 1)], [(65, 2), (0, 1)],
    [(74, 2), (77, 1)], [(77, 2), (74, 1)], [(72, 2), (69, 1)], [(72, 2), (69, 1)],
    [(70, 1), (74, 1), (79, 1)], [(76, 2), (72, 1)], [(77, 3)], [(0, 1), (70, 1), (71, 1)]]
COUNTER = {16: (65, 3), 17: (68, 3), 18: (69, 3), 19: (66, 3), 20: (67, 3), 21: (70, 3), 22: (69, 3), 3: (65, 3), 11: (69, 3), 6: (69, 3)}

def waltz():
    L = len(BARS) * 3 * BEAT; lead, back, spark = (np.zeros(n_(L)) for _ in range(3)); hum = lambda s=.007: rng.normal(0, s)
    for b, (ch, tune) in enumerate(zip(BARS, TUNE)):
        t0 = b * 3 * BEAT; c = CH[ch]; bass = c[0] if b % 2 == 0 or ch in ("Fc", "Bo") else c[0] + (7 if c[0] < 41 else -5)
        wrap(back, pluck(bass, 1.15, .22, .994), (t0 + hum()) % L, .95)
        for k in (1, 2):
            for j, m in enumerate(c[1:]):               # strummed chop, a hair late, second lighter
                wrap(back, pluck(m, .42, .45, .985), (t0 + (k + .02) * BEAT + j * .011 + hum(.004)) % L, (.34, .27)[k - 1] * rng.uniform(.85, 1.1))
        at = t0
        for i, (m, d) in enumerate(tune):
            if m:
                g = (.62 if i == 0 else .53) * rng.uniform(.93, 1.05); when = (at + .008 + hum()) % L
                if b < 16: wrap(lead, reed(m, d * BEAT * .94), when, g)
                else: wrap(spark, bell(m + 12, 1.5, .8), when, .3); wrap(lead, reed(m, d * BEAT * .92, soft=.6), when, g * .55)
            at += d * BEAT
        if b in COUNTER:
            m, d = COUNTER[b]; wrap(lead, reed(m - (12 if b < 16 else 0), d * BEAT * .95, .004, .4), (t0 + .02) % L, .24)
        if b in (6, 15, 22):                             # little answering figure in the gaps
            for i, m in enumerate((81, 84, 89) if b != 15 else (77, 81, 87)): wrap(spark, bell(m, 1.3, .7), (t0 + (1 + i * .5) * BEAT + hum()) % L, .15)
    return lead, back, spark

def wireless(m, bright=4600, hiss=.021):
    """A dry loop as an old bakelite radio plays it: studio, wow and flutter, a small paper cone, static."""
    L = len(m) / SR; two = lambda x: np.concatenate([x, x])
    m = fftconvolve(two(m), impulse(.55, 3000) * .55)[: 2 * len(m)] * .5 + two(m)          # the studio it was recorded in
    m = m[len(m) // 2:]
    t = T(L); w = .002 * np.sin(2 * np.pi * round(.55 * L) / L * t) + .0001 * np.sin(2 * np.pi * round(6.3 * L) / L * t)   # wow, flutter
    pos = np.arange(len(m)) + (w - w.mean()) * SR * .55; m = np.interp(pos % len(m), np.arange(len(m) + 1), np.append(m, m[0]))
    m = two(m / np.abs(m).max())
    m = bp(m, 210, bright, 2); m = np.tanh(1.9 * m) / 1.5
    m = m + .5 * bp(m, 850, 1500, 1) + .3 * bp(m, 290, 420, 1)                             # small paper cone in a bakelite box
    m = rmsn(m[len(m) // 2:])
    st = rmsn(seamless(bp(noise(L + 1), 900, 5200, 1), L, 1)) * hiss * slow(L, .6, 1.3, 9)
    for x in rng.uniform(0, L, 46): wrap(st, bp(burst(.02, rng.uniform(.002, .006)), 900, 5500), x, rng.uniform(.05, .32))
    return [m + st + tones(L, (100, .008), (200, .006))]

@sound("radio_loop", -26, loop=True, kbps=72)
def _():
    lead, back, spark = waltz(); return wireless(lead + back * .75 + spark)

# The living room's: a slow foxtrot, 24 bars of four, softer and rounder than the kitchen's waltz.
SLOW = 60 / 88
FOX = dict(Eb=(39, 58, 62, 67), C7=(36, 58, 64, 67), Fm=(41, 56, 60, 63), B7=(46, 56, 62, 65), Gm=(43, 58, 62, 65), Ab=(44, 56, 60, 67), Am=(44, 56, 59, 65), F7=(41, 57, 63, 67), Ba=(46, 56, 62, 66), E6=(39, 58, 60, 67))
FOXBARS = "Eb C7 Fm B7 Gm C7 Fm B7  Ab Am Eb C7 F7 F7 B7 Ba  Eb C7 Fm B7 Ab Am E6 B7".split()
FOXTUNE = [
    [(67, 1.5), (70, .5), (75, 2)], [(72, 1), (70, 1), (64, 2)], [(65, 1.5), (68, .5), (72, 2)], [(74, 1), (72, 1), (68, 2)],
    [(67, 1.5), (70, .5), (74, 2)], [(76, 1), (74, 1), (70, 2)], [(68, 1), (72, 1), (75, 1), (72, 1)], [(70, 3), (0, 1)],
    [(72, 2), (75, 1), (72, 1)], [(71, 2), (75, 1), (71, 1)], [(70, 3), (67, 1)], [(70, 1), (76, 1), (74, 1), (72, 1)],
    [(69, 2), (72, 1), (75, 1)], [(74, 1), (72, 1), (69, 2)], [(70, 1), (74, 1), (77, 1), (80, 1)], [(78, 3), (0, 1)],
    [(67, 1.5), (70, .5), (79, 2)], [(76, 1), (74, 1), (72, 2)], [(72, 1.5), (68, .5), (77, 2)], [(74, 1), (72, 1), (68, 2)],
    [(72, 1.5), (75, .5), (80, 2)], [(75, 1), (71, 1), (68, 2)], [(70, 1), (67, 1), (63, 2)], [(0, 2), (65, 1), (66, 1)]]

def strings(m, d):
    """A few violins at the back of the studio: detuned, slow to speak."""
    t = T(d + .35); e = np.minimum(1, t / .4) * np.clip((d + .35 - t) / .45, 0, 1)
    y = sum(sum(np.sin(k * (2 * np.pi * hz(m + c) * t + .02 * np.sin(2 * np.pi * v * t + p) * hz(m) / 40 + p)) / k ** 1.5 for k in range(1, 7)) for c, v, p in ((-.06, 4.9, .3), (.01, 5.3, 2.1), (.07, 5.6, 4.0)))
    return y * e / 4

def foxtrot():
    bar = 4 * SLOW; L = len(FOXBARS) * bar; m = np.zeros(n_(L)); hum = lambda s=.008: rng.normal(0, s)
    swing = lambda b: int(b) + (2 / 3 if b % 1 else 0)
    for b, (ch, tune) in enumerate(zip(FOXBARS, FOXTUNE)):
        t0 = b * bar; c = FOX[ch]
        for k, note in ((0, c[0]), (2, c[0] + (7 if c[0] < 42 else -5))): wrap(m, pluck(note, 1.3, .16, .994), (t0 + k * SLOW + hum()) % L, .7)
        for k in (1, 3):
            for j, x in enumerate(c[1:]): wrap(m, pluck(x, .5, .3, .986), (t0 + k * SLOW + j * .014 + hum(.004)) % L, .2 * rng.uniform(.85, 1.1))
        for x in c[1:]: wrap(m, strings(x + (12 if x < 60 else 0), bar * .98), t0 % L, .075)
        at = 0
        for x, d in tune:
            if x:
                when = (t0 + swing(at) * SLOW + .012 + hum()) % L; long = (swing(at + d) - swing(at)) * SLOW
                if 8 <= b < 16: wrap(m, bell(x + 12, 2.2, .35), when, .3); wrap(m, reed(x - 12, long * .95, .005, .4), when, .3)
                else: wrap(m, reed(x, long * .96, .007, .55), when, .5 * rng.uniform(.93, 1.05))
            at += d
        if b in (7, 22):
            for i, x in enumerate((74, 77, 82) if b == 7 else (75, 79, 82)): wrap(m, bell(x, 1.8, .4), (t0 + (2 + swing(i * .5)) * SLOW + hum()) % L, .16)
    return m

@sound("living_radio_loop", -28, loop=True, kbps=56)
def _(): return wireless(foxtrot(), 3600, .015)

@sound("radio_tune_on", -30)
def _():
    d = 1.5; t = T(d); m = np.zeros(n_(d)); put(m, CLK(.9), .01, .55)
    st = bp(noise(d), 500, 5000, 1) * (np.minimum(1, t / .12) * np.exp(-np.clip(t - .2, 0, 9) / .33)) * (.75 + .25 * lp(np.sign(noise(d)), 25) * 6)
    f = 2300 * np.exp(-t * 2.4) + 330 + 60 * np.sin(2 * np.pi * 3 * t)                    # heterodyne sliding to rest
    wh = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.clip((t - .1) / .15, 0, 1) * np.clip((.95 - t) / .5, 0, 1)
    put(m, bp(st * .26 + wh * .035, 260, 4400), .02); put(m, modes(.3, (120, .15, .3)), .03, .5)
    return [fades(m, .001, .2)]

@sound("solved", -21, kbps=128)
def _():
    d = 4.4; m = np.zeros(n_(d)); b = .19
    for i, n in enumerate((53, 60, 65, 69, 72, 77)): put(m, pluck(n, 3.4, .4, .9985), .02 + i * .032, .3)                 # warm strum
    for i, (n, g) in enumerate(((72, .6), (69, .5), (72, .55), (74, .62), (77, .85))): put(m, bell(n + 12, 2.8, .8), .06 + i * b, .34 * g)   # the waltz's own opening
    for n, g in ((53, .5), (60, .4), (67, .22), (69, .32), (72, .25)):
        t = T(3.7); e = np.sin(np.pi * np.clip(t / 3.7, 0, 1)) ** 1.2; f = hz(n)
        put(m, sum(np.sin(2 * np.pi * f * k * (1 + dt) * t + k + dt * 900) / k ** 2.2 for k in (1, 2, 3) for dt in (-.0012, .0013)) * e, .25, .085 * g * 2)
    put(m, bell(89, 2.6, .5), .06 + 5 * b + .06, .1); put(m, pluck(41, 2.8, .2, .998), .06 + 4 * b, .4)
    y = room(m, .5, impulse(1.3, 3800)); return [fades(y[: n_(4.4)], .001, .9)]

# ------------------------------------------------------------------ level, write, describe
def kweight(x):
    """BS.1770 weighting; 48 kHz coefficients, close enough at 44.1."""
    x = lfilter([1.53512485958697, -2.69169618940638, 1.19839281085285], [1, -1.69065929318241, .73248077421585], x, axis=0)
    return lfilter([1, -2, 1], [1, -1.99004745483398, .99007225036621], x, axis=0)
def loudness(x):
    """Loudest 400 ms (one-shots) in LUFS; for loops, the mean of the whole."""
    x = x[:, None] if x.ndim == 1 else x; w = n_(.4)
    k = kweight(np.concatenate([x, np.zeros((w, x.shape[1]))])) ** 2; c = np.concatenate([[0], np.cumsum(k.sum(1))])
    return -.691 + 10 * np.log10((c[w:] - c[:-w]).max() / w + 1e-15), -.691 + 10 * np.log10(k.sum(1)[: len(x)].mean() + 1e-15)
def softclip(x, knee=.6, top=.8):
    a = np.abs(x); return np.where(a > knee, np.sign(x) * (knee + (top - knee) * np.tanh((a - knee) / (top - knee))), x)

def encode(name, x, kbps):
    st = x.ndim == 2
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "f32le", "-ar", str(SR), "-ac", "2" if st else "1", "-i", "-", "-map_metadata", "-1",
                    "-c:a", "libmp3lame", "-b:a", f"{kbps}k", "-compression_level", "0", f"{OUT}/{name}"], input=x.astype(np.float32).tobytes(), check=True)

def main():
    global rng
    os.makedirs(OUT, exist_ok=True); mp = f"{OUT}/manifest.json"; only = set(filter(None, args.only.split(",")))
    man = json.load(open(mp)) if only and os.path.exists(mp) else {}
    PRE, POST = .15, .25
    for i, (id, (fn, lufs, loop, kbps)) in enumerate(SOUNDS.items()):
        if only and id not in only: continue
        rng = np.random.default_rng(1000 + sum(map(ord, id))); entry = dict(files=[], gain=1, loop=loop)
        parts = fn(); gains = []
        for v, x in enumerate(parts):
            intro = None
            if isinstance(x, tuple): intro, x = x
            if loop:                                       # loud peaks are rounded off, never clipped
                g = db(-21 if "radio_loop" not in id else -19) / np.sqrt(np.mean(x ** 2)); x = softclip(x * g); m = loudness(x)[1]
                pre = x[-n_(PRE):] if intro is None else softclip(intro * g); post = x[: n_(POST)]
                entry |= dict(loopStart=round(len(pre) / SR, 6), loopEnd=round((len(pre) + len(x)) / SR, 6)); x = np.concatenate([pre, x, post])
            else:
                x = hp(x, 28, 1); e = np.abs(x) > .0007 * np.abs(x).max(); x = fades(x[: len(x) - int(np.argmax(e[::-1]))], .0005, .03 if len(x) > n_(.1) else .012)
                x = unit(x) * db(-3); m = loudness(x)[0]
            gains.append(lufs - m); f = f"{id}.mp3" if len(parts) == 1 else f"{id}_{v + 1}.mp3"
            encode(f, x, kbps); entry["files"].append(f)
        entry["gain"] = round(db(float(np.mean(gains))), 3); man[id] = entry; print(id, entry, flush=True)
    order = list(SOUNDS); man = {k: man[k] for k in (*order, *(k for k in man if k not in SOUNDS)) if k in man}      # the knocks are not made here
    json.dump(man, open(mp, "w"), indent=1)
    with open(f"{OUT}/CREDITS.md", "w") as c:
        c.write("# Sound credits\n\nEverything here is original to this project or derived from CC0 1.0 material, so no attribution is required; it is given anyway.\n"
                "Edited, layered and levelled by `art/sound/build.py`. The CC0 status and page of each recording are as stated by the npm package "
                "[game-sound-effects](https://www.npmjs.com/package/game-sound-effects) (README and `more-sounds.json` in its repository).\n\n"
                "| file | source | author | licence |\n|---|---|---|---|\n")
        for id, e in ((k, e) for k, e in man.items() if k in SOUNDS):
            for f in e["files"]:
                for s, a, l in CREDIT[id]: c.write(f"| {f} | {s} | {a} | {l} |\n")
        c.write("\nThe waltz in `radio_loop.mp3` and `solved.mp3` was composed for this game in the build script, and so was the foxtrot in `living_radio_loop.mp3`.\n")
if __name__ == "__main__": main()
