"""Living room of the cabin. Run: /opt/bl/bin/python art/living.py [preview|draft|final] [view ...]
See DIRECTION.md for the look and the node contract. Room: x -3..3, y -2.5..2.5, z 0..2.8, north = +Y."""
import sys, os, math, random, inspect
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import lib
from lib import *
import numpy as np, mathutils, mathutils.geometry
from PIL import Image, ImageDraw, ImageFilter

N = 8                       # breaker switches, left to right (the puzzle team may change this)
GROUP = 4                   # a small gap after every GROUP switches
PANEL = (1.75, 1.45)        # panel centre: x, z on the north wall
PW, PH = .82, .50           # outer size of the panel frame

MODE = sys.argv[1] if len(sys.argv) > 1 else 'preview'
TEX = HERE + '/textures/living/'; os.makedirs(TEX, exist_ok=True)
H = 2.8; OUTY = (math.pi/2, 0, 0)      # rotation that points a lathe out of the north wall (-Y)
rnd = random.Random(7)

# ---------------------------------------------------------------- painted images
def noise(w, h, cell, seed):
    r = np.random.default_rng(seed); g = (r.random((h//cell+3, w//cell+3))*255).astype('uint8')
    im = Image.fromarray(g).resize(((w//cell+3)*cell, (h//cell+3)*cell), Image.BICUBIC).crop((0, 0, w, h)); return np.asarray(im)/255.

def paint_backdrop(path, W=2048, HH=1024):
    """Blue hour: sky gradient, misty pine ridges, snow. Horizon at 46 % from the bottom."""
    hz = int(HH*.56); hexa = lambda h: np.array([int(h[i:i+2], 16) for i in (1, 3, 5)], float)
    stops = [(0, '#1d2f5c'), (.45, '#3f5e9a'), (.8, '#86a0cd'), (1, '#c3c4d6')]; t = np.linspace(0, 1, hz)
    sky = np.stack([np.interp(t, [s for s, _ in stops], [hexa(c)[k] for _, c in stops]) for k in range(3)], 1)
    im = np.zeros((HH, W, 3)); im[:hz] = sky[:, None]
    cl = noise(W, HH, 256, 1)*.6+noise(W, HH, 64, 2)*.4
    im[:hz] += ((cl[:hz]-.5)*26*np.linspace(.2, 1, hz)[:, None])[..., None]*np.array([1, .95, .8])
    g = np.linspace(0, 1, HH-hz)[:, None]; im[hz:] = (hexa('#a9b8d8')*(1-g)**1.5+hexa('#4d659a')*(1-(1-g)**1.5))[:, None]
    im[hz:] += ((noise(W, HH, 200, 3)[hz:]-.5)*34)[..., None]
    img = Image.fromarray(np.clip(im, 0, 255).astype('uint8')); r = random.Random(3)
    def pine(d, x, base, h, col):
        """Feathered silhouette from many drooping strokes."""
        w = h*r.uniform(.15, .23); lean = r.uniform(-.02, .02)*h; step = max(1.6, h/110); y = base-h*.05; d.rectangle((x-h*.010, base-h*.12, x+h*.010, base+6), fill=col)
        tier = r.uniform(.05, .075)*h; gap = r.uniform(0, 6)
        while y > base-h:
            f = (base-y)/h; c = x+lean*f; env = w*(1-f)**.9*(.62+.38*abs(math.sin((y/tier)*math.pi/1.6+gap)))+1
            for sd in (-1, 1):
                L = env*r.uniform(.55, 1.12); dr = L*r.uniform(.22, .5); d.line((c, y-dr*.35, c+sd*L*.55, y+dr*.2, c+sd*L, y+dr), fill=col, width=max(1, round(h/130)))
                if f > .04: d.line((c, y, c+sd*env*.5, y+env*.12), fill=col, width=max(2, round(h/70)))
            y -= step
        d.line((x+lean, base-h*1.03, x+lean, base-h*.8), fill=col, width=max(1, round(h/150)))
    xs = np.arange(W)
    for n, hmin, hmax, base, col, blur, mist, snow in [(260, 40, 105, 6, '#7f95c0', 4, .75, '#a8b7d8'), (150, 80, 210, 20, '#566c9d', 3, .6, '#9fb0d4'), (60, 130, 340, 50, '#33456f', 2.4, .45, '#93a6ce'), (22, 260, 640, 110, '#17213a', 2.6, .12, '#7f94c2')]:
        gy = hz+base+(6+base*.22)*np.sin(xs/W*(9+n*.03)+n)+(3+base*.08)*np.sin(xs/W*31+n*2)      # rolling ground under this ridge
        ly = Image.new('RGBA', (W, HH), tuple(int(c) for c in hexa(col))+(0,)); d = ImageDraw.Draw(ly)
        for k in range(n):
            x = r.uniform(0, W); near = n == 22
            if near:                                           # near trees stand in clumps and leave the middle open
                x = r.choice((.05, .13, .27, .31, .68, .74, .90, .97))*W+r.gauss(0, 34)
            pine(d, x, gy[int(min(max(x, 0), W-1))]+r.uniform(0, 10), hmin+(hmax-hmin)*r.random()**1.7, col)
        ly = ly.filter(ImageFilter.GaussianBlur(blur)); img.paste(ly, (0, 0), ly)
        yy = np.arange(HH)[:, None]-gy[None]; nz = .6+.4*noise(W, HH, 180, n)
        m = np.where(yy < 0, np.exp(-(yy/(hmax*.36))**2)*mist*nz, mist); img.paste(Image.new('RGB', (W, HH), '#aebddc'), (0, 0), Image.fromarray((m*255*(yy < 40)).clip(0, 255).astype('uint8')).filter(ImageFilter.GaussianBlur(5)))
        g2 = (1/(1+np.exp(-(yy-2)/3.)))*(1-.0*nz); ground = (hexa(snow)[None, None]*(1-np.clip(yy/700, 0, .38))[..., None]+((noise(W, HH, 160, n+5)-.5)*30+(noise(W, HH, 40, n+6)-.5)*8)[..., None]).clip(0, 255)
        img.paste(Image.fromarray(ground.astype('uint8')), (0, 0), Image.fromarray((g2*255).astype('uint8')))
    img.filter(ImageFilter.GaussianBlur(2.2)).save(path, quality=92)

def paint_labels(path, rows=4, cols=2, w=320, h=128):
    """Blank paper labels, their ink long gone."""
    sheet = Image.new('RGB', (w*cols, h*rows))
    for i in range(rows*cols):
        a = np.ones((h, w, 3))*np.array([233, 221, 192.]); a += ((noise(w, h, 32, 40+i)-.5)*30+(noise(w, h, 4, 60+i)-.5)*12)[..., None]
        yy, xx = np.mgrid[0:h, 0:w]; e = np.minimum(np.minimum(xx, w-xx)/60, np.minimum(yy, h-yy)/36).clip(0, 1); a *= (.78+.22*e)[..., None]*np.array([1, .985, .94])
        g = noise(w, h, 24, 90+i); band = (np.abs(yy-h*.5) < h*.16) & (xx > w*.18) & (xx < w*(.62+.2*rnd.random()))
        a -= (band*(noise(w, h, 5, 80+i) > .52)*g*30)[..., None]          # a ghost of rubbed-out writing
        sheet.paste(Image.fromarray(a.clip(0, 255).astype('uint8')).filter(ImageFilter.GaussianBlur(.8)), ((i % cols)*w, (i//cols)*h))
    sheet.save(path, quality=92)

def paint_picture(path, W=768, HH=512):
    """Quiet landscape for the frame: hills in oat, sage and rust."""
    a = np.ones((HH, W, 3))*np.array([226, 214, 190.]); x = np.arange(W)
    for k, (y, amp, c) in enumerate([(.46, 34, (190, 186, 165)), (.58, 44, (142, 150, 130)), (.70, 36, (92, 108, 92)), (.83, 26, (52, 70, 60))]):
        ln = HH*y+amp*np.sin(x/W*(4+k)+k*1.9)+amp*.4*np.sin(x/W*13+k); m = np.arange(HH)[:, None] > ln[None]; a[m] = c
    yy, xx = np.mgrid[0:HH, 0:W]; a[(xx-W*.68)**2+(yy-HH*.27)**2 < 38**2] = (176, 98, 62)
    a += ((noise(W, HH, 6, 5)-.5)*16+(noise(W, HH, 48, 6)-.5)*18)[..., None]
    Image.fromarray(a.clip(0, 255).astype('uint8')).filter(ImageFilter.GaussianBlur(.9)).save(path, quality=90)

def paint_flame(path):
    h, w = 256, 160; yy, xx = np.mgrid[0:h, 0:w]; v = 1-yy/h; u = (xx/w-.5)*2; wd = .75*np.sqrt(v*2.2).clip(0, 1)*(1-v)**.7+.01
    d = (1-np.abs(u)/wd).clip(0, 1); al = (d*2).clip(0, 1)*(1-v)**.3; c = np.stack([np.ones_like(d), .28+.6*d*(1-v), .05+.5*d**2*(1-v)], -1)
    Image.fromarray((np.dstack([c, al]).clip(0, 1)*255).astype('uint8')).save(path)

# ---------------------------------------------------------------- local helpers
def retouch(m, size=None, fn=None, maps=None, tag='', turn=False):
    """Recolour and/or shrink the textures of an imported material (keeps the GLB inside its budget)."""
    b = next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
    base = set()
    def walk(s, acc):
        for l in s.links:
            if l.from_node.type == 'TEX_IMAGE': acc.add(l.from_node)
            for i in l.from_node.inputs: walk(i, acc)
    walk(b.inputs['Base Color'], base)
    for n in [n for n in m.node_tree.nodes if n.type == 'TEX_IMAGE' and n.image]:
        im = n.image; w, h = im.size; px = np.empty(w*h*4, 'f'); im.pixels.foreach_get(px); px = px.reshape(h, w, 4)
        if n in base and fn: px[..., :3] = np.clip(fn(px[..., :3]), 0, 1)
        if turn:                                               # quarter turn, so the grain runs along U as box(grain=) expects
            px = np.rot90(px[::-1], 1)[::-1].copy(); w, h = h, w; r_, g_, b_ = px[..., :3].reshape(-1, 3).mean(0)
            if n not in base and abs(r_-.5) < .06 and abs(g_-.5) < .06 and b_ > .8: px[..., 0], px[..., 1] = 1-px[..., 1], px[..., 0].copy()
        out = Image.fromarray((px[::-1]*255+.5).astype('uint8'))
        lim = size if n in base else (maps or size)
        if lim and max(out.size) > lim: out = out.resize((max(1, int(w*lim/max(w, h))), max(1, int(h*lim/max(w, h)))), Image.LANCZOS)
        if px[..., 3].min() > .99: out = out.convert('RGB')
        p = f'{OUT}living.{m.name}.{n.name}{tag}.png'.replace(' ', '_').replace('@', '_').replace('#', ''); out.save(p)
        nw = bpy.data.images.load(p); nw.colorspace_settings.name = im.colorspace_settings.name; n.image = nw
    return m

def T(asset, tile, tint=None, rough=None, size=1024, maps=512, fn=None, name=None, turn=False):
    key = name or f'{asset}@{tile}{tint or ""}'
    if key in lib._mats: return lib._mats[key]
    return retouch(tex(asset, tile, tint, rough, key), size, fn, maps, turn=turn)

def grey_to(rgb, gain=1., mix=1.):
    """Gradient map: keep the light and dark of a texture, take the hue from rgb (0..1)."""
    c = np.array(rgb, 'f')
    def f(p): l = p.mean(-1, keepdims=True); return p*(1-mix)+(l/max(l.mean(), 1e-4)*c*gain)*mix
    return f

def mesh(name, verts, faces, m, uvs=None, smooth=False):
    me = bpy.data.meshes.new(name); me.from_pydata([tuple(v) for v in verts], [], faces); o = lib._add(name, me, m, smooth=smooth)
    if uvs is None: boxuv(o)
    else:
        uv = me.uv_layers.new(name='UVMap')
        for l in me.loops: uv.data[l.index].uv = uvs[l.vertex_index]
    return o

def grid(name, f, nu, nv, m, uvf=None, smooth=True):
    """Sheet through f(u, v), u and v in 0..1."""
    vs = [f(i/nu, j/nv) for j in range(nv+1) for i in range(nu+1)]; w = nu+1
    fs = [(j*w+i, j*w+i+1, (j+1)*w+i+1, (j+1)*w+i) for j in range(nv) for i in range(nu)]
    return mesh(name, vs, fs, m, [uvf(i/nu, j/nv) for j in range(nv+1) for i in range(nu+1)] if uvf else None, smooth)

def chart(o, zc=.055, zs=.036):
    """Hand-made lightmap chart for a lever (local -Y is out): knob and shaft each one clean island, instead of dozens of slivers."""
    U = o.data.attributes.new('lmu', 'FLOAT', 'CORNER'); V = o.data.attributes.new('lmv', 'FLOAT', 'CORNER')
    for p in o.data.polygons:
        c = p.center; ac = math.atan2(c.z, c.x); knob = o.data.materials[p.material_index] == IVORY
        for li in p.loop_indices:
            q = o.data.vertices[o.data.loops[li].vertex_index].co; r = math.hypot(q.x, q.z); a = math.atan2(q.z, q.x) if r > 1e-5 else ac; a = ac+(a-ac+math.pi) % (2*math.pi)-math.pi
            h = -q.y; U.data[li].value = a*(.0115 if knob else .0066); V.data[li].value = math.atan2(h-zc, r)*.014 if knob else (-.05+h if r > .004 else -.05+h+(.0066-r)*(1 if h > .02 else -1))

def toward(o, d):
    """Make a single-sided sheet face direction d: a lightmap only records the front."""
    if sum((p.normal*p.area for p in o.data.polygons), Vector()).dot(Vector(d)) < 0: o.data.flip_normals()
    return o

def weight(o, k):
    """Lightmap texel density of an object relative to the rest (2 = twice as sharp)."""
    a = o.data.attributes.get('lms') or o.data.attributes.new('lms', 'FLOAT', 'FACE')
    a.data.foreach_set('value', [k]*len(o.data.polygons)); return o

def screw(x, y, z, r=.0055):
    rr = rnd.uniform(0, 3); s = lathe('screw', [(r, 0), (r, r*.25), (r*.6, r*.55), (0, r*.65)], (x, y, z), BRASS, 14, OUTY)
    return [s, box('slot', (r*1.5, .0006, r*.24), (x, y-r*.62, z), IRON, 0, (0, rr, 0))]

# ---------------------------------------------------------------- scene
reset(); bpy.context.scene.render.threads_mode = 'FIXED'; bpy.context.scene.render.threads = 4
BRASS = mat('brass', '#b08d57', .32, 1); IRON = mat('iron', '#1d1c1a', .55, 1); GREEN = mat('green', '#2f4238', .45)
PLASTER = T('wall.plaster-white', 2.2, fn=lambda p: np.array([.90, .85, .765], 'f')*(1+.38*(p.mean(-1, keepdims=True)/p.mean()-1)), maps=512, name='plaster'); OAK = T('wall.oak', .9, fn=grey_to((.50, .345, .205), 1, .85), name='oak', turn=True)
BEAM = T('wall.walnut', 1.6, fn=grey_to((.36, .235, .135), 1, .8), size=512, name='beam')
FLOOR = T('floor.oak', 1.7, '#d8c0a0'); BRICK = T('wall.brick-white', 1.5, fn=lambda p: (p*np.array([1.32, 1.25, 1.14], 'f'))**.92, name='brick'); SOOT = T('wall.brick-red', 1.1, '#4a3a32', .95, 512, 256)
TRIM = mat('trim', '#dccdb0', .5); SLATE = mat('slate', '#3a3d3c', .5)

def shell():
    fl = box('floor', (6.2, 5.2, .1), (0, 0, -.05), FLOOR, 0); box('ceiling', (6.2, 5.2, .1), (0, 0, H+.05), PLASTER, 0)
    for y in (-1.75, -.6, .55, 1.7): box('beam', (6.0, .17, .2), (0, y, H-.095), BEAM, .012, grain='x')
    # north wall either side of the chimney breast
    box('n1', (1.6, .1, H), (-2.2, 2.55, H/2), PLASTER, 0); box('n2', (2.6, .1, H), (1.7, 2.55, H/2), PLASTER, 0)
    box('s', (6.2, .1, H), (0, -2.55, H/2), PLASTER, 0); box('e', (.1, 5, H), (3.05, 0, H/2), PLASTER, 0)
    y0, y1, z0, z1 = WIN
    box('w1', (.3, y0+2.5, H), (-3.15, (y0-2.5)/2, H/2), PLASTER, 0); box('w2', (.3, 2.5-y1, H), (-3.15, (y1+2.5)/2, H/2), PLASTER, 0)
    box('w3', (.3, y1-y0, z0), (-3.15, (y0+y1)/2, z0/2), PLASTER, 0); box('w4', (.3, y1-y0, H-z1), (-3.15, (y0+y1)/2, (H+z1)/2), PLASTER, 0)
    # tongue-and-groove dado, one grooved strip per run, with skirting and cap rail
    def dado(p, q, nrm, top=.92):
        p, q, nrm = Vector(p+(0,)), Vector(q+(0,)), Vector(nrm+(0,)); L = (q-p).length; d = (q-p)/L; k = max(1, round(L/.115)); w = L/k; prof = []
        for i in range(k): prof += [(i*w, .0115), (i*w+.007, .016), ((i+1)*w-.007, .016)]
        prof.append((L, .0115)); vs = [p+d*s+nrm*t+Vector((0, 0, z)) for z in (.1, top) for s, t in prof]; n = len(prof)
        fs = [(i, i+1, n+i+1, n+i) for i in range(n-1)]
        if d.cross(Vector((0, 0, 1))).dot(nrm) < 0: fs = [f[::-1] for f in fs]
        weight(mesh('dado', vs, fs, TRIM), 1.4); c = (p+q)/2; hor = abs(d.x) > .5
        for h, z, t in ((.12, .06, .024), (.035, top+.01, .034)):
            weight(box('rail', (L, t, h) if hor else (t, L, h), c+nrm*(t/2+.0005)+Vector((0, 0, z)), TRIM, .006), 1.8)
    dado((-3, 2.5), (-1.4, 2.5), (0, -1)); dado((.4, 2.5), (3, 2.5), (0, -1)); dado((3, -2.5), (-3, -2.5), (0, 1))
    dado((3, 2.5), (3, DOOR+.52), (-1, 0)); dado((3, DOOR-.52), (3, -2.5), (-1, 0))
    dado((-3, -2.5), (-3, y0-.09), (1, 0)); dado((-3, y1+.09), (-3, 2.5), (1, 0)); dado((-3, y0-.09), (-3, y1+.09), (1, 0), z0-.075)

WIN = (-1.15, 1.05, .62, 2.3); DOOR = -1.35

def window():
    y0, y1, z0, z1 = WIN; yc, zc, w, h = (y0+y1)/2, (z0+z1)/2, y1-y0, z1-z0; X = -3.14
    for y in (y0-.045, y1+.045): box('arch', (.03, .09, h+.02), (-2.985, y, zc), TRIM, .006)
    box('arch', (.034, w+.24, .11), (-2.983, yc, z1+.055), TRIM, .008); box('sill', (.26, w+.26, .04), (-2.98, yc, z0-.016), OAK, .008, grain='y')
    for y in (y0+.03, y1-.03, yc): box('jamb', (.07, .06, h), (X, y, zc), TRIM, .005)
    for z in (z0+.035, z1-.03): box('rail', (.062, w-.02, .065), (X, yc, z), TRIM, .005)
    for s in (-1, 1): box('munt', (.035, .024, h-.1), (X, yc+s*w/4, zc), TRIM, .004)
    for k in (1, 2): box('munt', (.035, w-.08, .024), (X, yc, z0+h*k/3), TRIM, .004)
    cyl('latch', .012, .05, (X+.05, yc, zc-.08), BRASS, 16); box('latchplate', (.012, .03, .1), (X+.04, yc, zc-.08), BRASS, .004)
    dyn(nolm(plane('window.glass', w, h, (X-.005, yc, zc), mat('glass', '#dfe8f5', .04, alpha=.07), (math.pi/2, 0, math.pi/2))))
    p = TEX+'dusk.jpg'; paint_backdrop(p); bd = image_mat('dusk', p, 1, .85); bd.node_tree.nodes['Principled BSDF'].inputs['Specular IOR Level'].default_value = 0
    def arc(u, v): a = math.pi*(1-u); return (-3.32-1.65*math.sin(a), yc+4.2*math.cos(a), -1.3+5.6*v)
    dyn(nolm(grid('window.backdrop', arc, 40, 1, bd, lambda u, v: (1-u, v))))
    # snow lying on the outer sill
    snow = mat('snow', '#b9c8e6', .9, emit='#8fa6d6', strength=.35)
    nolm(grid('snow', lambda u, v: (-3.18-.2*v, y0+u*w, z0-.02+math.sin(math.pi*v)**.5*(.075+.02*math.sin(u*9)+.012*math.sin(u*23+1))), 40, 8, snow))
    # linen curtains on a brass pole
    LINEN = T('fabric.linen', .6, fn=grey_to((.235, .315, .262)), name='linen-green', size=512, maps=512, rough=.95)
    tube('pole', [(-2.87, y0-.5, 2.46), (-2.87, yc, 2.46), (-2.87, y1+.5, 2.46)], .012, BRASS, 12)
    for y in (y0-.51, y1+.51): lathe('finial', [(0, -.022), (.016, -.014), (.022, 0), (.016, .014), (0, .022)], (-2.87, y, 2.46), BRASS, 16)
    for y in (y0-.42, y1+.42): tube('bracket', [(-3, y, 2.46), (-2.94, y, 2.452), (-2.87, y, 2.448)], .008, BRASS)
    for a, b, sd in ((y0-.47, y0-.03, 0), (y1+.03, y1+.47, 2)):
        folds = 7
        def f(u, v, a=a, b=b, sd=sd):
            amp = .034*(1-.35*v)*(1+.3*math.sin(u*5+sd)); s = 1+.05*math.sin(v*3+sd)*(1-v)
            return (-2.885+amp*math.sin(u*folds*2*math.pi+sd+.5*math.sin(3*v)), (a+b)/2+(u-.5)*(b-a)*s+.010*math.sin(u*31+v*4), .015+v*2.425)
        toward(grid('curtain', f, folds*12, 14, LINEN, lambda u, v: (u*1.6, v*4)), (1, 0, 0))
        for k in range(folds):
            y = a+(k+.25)/folds*(b-a); t = [(-2.87+.018*math.cos(q), y, 2.456+.018*math.sin(q)) for q in np.linspace(0, 2*math.pi, 9)[:-1]]; tube('ring', t, .0025, BRASS, 4, True)

FX, FY = -.5, 2.1           # chimney breast centre and front face
def fireplace():
    ow, oh = .92, .78; w = 1.8; ds = 2.62-FY; yc = FY+ds/2; hh = .06
    # one continuous mesh: separate boxes would show as steps in the lightmap
    a0, a1, b0, b1, t = FX-w/2, FX+w/2, FX-ow/2, FX+ow/2, oh+hh; q = [(a0, 0), (b0, 0), (b0, t), (b1, t), (b1, 0), (a1, 0), (a1, H), (a0, H)]; bk = {1: FY+.04, 2: FY+.04, 3: FY+.04, 4: FY+.04}
    mesh('breast', [(x, FY, z) for x, z in q]+[(x, bk.get(i, 2.5), z) for i, (x, z) in enumerate(q)], [tuple(range(8)), (7, 15, 8, 0), (5, 13, 14, 6), (1, 9, 10, 2), (2, 10, 11, 3), (3, 11, 12, 4)], BRICK)
    box('lintel', (ow+.26, .022, .1), (FX, FY-.006, oh+hh+.03), IRON, .004)
    # splayed firebox lining
    x0, x1, i0, i1, yb = FX-ow/2+.002, FX+ow/2-.002, FX-.31, FX+.31, 2.56; z0, z1 = hh, hh+oh
    P = [(x0, FY+.03, z0), (x1, FY+.03, z0), (i1, yb, z0), (i0, yb, z0), (x0, FY+.03, z1), (x1, FY+.03, z1), (i1, yb-.1, z1), (i0, yb-.1, z1)]
    mesh('firebox', P, [(3, 2, 1, 0)[::-1], (3, 0, 4, 7)[::-1], (2, 3, 7, 6)[::-1], (1, 2, 6, 5)[::-1], (4, 5, 6, 7)[::-1]], SOOT)
    box('hearth', (w+.16, FY-1.66+.034, hh), (FX, (1.66+FY+.034)/2, hh/2), SLATE, .008)
    box('mantel', (w+.22, .27, .13), (FX, FY-.11, 1.24), OAK, .014, grain='x', seg=3)
    # iron grate and logs
    for x in (-.24, .24): tube('dog', [(FX+x, 2.45, .16), (FX+x, 2.2, .16), (FX+x, 2.14, .17), (FX+x, 2.12, .27)], .011, IRON); lathe('dogtop', [(0, -.02), (.02, 0), (0, .02)], (FX+x, 2.12, .285), IRON, 16)
    for x in (-.24, .24):
        for y in (2.2, 2.42): cyl('leg', .011, .1, (FX+x, y, .11), IRON, 10)
    for k in range(5): tube('bar', [(FX-.3, 2.18+k*.06, .172), (FX+.3, 2.18+k*.06, .172)], .008, IRON)
    BARK = T('timber.grey-oak', .5, fn=grey_to((.20, .13, .085)), size=512, maps=256, name='bark'); ENDS = T('wall.oak', .3, '#d9b98c', size=256, maps=256)
    def log(a, b, r, seed):
        a, b = Vector(a), Vector(b); L = (b-a).length; q = random.Random(seed); ph = [q.uniform(0, 6) for _ in range(3)]
        def f(u, v):
            t = 2*math.pi*u; rr = r*(1+.07*math.sin(3*t+ph[0])+.045*math.sin(5*t+ph[1]+2*v)+.03*math.sin(9*v+ph[2])); return (rr*math.cos(t), rr*math.sin(t), v*L)
        rot = (b-a).to_track_quat('Z', 'Y').to_matrix().to_4x4(); o = grid('log', f, 18, 5, BARK, lambda u, v: (u*r*12, v*L*2)); o.matrix_world = Matrix.Translation(a) @ rot
        for v, z in ((0, -1), (1, 1)):
            ring = [f(i/18, v) for i in range(18)]; e = mesh('logend', ring+[(0, 0, v*L)], [((i, (i+1) % 18, 18) if z > 0 else ((i+1) % 18, i, 18)) for i in range(18)], ENDS); e.matrix_world = o.matrix_world
        bpy.context.view_layer.update()
    log((FX-.33, 2.24, .235), (FX+.3, 2.27, .235), .055, 1); log((FX-.27, 2.40, .24), (FX+.33, 2.37, .24), .06, 2); log((FX-.22, 2.2, .325), (FX+.27, 2.41, .345), .048, 3)
    ember = mat('ember', '#2a120a', .9, emit='#ff5a14', strength=3.2)
    nolm(grid('embers', lambda u, v: (FX+(u-.5)*.5, 2.2+v*.26, .182+.022*math.sin(u*17)*math.sin(v*13+u*5)), 16, 8, ember))
    ash = grid('ash', lambda u, v: (FX+(u-.5)*.62, 2.16+v*.36, .064+.03*math.sin(math.pi*u)*math.sin(math.pi*v)), 14, 8, mat('ash', '#5b5550', 1)); toward(ash, (0, 0, 1))
    if MODE == 'preview':
        p = TEX+'../../.cache/out/flame.png'; paint_flame(p); fm = image_mat('flame', p, 1, 6); nt = fm.node_tree; ti = next(n for n in nt.nodes if n.type == 'TEX_IMAGE'); nt.links.new(ti.outputs['Alpha'], nt.nodes['Principled BSDF'].inputs['Alpha'])
    else: fm = mat('flame', '#ff9a4a', 1, alpha=.0)
    for k, (x, y, w_, h_) in enumerate([(-.13, 2.33, .30, .42), (.12, 2.35, .32, .50), (.0, 2.25, .34, .34)]):
        o = plane(f'flame.fire.{k}', w_, h_, (FX+x, y, .24+h_/2), fm, OUTY); set_origin(o, (FX+x, y, .24)); dyn(nolm(o))
    dyn(nolm(box('anchor.fire', (.01,)*3, (FX, 2.3, .4), IRON, 0)))
    # mantel styling: one leaning picture and two vases, off centre
    p = TEX+'hills.jpg'; paint_picture(p); art = image_mat('hills', p, .85); z = 1.305
    fw, fh, cy, tilt = .60, .44, FY-.05, math.radians(-7); ax = FX-.34; fr = []
    for dx, dz, sx, sz in ((0, fh/2, fw+.03, .03), (0, -fh/2, fw+.03, .03), (-fw/2, 0, .03, fh), (fw/2, 0, .03, fh)): fr.append(box('frame', (sx, .025, sz), (dx, 0, dz), OAK, .004, grain='x' if sx > sz else 'z'))
    fr.append(plane('hills', fw-.02, fh-.02, (0, -.002, 0), art, OUTY)); f = join(fr, 'picture'); set_origin(f, (0, 0, 0)); f.location = (ax, cy, z+fh/2+.013); f.rotation_euler = (tilt, 0, 0)
    v = prop('decor.vase-brass', (FX+.50, FY-.12, z), .4, .55); [retouch(m, 256) for m in v.data.materials]
    lathe('jar', [(0, 0), (.045, 0), (.062, .03), (.068, .07), (.055, .115), (.032, .135), (.034, .155), (.028, .155), (.026, .135), (.02, .12)], (FX+.71, FY-.1, z), mat('stoneware', '#d8cbb4', .55), 32)

def switch(i, x, z, y):
    """One breaker: brass plate and collar, bakelite lever, jewel lens above, blank label below."""
    st = [box('plate', (.040, .004, .084), (x, y-.002, z), BRASS, .0018)]
    for s in (-1, 1): st += screw(x, y-.004, z+s*.034, .0038)
    st.append(lathe('collar', [(.0175, 0), (.0175, .003), (.0155, .005), (.0155, .011), (.0135, .0135), (.0105, .0135), (.0095, .006), (0, .006)], (x, y-.004, z), BRASS, 28, OUTY))
    st.append(lathe('bezel', [(.0115, 0), (.0115, .003), (.0095, .006), (.0078, .006), (.0078, .001)], (x, y, z+.088), BRASS, 24, OUTY))
    ly = z-.098; st.append(box('holder', (.056, .0025, .030), (x, y-.0012, ly), BRASS, .001))
    for dx, dz, sx, sz in ((0, .0135, .056, .003), (0, -.0135, .056, .003), (-.0265, 0, .003, .030), (.0265, 0, .003, .030)): st.append(box('lip', (sx, .003, sz), (x+dx, y-.0035, ly+dz), BRASS, .001))
    lb = plane('label', .050, .024, (x, y-.0028, ly), LABEL, OUTY); c, r = i % 2, (i//2) % 4
    for l, (u, v) in zip(lb.data.uv_layers[0].data, [(0, 0), (1, 0), (1, 1), (0, 1)]): l.uv = ((c+u*.94+.03)/2, (3-r+v*.92+.04)/4)
    st.append(lb); weight(join(st, 'switchplate'), 3.2)
    led = lathe(f'switch.led.{i}', [(.0078, 0), (.0074, .0035), (.0045, .0062), (0, .0072)], (x, y-.002, z+.088), mat(f'led{i}', '#5a2408', .12+.004*i, emit='#ff8a2c', strength=1.2, coat=1), 20, OUTY); dyn(nolm(led), index=i)
    lv = join([lathe('shaft', [(0, -.004), (.0068, -.004), (.0070, .010), (.0060, .018), (.0066, .040), (0, .041)], (x, y-.010, z), BAKELITE, 24, OUTY),
               lathe('knob', [(0, .036), (.0080, .036), (.0098, .040), (.0118, .050), (.0120, .058), (.0104, .066), (.0062, .0705), (0, .0715)], (x, y-.010, z), IVORY, 28, OUTY)], f'switch.{i}')
    set_origin(lv, (x, y-.010, z)); weight(lv, 7); chart(lv); dyn(lv, action='switch', index=i, label='Switch'); PIV.append((x, y, z))
    if MODE == 'preview': lv.rotation_euler.x = math.radians(25 if i in (1, 4, 6) else -25)

PIV = []
def panel():
    global LABEL, BAKELITE, IVORY
    p = TEX+'labels.jpg'; paint_labels(p); LABEL = image_mat('labels', p, .9); BAKELITE = mat('bakelite', '#1c120d', .28, coat=.35); IVORY = mat('ivory', '#eadfc4', .3, coat=.4)
    ENAMEL = mat('panel-enamel', '#1f2a29', .38, coat=.25); x, z = PANEL; W = 2.5; yb = W-.036; fw = .042; st = []
    st.append(box('back', (PW-.02, .036, PH-.02), (x, W-.018, z), ENAMEL, .001))
    for dz, s in ((PH/2-fw/2, 1), (-PH/2+fw/2, -1)): st.append(box('stile', (PW, .058, fw), (x, W-.029, z+dz), OAK, .006, grain='x', seg=3))
    for dx in (-PW/2+fw/2, PW/2-fw/2): st.append(box('stile', (fw, .056, PH-fw*2+.002), (x+dx, W-.028, z), OAK, .006, grain='z', seg=3))
    for dx in (-1, 1):
        for dz in (-1, 1):
            st += screw(x+dx*(PW/2-fw/2), W-.058, z+dz*(PH/2-fw/2), .0065); st += screw(x+dx*(PW/2-fw-.022), yb, z+dz*(PH/2-fw-.022), .005)
    # fine brass inlay, and a rule between switches and main fuse
    ix, iz = PW/2-fw-.010, PH/2-fw-.010; fx = x+PW/2-fw-.086
    for dz in (-iz, iz): st.append(box('inlay', (ix*2, .0012, .0018), (x, yb-.0004, z+dz), BRASS, 0))
    for dx in (-ix, ix): st.append(box('inlay', (.0018, .0012, iz*2), (x+dx, yb-.0004, z), BRASS, 0))
    st.append(box('rule', (.0018, .0012, iz*2-.05), (fx-.078, yb-.0004, z), BRASS, 0)); weight(join(st, 'panelboard'), 2.6)
    # switch row
    a, b = x-ix+.012, fx-.078-.008; gaps = (N-1)//GROUP; gap = .02; pitch = (b-a-gaps*gap)/N; sz = z+.004
    for i in range(N): switch(i, a+pitch*(i+.5)+gap*(i//GROUP), sz, yb)
    # main fuse: knife switch on a porcelain base
    PORC = mat('porcelain', '#e9e0cc', .22, coat=.5); RED = mat('fuse-red', '#8c1c12', .34, coat=.3); hz = z-.085; tz = z+.065; st = []
    st.append(box('base', (.108, .022, .27), (fx, yb-.011, z-.005), PORC, .009, seg=4)); fy = yb-.022
    for s in (-1, 1):
        st += [box('foot', (.022, .004, .046), (fx+s*.026, fy-.002, hz-.012), BRASS, .001), box('foot', (.022, .004, .046), (fx+s*.026, fy-.002, tz+.006), BRASS, .001)]
        for t in (-1, 1): st += [box('ear', (.0022, .024, .018), (fx+s*.026+t*.0042, fy-.014, hz), BRASS, .0008), box('jaw', (.0022, .026, .026), (fx+s*.026+t*.0042, fy-.015, tz), BRASS, .0008)]
        st += screw(fx+s*.026, fy-.004, hz-.028, .005); st += screw(fx+s*.026, fy-.004, tz+.023, .005)
        st.append(cyl('pin', .003, .016, (fx+s*.026, fy-.017, hz), BRASS, 12, (0, math.pi/2, 0), .0006))
    weight(join(st, 'fusebase'), 2.6); hy = fy-.017
    h = [box('blade', (.0055, .013, tz-hz+.02), (fx+s*.026, hy, (tz+hz)/2+.006), BRASS, .001) for s in (-1, 1)]
    h.append(box('bar', (.076, .024, .022), (fx, hy-.006, hz+.092), RED, .005, seg=3))
    h.append(tube('stem', [(fx, hy-.016, hz+.092), (fx, hy-.032, hz+.092)], .006, BRASS, 12))
    h.append(lathe('grip', [(0, 0), (.009, .001), (.0115, .006), (.0105, .016), (.0125, .034), (.0165, .052), (.0175, .062), (.0145, .072), (.007, .0775), (0, .078)], (fx, hy-.028, hz+.092), RED, 28, OUTY))
    h = join(h, 'fuse.handle'); set_origin(h, (fx, hy, hz)); weight(h, 3); dyn(h, action='fuse', label='Main fuse')
    # cloth-covered feed up the wall, through a brass gland and saddles
    CLOTH = mat('cloth-cable', '#5a3a28', .95); cx = fx+.0; top = z+PH/2; st = [lathe('gland', [(.02, 0), (.02, .008), (.013, .012), (.013, .03), (.009, .034)], (cx, W-.026, top), BRASS, 20)]
    st.append(tube('feed', [(cx, W-.026, top+.02), (cx, W-.022, top+.14), (cx, W-.012, top+.26), (cx, W-.012, 2.4), (cx, W-.012, H-.01)], .0075, CLOTH, 12))
    for zz in (top+.30, 2.36, 2.66): st += [box('saddle', (.036, .004, .014), (cx, W-.002, zz), BRASS, .001), tube('strap', [(cx-.0105, W-.004, zz), (cx-.007, W-.019, zz), (cx, W-.022, zz), (cx+.007, W-.019, zz), (cx+.0105, W-.004, zz)], .0028, BRASS, 6)]
    weight(join(st, 'feed'), 1.6)
    # picture light
    pz, py, L = 1.945, W-.23, .46; st = [lathe('rose', [(.032, 0), (.032, .006), (.022, .012), (.009, .014)], (x, W, pz+.015), BRASS, 24, OUTY), tube('arm', [(x, W-.01, pz+.015), (x, W-.09, pz+.055), (x, W-.18, pz+.055), (x, py+.004, pz+.03)], .0065, BRASS, 12)]
    R = .034; angs = [math.radians(-12+k*204/14) for k in range(15)]
    for rr, flip in ((R, 1), (R-.002, 0)): st.append(grid('shade', lambda u, v, rr=rr: (x+(u-.5)*L, py+rr*math.cos(angs[0]+(angs[-1]-angs[0])*(v if not flip else 1-v)), pz+rr*math.sin(angs[0]+(angs[-1]-angs[0])*(v if not flip else 1-v))), 1, 14, BRASS))
    for s in (-1, 1): st.append(cyl('cap', R+.001, .004, (x+s*L/2, py, pz), BRASS, 32, (0, math.pi/2, 0), .001))
    weight(join(st, 'picturelight'), 1.4)
    dyn(nolm(cyl('panel.lamp', .010, L-.04, (x, py, pz+.008), mat('panel-lamp', '#ffe2b8', .4, emit='#ffc58a', strength=14), 16, (0, math.pi/2, 0))))
    light('panel', 'panel', 'AREA', (x, py-.0, pz-.006), 30, '#ffc58a', L-.05, (math.radians(24), 0, 0), .035)

def furniture():
    # wool rug
    WOOL = T('floor.carpet-wool', .8, fn=grey_to((.74, .69, .60)), size=512, name='wool', maps=512); r = box('rug', (2.75, 1.95, .016), (-.62, .55, .008), WOOL, .006)
    for s in (-1, 1): box('stripe', (.05, 1.95-.004, .0168), (-.62+s*1.24, .55, .0086), T('fabric.linen', .6, name='linen-green'), .004)
    # sofa, cognac leather, facing the fire
    a = math.radians(-9); s = prop('sofa.two-seat', (-.86, -.42, .012), a); [retouch(m, 1024, grey_to((.36, .175, .085), 1, .9), 512) for m in s.data.materials]
    drape(s); cushion(tuple(s.matrix_world @ Vector((.44, .035, .585))), (math.radians(70), math.radians(5), a+.16), .39, T('fabric.linen', .6, name='linen-green'))
    # armchair, oak and green
    c = prop('chair.arm-modern', (-2.1, 1.28, .0), math.radians(-68)); green = T('fabric.linen', .6, name='linen-green')
    for i, m in enumerate(c.data.materials):
        if 'pillow' in m.name:
            c.data.materials[i] = green; uv = c.data.uv_layers['UVMap']
            for p in c.data.polygons:
                if p.material_index == i:
                    k = max(range(3), key=lambda k: abs(p.normal[k]))
                    for li in p.loop_indices: v = c.data.vertices[c.data.loops[li].vertex_index].co/.6; uv.data[li].uv = (v.y, v.z) if k == 0 else (v.x, v.z) if k == 1 else (v.x, v.y)
        else: retouch(m, 512, None, 256)
    # round oak table
    tx, ty = TABLE; box_ = lathe('tabletop', [(0, -.016), (.37, -.016), (.385, -.006), (.385, .008), (.375, .016), (0, .016)], (tx, ty, .424), OAK, 64)
    for k in range(3):
        t = math.radians(90+120*k); q = Vector((math.cos(t), math.sin(t), 0)); tube('leg', [Vector((tx, ty, .41))+q*.20, Vector((tx, ty, .21))+q*.255, Vector((tx, ty, .012))+q*.31], .017, OAK, 12)
    cyl('apron', .23, .03, (tx, ty, .394), OAK, 40)
    lantern((tx-.08, ty+.06, .44)); book((tx+.16, ty-.13, .44), (.15, .21, .028), .5, '#2f4238'); book((tx+.158, ty-.128, .468), (.13, .19, .022), .22, '#a4502f')
    # window bench
    for y in (-.62, .52): box('benchleg', (.28, .04, .40), (-2.77, y, .20), OAK, .006, grain='z')
    box('bench', (.32, 1.42, .045), (-2.77, -.05, .4225), OAK, .01, grain='y', seg=3)
    # tall plant in the north-west corner
    p = nolm(prop('plant.floor-tall', (-2.52, 2.10, 0), .5, 1.12)); [retouch(m, 512, None, 256) for m in p.data.materials]

TABLE = (-1.0, 1.02)

def drape(sofa):
    """Rust wool throw over the back of the sofa: a strip wrapped on the sofa by casting rays at it."""
    RUST = T('fabric.linen', .5, fn=grey_to((.56, .235, .125)), name='wool-rust', size=512, maps=512, rough=.95)
    cx, cw, cy, cz = -.36, .46, -.285, .585; nu, nv = 26, 44; pts = np.zeros((nv+1, nu+1, 3))
    for j in range(nv+1):
        t = math.radians(-50+j/nv*272)
        for i in range(nu+1):
            x = cx+(i/nu-.5)*cw+.012*math.sin(j*.23+i*.3); d = Vector((0, math.cos(t), math.sin(t))); L = 1.
            hit, loc, nrm, _ = sofa.ray_cast(Vector((x, cy, cz))+d*L, -d); q = (loc if hit else Vector((x, cy, cz))+d*.12); pts[j, i] = q+d*(.013+(.009*math.sin(i*1.15+.5*math.sin(j*.2))+.005*math.sin(i*2.3+1))*min(1, .25+abs(j/nv-.42)*2.2))
    for _ in range(4):
        k = pts.copy(); k[1:-1] = (pts[:-2]+2*pts[1:-1]+pts[2:])/4; pts = k
    # let both ends hang from the widest point instead of tucking under
    m = nv//2
    for rng in (range(m, nv+1),):
        far = None
        for j in rng:
            y = pts[j, :, 1]; far = y.copy() if far is None else np.minimum(far, y)
            pts[j, :, 1] = far
    pts[..., 1] += .004*np.sin(np.arange(nu+1)*1.1)[None]*np.linspace(0, 1, nv+1)[:, None]
    arc = np.r_[0, np.cumsum(np.linalg.norm(np.diff(pts[:, nu//2], axis=0), axis=1))]
    g = grid('throw', lambda u, v: tuple(sofa.matrix_world @ Vector(pts[round(v*nv), round(u*nu)])), nu, nv, RUST, lambda u, v: (u*.9, arc[round(v*nv)]/.5)); toward(g, (0, 0, 1))
    for i in range(nu+1):
        for j, dz in ((nv, -1),):
            p = sofa.matrix_world @ Vector(pts[j, i]); toward(mesh('fringe', [p+Vector((-.004, 0, .002)), p+Vector((.004, 0, .002)), p+Vector((.003+.003*math.sin(i*3), .002, -.045)), p+Vector((-.003+.003*math.sin(i*3), .002, -.045))], [(0, 1, 2, 3)], RUST), (0, -1, 0))
    return g

def cushion(loc, rot, s, m):
    def f(side):
        def g(u, v):
            a, b = u*2-1, v*2-1; k = max(0., (1-a*a)*(1-b*b))**.42; pin = 1-.06*(1-abs(a*b)); return (a*s/2*(1-.05*b*b*(1-abs(a))), b*s/2*(1-.05*a*a*(1-abs(b))), side*k*s*.21)
        return g
    o = join([grid('cu', f(1), 14, 14, m, lambda u, v: (u*.7, v*.7)), grid('cu', f(-1), 14, 14, m, lambda u, v: (u*.7, v*.7))], 'cushion')
    bm = bmesh.new(); bm.from_mesh(o.data); bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=.0005); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(o.data); bm.free(); o.location = loc; o.rotation_euler = rot; return o

def book(loc, size, rz, color):
    w, d, h = size; x, y, z = loc; c = mat('book'+color, color, .7); pg = mat('pages', '#dccfb4', .9); R = lambda px, py: (x+px*math.cos(rz)-py*math.sin(rz), y+px*math.sin(rz)+py*math.cos(rz))
    for zz in (z+.0015, z+h-.0015): box('cover', (w, d, .003), (*R(0, 0), zz), c, .001, (0, 0, rz), 1)
    box('spine', (.004, d, h), (*R(-w/2, 0), z+h/2), c, .0015, (0, 0, rz), 1); box('pages', (w-.008, d-.010, h-.006), (*R(0, 0), z+h/2), pg, 0, (0, 0, rz))

def lantern(loc, s=1.):
    """Oil lantern, 33 cm: brass tank and cap, glass globe, wire guard, bail handle."""
    x, y, z = loc; st = [lathe('tank', [(0, 0), (.066, 0), (.070, .004), (.070, .010), (.064, .016), (.066, .042), (.058, .056), (.040, .064), (.034, .070), (.034, .080), (.046, .084), (.046, .088), (.016, .090), (.013, .102), (.004, .104), (0, .104)], loc, BRASS, 40)]
    st.append(lathe('cap', [(.040, .212), (.046, .214), (.046, .222), (.036, .232), (.030, .252), (.040, .256), (.040, .262), (.022, .276), (.008, .282), (0, .283)], loc, BRASS, 36))
    for k in range(4):
        t = math.pi/4+k*math.pi/2; c, q = math.cos(t), math.sin(t); st.append(tube('guard', [(x+c*.045, y+q*.045, z+.086), (x+c*.062, y+q*.062, z+.13), (x+c*.060, y+q*.060, z+.175), (x+c*.044, y+q*.044, z+.216)], .0022, BRASS, 6))
    for s_ in (-1, 1): st.append(tube('side', [(x+s_*.064, y, z+.012), (x+s_*.088, y, z+.05), (x+s_*.088, y, z+.19), (x+s_*.040, y, z+.242)], .0045, BRASS, 8))
    st.append(tube('bail', [(x-.086, y, z+.17), (x-.080, y+.045, z+.10), (x, y+.075, z+.055), (x+.080, y+.045, z+.10), (x+.086, y, z+.17)], .0025, IRON, 8)); weight(join(st, 'lantern'), 1.6)
    nolm(lathe('globe', [(.038, .088), (.050, .108), (.055, .138), (.050, .170), (.040, .200), (.038, .213)], loc, mat('lampglass', '#ffe9c8', .05, alpha=.10), 32))
    fm = lib._mats['flame']; o = plane('flame.lantern', .030, .058, (x, y, z+.104+.029), fm, OUTY); set_origin(o, (x, y, z+.104)); dyn(nolm(o)); dyn(nolm(box('anchor.lantern', (.01,)*3, (x, y, z+.13), IRON, 0)))
    light('lantern', 'base', 'POINT', (x, y, z+.150), 34, '#ff9f52', .022)

def east():
    # oak door to the kitchen
    y, X, w, h = DOOR, 3.0, .85, 2.05
    for s in (-1, 1): box('casing', (.032, .095, h+.02), (X-.016, y+s*(w/2+.0475), (h+.02)/2), TRIM, .006)
    box('casing', (.036, w+.23, .115), (X-.018, y, h+.0675), TRIM, .008)
    for k in range(5): box('board', (.03, w/5-.0015, h-.008), (X-.012, y-w/2+w/10+k*w/5, h/2+.002), OAK, .004, grain='z', seg=1)
    for z in (.36, 1.02, 1.72): box('ledge', (.022, w-.05, .13), (X-.037, y, z), OAK, .006, grain='y')
    kx, ky = X-.027, y+w/2-.055; r = (0, -math.pi/2, 0)
    box('kplate', (.005, .044, .16), (kx-.002, ky, 1.18), BRASS, .002); lathe('knob', [(.018, 0), (.012, .006), (.009, .022), (.020, .034), (.027, .046), (.024, .058), (.012, .064), (0, .065)], (kx-.004, ky, 1.20), BRASS, 28, r)
    for z in (.36, 1.72): box('hinge', (.005, .34, .034), (X-.050, y-w/2+.18, z), IRON, .002); cyl('knuckle', .009, .07, (X-.046, y-w/2+.004, z), IRON, 12)
    # painted bookcase
    by, bw, bh, bd = .62, 1.15, 2.08, .30; xc = 3-.024-bd/2
    for s in (-1, 1): box('side', (bd, .028, bh), (xc, by+s*(bw/2-.014), bh/2), GREEN, .003)
    box('bcback', (.012, bw-.05, bh-.02), (3-.03, by, bh/2), GREEN, 0); box('crown', (bd+.03, bw+.05, .05), (xc-.012, by, bh+.012), GREEN, .010, seg=3); box('plinth', (bd-.02, bw-.05, .09), (xc+.004, by, .045), GREEN, .003)
    zs = [.105, .50, .87, 1.22, 1.55, 1.83]
    for z in zs: box('shelf', (bd-.012, bw-.056, .026), (xc+.002, by, z), GREEN, .003)
    cols = ['#6a2f22', '#2b3b33', '#c9b48c', '#3c3a37', '#8a6a3c', '#ddd0b4', '#24344a', '#a4502f', '#55604f']
    def run(y0, y1, z, hmax, lean=False):
        yy = y0
        while yy < y1-.02:
            t = rnd.uniform(.018, .042); hh = hmax*rnd.uniform(.72, .97); d = rnd.uniform(.15, .20); c = mat('bk'+(k := rnd.choice(cols)), k, .72)
            box('bk', (d, t-.0012, hh), (2.735+d/2, yy+t/2, z+.0135+hh/2), c, .0025, seg=1); box('bkp', (d-.02, t-.007, .002), (2.742+d/2, yy+t/2, z+.0135+hh), mat('pages', '#dccfb4', .9), 0); yy += t
        return yy
    run(.10, .62, zs[4], .235); run(.72, 1.14, zs[3], .27); run(.10, .52, zs[2], .29); run(.10, .33, zs[3], .26); run(.66, 1.14, zs[1], .30)
    v = prop('decor.vase-ceramic', (2.82, .93, zs[4]+.013), .3, .58); [retouch(m, 256) for m in v.data.materials]
    lathe('bowl', [(0, 0), (.05, 0), (.055, .008), (.10, .05), (.118, .085), (.113, .086), (.094, .052), (.045, .012), (0, .010)], (2.81, .86, zs[2]+.013), mat('stoneware', '#d8cbb4', .55), 40)
    for k, (s, c) in enumerate(((.24, '#3c3a37'), (.22, '#c9b48c'), (.20, '#6a2f22'))): book((2.82, .30, zs[1]+.013+k*.032), (.17, s, .031), math.pi+.05*k, c)
    b = lathe('basket', [(0, 0), (.115, 0), (.125, .02), (.132, .14), (.128, .21), (.121, .21), (.122, .14), (.11, .02), (0, .015)], (2.815, .86, zs[0]+.013), T('fabric.boucle', .25, fn=grey_to((.60, .45, .29)), size=256, maps=256, name='wicker'), 36)

def south():
    # behind the spawn: a peg rail and one picture-quiet wall
    box('pegrail', (1.5, .022, .085), (-.9, -2.489, 1.62), OAK, .006, grain='x')
    for k in range(5): lathe('peg', [(.011, 0), (.008, .008), (.008, .05), (.013, .058), (.013, .066), (0, .070)], (-1.5+k*.3, -2.478, 1.62), OAK, 16, (-math.pi/2+math.radians(8), 0, 0))
    m = T('fabric.linen', .5, name='wool-rust')
    def f(u, v):                                                   # scarf on the second peg
        a = (u-.5); s = .11+.10*(1-v)**.5; return (-1.2+a*s, -2.40-.02*math.cos(a*2.6)-.016*math.sin(u*16)*(1.15-v)-.03*v*(1-abs(a)*2), 1.635-.95*(1-v)-.10*abs(a)*v)
    toward(grid('scarf', f, 24, 24, m, lambda u, v: (u*.5, v*2)), (0, 1, 0))
    st = prop('ottoman.round', (-.72, -2.17, 0), .06, .72); [retouch(x, 512, grey_to((.33, .17, .09), 1, .9), 256) for x in st.data.materials]

bpy.context.scene.cycles.caustics_reflective = bpy.context.scene.cycles.caustics_refractive = False      # brass and glass only add noise
shell(); window(); fireplace(); panel(); furniture(); east(); south()

# ---------------------------------------------------------------- light
light('dusk', 'base', 'AREA', (-2.98, -.05, 1.47), 140, '#7f9fe0', 2.1, (0, math.radians(-90), 0), 1.6)
bpy.data.objects['dusk'].data.size = 1.6; bpy.data.objects['dusk'].data.size_y = 2.1
light('fire1', 'fire', 'POINT', (FX-.10, 2.27, .47), 80, '#ff9444', .09); light('fire2', 'fire', 'POINT', (FX+.12, 2.20, .36), 60, '#ff9a4a', .07)

# ---------------------------------------------------------------- output
def oidn(px):
    """Denoise a baked lightmap with OpenImageDenoise: show it on a glowing plane to an orthographic camera and let Cycles denoise that render."""
    lum = px.sum(-1); third = np.sort(np.stack([np.roll(lum, (dy, dx), (0, 1)) for dy in (-1, 0, 1) for dx in (-1, 0, 1)]), 0)[-3]
    px = px*np.where(lum > 1.4*third+1e-3, third/np.maximum(lum, 1e-6), 1)[..., None].astype('f')          # lone fireflies first, or they bloom into soft spots
    h, w = px.shape[:2]; main = bpy.context.scene; sc = bpy.data.scenes.new('dn'); im = bpy.data.images.new('dn', w, h, float_buffer=True, alpha=False)
    im.pixels.foreach_set(np.dstack([px[::-1], np.ones((h, w), 'f')]).astype('f').ravel()); im.update()
    m = bpy.data.materials.new('dn'); m.use_nodes = True; nt = m.node_tree; nt.nodes.clear(); t = nt.nodes.new('ShaderNodeTexImage'); t.image = im; t.interpolation = 'Closest'
    e = nt.nodes.new('ShaderNodeEmission'); o = nt.nodes.new('ShaderNodeOutputMaterial'); nt.links.new(t.outputs[0], e.inputs[0]); nt.links.new(e.outputs[0], o.inputs[0])
    q = plane('dn', 1, 1, (0, 0, 0), m); main.collection.objects.unlink(q); sc.collection.objects.link(q)
    c = bpy.data.objects.new('dn', bpy.data.cameras.new('dn')); sc.collection.objects.link(c); c.location = (0, 0, 1); c.data.type = 'ORTHO'; c.data.ortho_scale = 1; sc.camera = c
    r = sc.render; r.engine = 'CYCLES'; r.resolution_x, r.resolution_y = w, h; r.filepath = OUT+'living.dn.exr'; r.image_settings.file_format = 'OPEN_EXR'; r.image_settings.color_depth = '32'
    sc.cycles.samples = 1; sc.cycles.use_denoising = True; sc.cycles.denoiser = 'OPENIMAGEDENOISE'; sc.cycles.pixel_filter_type = 'BOX'; sc.cycles.filter_width = .01; sc.cycles.use_adaptive_sampling = False
    bpy.ops.render.render(write_still=True, scene='dn'); ex = bpy.data.images.load(r.filepath, check_existing=False); a = np.empty(w*h*4, 'f'); ex.pixels.foreach_get(a)
    out = a.reshape(h, w, 4)[::-1, :, :3].copy(); print('oidn mean', px.mean(), '->', out.mean(), flush=True)
    bpy.data.images.remove(ex); bpy.data.images.remove(im); bpy.data.objects.remove(q); bpy.data.objects.remove(c); bpy.data.scenes.remove(sc); bpy.data.materials.remove(m); return np.maximum(out, 0)

VIEWS = {'spawn': ((0, -1.7, 1.6), (0, 2.4, 1.32), 70), 'panel': ((1.72, 1.76, 1.52), (1.75, 2.5, 1.46), 62), 'west': ((.9, -1.0, 1.6), (-3, .15, 1.2), 70), 'east': ((-1.0, -.9, 1.6), (3, .05, 1.2), 70),
         'southw': ((1.2, 1.6, 1.6), (-.6, -2.5, 1.1), 70), 'fire': ((-.3, .2, 1.3), (-.5, 2.3, .8), 60), 'sofa': ((1.6, 1.3, 1.6), (-1.1, -.1, .45), 60), 'back': ((.4, -2.0, 1.6), (-.9, .4, .5), 70), 'lamp': ((-.1, .45, .95), (-.55, 1.0, .55), 50), 'nook': ((1.3, .6, 1.6), (1.6, 2.5, 1.5), 65)}

def cull():
    """Drop faces nobody can see (outside the shell, under things on the floor): saves lightmap space."""
    for o in [o for o in bpy.context.scene.objects if o.type == 'MESH' and not o.get('nolm') and not o.get('dyn')]:
        apply([o]); bm = bmesh.new(); bm.from_mesh(o.data); mw = o.matrix_world; n3 = mw.to_3x3(); dead = []
        for f in bm.faces:
            c = mw @ f.calc_center_median(); n = n3 @ f.normal
            if (c.z < .002 and n.z < -.9) or (c.z > H-.001 and n.z > .9) or (c.x > 2.985 and n.x > .9) or (c.y < -2.49 and n.y < -.9) or (c.y > 2.499 and n.y > .9) or (c.x < -3.28 and n.x < -.9) or c.z < -.01 or c.z > H+.01: dead.append(f)
            elif abs(c.x) > 3.001 and abs(n.y) > .9 and abs(c.y) > 2.4: dead.append(f)
        bmesh.ops.delete(bm, geom=dead, context='FACES'); bm.to_mesh(o.data); bm.free()

if MODE == 'preview':
    want = sys.argv[2:] or ['spawn', 'panel', 'west', 'east']; big = 'big' in want
    for v in want:
        if v in ('big',): continue
        name, _, g = v.partition(':'); loc, tgt, fov = VIEWS[name]
        preview(f'/tmp/living_{name}{"_"+g if g else ""}.png', loc, tgt, [g] if g else None, fov, (1280, 720) if big else (640, 360), 64 if big else 16)
else:
    if MODE == 'draft': bpy.ops.wm.save_as_mainfile(filepath='/tmp/living.blend')
    cull(); tri = sum(len(p.vertices)-2 for o in bpy.context.scene.objects if o.type == 'MESH' for p in o.data.polygons); print('TRIANGLES', tri)
    src = inspect.getsource(lib.finish); hook = '    bpy.ops.uv.pack_islands('          # lib has no per-object texel density: add it here, between scaling and packing
    assert src.count(hook) == 1; src = src.replace(hook, "    bpy.ops.object.mode_set(mode='OBJECT'); _density(objs); bpy.ops.object.mode_set(mode='EDIT')\n"+hook)
    for a_, b_ in (('margin=1.5/size', 'margin=3/size'), ('sample_clamp_indirect = 4', 'sample_clamp_indirect = .8')): assert a_ in src; src = src.replace(a_, b_)
    def _density(objs):
        den = {}
        for o in objs:                                         # texels per metre that smart_project gave everything else
            uv = o.data.uv_layers['LM'].data; P = [p for p in o.data.polygons if p.area > .01][:400]
            if P: den[o.name] = sum(mathutils.geometry.area_tri(*(uv[l].uv.to_3d() for l in p.loop_indices[:3]))/max(1e-9, mathutils.geometry.area_tri(*(o.matrix_world @ o.data.vertices[o.data.loops[l].vertex_index].co for l in p.loop_indices[:3]))) for p in P)/len(P)
        k0 = math.sqrt(den['static']); print('lm units per metre', k0)
        for o in objs:
            u, v = o.data.attributes.get('lmu'), o.data.attributes.get('lmv')
            if u and v:
                uv = o.data.uv_layers['LM'].data; pts = [(a.value*k0, b.value*k0) for a, b in zip(u.data, v.data)]
                for l, q in zip(uv, pts): l.uv = q
                for n in ('lmu', 'lmv'): o.data.attributes.remove(o.data.attributes[n])
        for o in objs:
            a = o.data.attributes.get('lms')
            if not a: continue
            for p in o.data.polygons:
                k = a.data[p.index].value or 1.
                if k != 1:
                    uv = o.data.uv_layers['LM'].data
                    for li in p.loop_indices: uv[li].uv = uv[li].uv*k
            o.data.attributes.remove(o.data.attributes['lms'])
    lib._density = _density; exec(src, lib.__dict__)
    lib._denoise = oidn
    C = lambda x0, x1, y0, y1: [round(v, 3) for v in (x0, -y1, x1, -y0)]            # Blender footprint -> three.js [minX,minZ,maxX,maxZ]
    tx, ty = TABLE
    meta = {'spawn': {'position': [0, 0, 1.7], 'yaw': 0}, 'bounds': C(-3, 3, -2.5, 2.5), 'eye': 1.6, 'switches': N, 'panel': [PANEL[0], PANEL[1], -2.46],
            'colliders': [C(-3.3, -3, -2.5, 2.5), C(3, 3.3, -2.5, 2.5), C(-3, 3, -2.8, -2.5), C(-3, 3, 2.5, 2.8), C(FX-.98, FX+.98, 1.66, 2.5),
                          C(-1.82, .10, -.90, .08), C(-2.65, -1.55, .8, 1.76), C(tx-.39, tx+.39, ty-.39, ty+.39), C(-3, -2.6, -.78, .68), C(-2.9, -2.1, 1.75, 2.5), C(2.64, 3, .03, 1.21), C(-1.05, -.39, -2.5, -1.93)]}
    size, smp = (1024, 16) if MODE == 'draft' else (2048, int(os.environ.get('SPP', 24)))      # with OpenImageDenoise 24 is as clean as several hundred raw
    lib.finish('living', ['base', 'fire', 'panel'], size, smp, meta)
