"""The kitchen. /opt/bl/bin/python art/kitchen.py [preview [views] [groups]|draft|final|export]
preview writes /tmp/kitchen_<view>[_<groups>].png ; views and groups are comma separated."""
import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lib import *
from lib import _mats
import lib
import random, numpy as np
from mathutils.bvhtree import BVHTree
from PIL import Image, ImageDraw, ImageFont, ImageFilter
TX = HERE + '/textures/kitchen/'; os.makedirs(TX, exist_ok=True)
MODE = sys.argv[1] if len(sys.argv) > 1 else 'preview'
R = random.Random(7); D = math.radians
W, L, H = 2.4, 2.0, 2.6                      # half width, half depth, height
SERIF = '/usr/share/fonts/truetype/liberation/LiberationSerif-%s.ttf'

# ------------------------------------------------------------------ textures
def fbm(w, h, cells, seed, octaves=5):
    rs = np.random.RandomState(seed); out = np.zeros((h, w)); amp = 1.
    for k in range(octaves):
        cx, cy = max(2, cells[0]*2**k), max(2, cells[1]*2**k)
        out += amp*np.asarray(Image.fromarray(rs.rand(cy, cx).astype('f')).resize((w, h), Image.BICUBIC)); amp *= .5
    return (out-out.min())/(out.max()-out.min())

def hexrgb(h): return np.array([int(h[i:i+2], 16) for i in (1, 3, 5)])/255.

def tx_backdrop():
    """Blue hour: gradient sky, four layers of pines fading into mist, snow."""
    w, h = 1536, 768; y = np.linspace(0, 1, h)[:, None]; hor = .64
    stops = [(0, '#1d3264'), (.3, '#3b5c9c'), (.5, '#6c8ac4'), (hor, '#a3b3d8')]
    sky = np.stack([np.interp(y[:, 0], [s[0] for s in stops], [hexrgb(s[1])[c] for s in stops]) for c in range(3)], -1)[:, None].repeat(w, 1)
    x = np.linspace(0, 1, w)[None]; warm = np.exp(-((x-.66)/.16)**2-((y-hor)/.085)**2)[..., None]
    img = sky*(1-.5*warm)+hexrgb('#f0c9ae')*.5*warm
    img = img*(1+.10*(fbm(w, h, (3, 9), 3)[..., None]-.5))
    rs = np.random.RandomState(5)
    # mountain ridge
    ridge = hor-.11-.09*fbm(w, 1, (4, 2), 11)[0]; m = Image.fromarray(((y > ridge[None])*255).astype('uint8')).filter(ImageFilter.GaussianBlur(3))
    a = np.asarray(m)[..., None]/255.*.55; img = img*(1-a)+hexrgb('#7d90b6')*a
    layers = [(hor+.005, .10, 210, '#8697b8', 2.4, .8), (hor+.03, .19, 130, '#62769b', 2.0, .92), (hor+.065, .33, 64, '#3d5074', 1.7, .97), (hor+.12, .60, 15, '#1d2b43', 1.5, 1.)]
    for base, hh, n, col, blur, op in layers:
        im = Image.new('L', (w*2, h*2), 0); d = ImageDraw.Draw(im)
        for k in range(n):
            u = (k+.5)/n; cx = (u+.35/n*math.sin(k*2.4)*3+.018*math.sin(u*23+n))*w*2; th = hh*h*2*rs.uniform(.34, 1.)**.8*(.72+.28*math.sin(u*17+n*.3)); by = (base+rs.uniform(-.006, .01))*h*2; tw = th*rs.uniform(.15, .21)
            if n == 15 and .30 < cx/w/2 < .60: th *= .42; tw *= .5
            t = int(max(9, th/16)); d.rectangle([cx-th*.008-1, by-th*.2, cx+th*.008+1, by+4], fill=255)
            for q in range(t):
                f = q/t; z0 = by-th*(.05+.95*f); bw = tw*(1-f)**.86*rs.uniform(.74, 1.06); drop = th/t*1.7
                pts = [(cx, z0-th/t*1.15)]
                for s in range(1, 6): pts.append((cx+bw*s/5*rs.uniform(.86, 1.), z0+drop*(s/5)**1.4*rs.uniform(.75, 1.05)-(3 if s % 2 else 0)))
                for s in range(5, 0, -1): pts.append((cx-bw*s/5*rs.uniform(.86, 1.), z0+drop*(s/5)**1.4*rs.uniform(.75, 1.05)-(3 if s % 2 else 0)))
                d.polygon(pts, fill=255)
        m = np.asarray(im.resize((w, h), Image.LANCZOS).filter(ImageFilter.GaussianBlur(blur)))[..., None]/255.*op
        mist = np.clip((y-(base-hh*.55))/(hh*.6), 0, 1)[..., None]*(.72 if n > 15 else .5); c = hexrgb(col)*(1-mist)+hexrgb('#93a7d0')*mist
        snowy = np.clip(m-np.roll(m, 3, 0), 0, 1)*(.45 if n < 100 else .15); img = img*(1-m)+c*m; img = img*(1-snowy)+hexrgb('#b4c4e8')*snowy
        drift = base+.012*(fbm(w, 1, (5, 2), n)[0]-.5); sm = np.clip((y-drift[None])*h/3+.5, 0, 1)[..., None]
        depth = np.clip((y-base)/(1-base), 0, 1)[..., None]
        snow = hexrgb('#a3b5dc')*(1-depth*.25)*(1+.07*(fbm(w, h, (4, 14), n+1)[..., None]-.5)); img = img*(1-sm)+snow*sm
    img += np.random.RandomState(1).normal(0, .004, img.shape); Image.fromarray((np.clip(img, 0, 1)*255).astype('uint8')).save(TX+'backdrop.png')

def tx_note():
    n = 512; bg = np.ones((n, n, 3))*hexrgb('#f6d24a'); g = np.linspace(0, 1, n)[:, None, None]; bg *= 1-.10*g*g
    bg *= 1+.03*(fbm(n, n, (6, 6), 2)[..., None]-.5); bg[:78] *= .965
    im = Image.fromarray((np.clip(bg, 0, 1)*255).astype('uint8')).resize((1024, 1024)); d = ImageDraw.Draw(im); rs = np.random.RandomState(4)
    # placeholder handwriting: joined letters from a tiny stroke alphabet, smoothed; the game swaps this texture
    A = {'a': [(.75, .85), (.35, 1), (.08, .5), (.3, .02), (.7, .5), (.78, .9), (.8, .15), (1, .12)], 'd': [(.7, .8), (.35, 1), (.08, .5), (.3, .02), (.7, .5), (.85, 2.1), (.8, .2), (1, .1)], 'e': [(.05, .4), (.6, .62), (.42, 1), (.1, .5), (.4, 0), (1, .25)],
         'h': [(.05, .3), (.45, 2.0), (.2, 1.9), (.12, .0), (.4, .85), (.68, .75), (.72, .1), (1, .12)], 'i': [(.05, .3), (.35, .95), (.3, .2), (.5, .02), (.8, .2)], 'l': [(.0, .3), (.5, 1.9), (.28, 2.1), (.2, .3), (.45, .0), (.8, .2)], 'n': [(.05, .5), (.18, .95), (.18, .02), (.45, .9), (.72, .8), (.75, .1), (1, .12)],
         'o': [(.5, 1), (.1, .7), (.2, .05), (.65, .1), (.75, .8), (.45, .95), (1, .85)], 'r': [(.05, .4), (.2, 1.05), (.5, .85), (.42, .2), (.6, .02), (.9, .2)], 't': [(.05, .3), (.42, 1.7), (.3, .3), (.5, .0), (.85, .2)], 's': [(.05, .2), (.45, 1), (.6, .4), (.25, .0), (.9, .15)], 'N': [(.0, .0), (.2, 1.8), (.7, .1), (.95, 1.9)], 'u': [(.05, .9), (.12, .1), (.5, .1), (.7, .9), (.72, .1), (1, .15)]}
    for r, (line, x) in enumerate((("don't let", 120), ('the lantern', 110), ('go out', 130), ('Nan', 560))):
        base = (330, 505, 680, 880)[r]; sx, sy = 58, 62
        for word in line.replace("go out", "die out").split():
            pts = []; tq = []
            for ch in word:
                if ch == "'": d.line([(x+6, base-118), (x-2, base-92)], fill='#26304f', width=9); continue
                k = sx*(.8 if ch in 'iltr' else 1)*rs.uniform(.92, 1.08); h = rs.uniform(.92, 1.08)
                if ch == 't': tq.append(x)
                if ch == 'i': d.ellipse([x+30, base-104, x+40, base-94], fill='#26304f')
                pts += [(x+u*k+v*15, base-v*sy*h+rs.uniform(-2, 2)-(x-100)*.02) for u, v in A[ch]]; x += k
            P = [pts[0]]+pts+[pts[-1]]; c = []
            for i in range(1, len(P)-2):
                for t in np.linspace(0, 1, 9): c.append(tuple(.5*(2*P[i][j]+(P[i+1][j]-P[i-1][j])*t+(2*P[i-1][j]-5*P[i][j]+4*P[i+1][j]-P[i+2][j])*t*t+(3*P[i][j]-P[i-1][j]-3*P[i+1][j]+P[i+2][j])*t**3) for j in (0, 1)))
            for i, q in enumerate(c): w = 4.2+1.1*math.sin(i*.21); d.ellipse([q[0]-w, q[1]-w, q[0]+w, q[1]+w], fill='#26304f')
            d.line(c, fill='#26304f', width=8)
            for t in tq: d.line([(t+2, base-76), (t+52, base-82)], fill='#26304f', width=8)
            x += 46
    im.filter(ImageFilter.GaussianBlur(.8)).resize((512, 512), Image.LANCZOS).save(TX+'note.png')

def tx_clock():
    n = 1024; im = Image.new('RGB', (n, n), '#f3ead6'); d = ImageDraw.Draw(im); c = n/2; f = ImageFont.truetype(SERIF % 'Regular', 104)
    for k in range(60):
        a = k*math.pi/30; r0 = .455*n if k % 5 else .43*n; r1 = .472*n
        d.line([(c+r0*math.sin(a), c-r0*math.cos(a)), (c+r1*math.sin(a), c-r1*math.cos(a))], fill='#2a2723', width=5 if k % 5 else 12)
    for k in range(1, 13): a = k*math.pi/6; d.text((c+.355*n*math.sin(a), c-.355*n*math.cos(a)), str(k), font=f, fill='#2a2723', anchor='mm')
    d.text((c, c+150), 'ELM & ASH', font=ImageFont.truetype(SERIF % 'Regular', 30), fill='#6b6255', anchor='mm')
    im.resize((512, 512), Image.LANCZOS).save(TX+'clock.png')

def tx_dial():
    w, h = 1024, 256; im = Image.new('RGB', (w, h), '#ffd894'); d = ImageDraw.Draw(im); f = ImageFont.truetype(SERIF % 'Bold', 50); g = ImageFont.truetype(SERIF % 'Italic', 34)
    for r, (lab, vals) in enumerate((('FM', (88, 92, 96, 100, 104, 108)), ('AM', (54, 70, 90, 110, 140, 160)))):
        yb = 74+r*112; d.text((52, yb), lab, font=g, fill='#7a3d16', anchor='mm')
        for k, v in enumerate(vals): d.text((165+k*155, yb), str(v), font=f, fill='#3a2110', anchor='mm')
    for k in range(66): d.line([(130+k*13, 118), (130+k*13, 146 if k % 6 == 0 else 134)], fill='#3a2110', width=3)
    d.rectangle([596, 10, 603, h-10], fill='#b3331b'); a = np.asarray(im).astype('f'); x = np.linspace(-1, 1, w)[None, :, None]; y = np.linspace(-1, 1, h)[:, None, None]
    Image.fromarray((a*(1-.35*x**2)*(1-.18*y**2)).astype('uint8')).save(TX+'dial.png')

def tx_glow():
    """Oven window seen from outside (warm, brighter low, rack bars) with a solid strip at the left for the hob coils."""
    w, h = 512, 256; x = np.linspace(-1, 1, w)[None]; y = np.linspace(0, 1, h)[:, None]
    g = (.18+.95*np.exp(-((y-1.0)/.42)**2)+.35*np.exp(-((y+.05)/.16)**2))*(1-.5*np.abs(x)**2.4)
    for ry in (.42, .70):
        for k in range(26): g = np.where((np.abs(y-ry) < .012), g*.86, g)
    a = np.stack([g, g*.42, g*.11], -1); a[:, :24] = (1, .24, .035); Image.fromarray((np.clip(a, 0, 1)*255).astype('uint8')).save(TX+'glow.png')

def tx_art():
    """Framed print on the south wall: ink pines in fog."""
    w, h = 768, 560; y = np.linspace(0, 1, h)[:, None]; img = np.ones((h, w, 3))*hexrgb('#ebe2cd'); rs = np.random.RandomState(12)
    for n, base, hh, col in ((22, .66, .34, '#c3c4b2'), (13, .78, .50, '#8b9886'), (6, .92, .78, '#3b4f43')):
        im = Image.new('L', (w*2, h*2)); d = ImageDraw.Draw(im)
        for k in range(n):
            cx = (k+.5+rs.uniform(-.4, .4))/n*w*2; th = hh*h*2*rs.uniform(.6, 1.05); by = base*h*2
            for q in range(12):
                f = q/12; bw = th*.17*(1-f)**.9; z = by-th*f; d.polygon([(cx, z-th/9), (cx+bw, z+th/18), (cx-bw, z+th/18)], fill=255)
        m = np.asarray(im.resize((w, h)).filter(ImageFilter.GaussianBlur(1.3)))[..., None]/255.*np.clip((base+.02-y)/(hh*.7), 0, 1)[..., None]; img = img*(1-m)+hexrgb(col)*m
    Image.fromarray((img*255).astype('uint8')).save(TX+'art.png')

def tx_badge():
    im = Image.new('RGB', (512, 96), '#b08d57'); ImageDraw.Draw(im).text((256, 46), 'ELM & ASH', font=ImageFont.truetype(SERIF % 'Bold', 62), fill='#2a241a', anchor='mm'); im.save(TX+'badge.png')

def recolor(asset, tile, color, contrast=1., rough=None, blur=0, key=''):
    """CC0 tile with its normal map kept and its colour rebuilt around `color` (multiplying cannot brighten)."""
    name = f'{asset}>{color}{key}'
    if name in _mats: return _mats[name]
    m = tex(asset, tile, None, rough, name); b = next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED'); l = b.inputs['Base Color'].links[0]; n = l.from_node
    while n.type != 'TEX_IMAGE': n = next(k.from_node for s in n.inputs for k in s.links)
    im = n.image; a = np.array(im.pixels[:]).reshape(im.size[1], im.size[0], -1)[::-1, :, :3]; lum = a.mean(-1)
    if blur: lum = np.asarray(Image.fromarray((np.tile(lum, (3, 3))*255).astype('uint8')).filter(ImageFilter.GaussianBlur(blur)))[im.size[1]:2*im.size[1], im.size[0]:2*im.size[0]]/255.
    f = 1+contrast*(lum/lum.mean()-1); out = np.clip(hexrgb(color)[None, None]*f[..., None]**np.array([.9, 1., 1.12]), 0, 1)
    p = f'{TX}{asset}{color[1:]}{key}.png'; Image.fromarray((out*255).astype('uint8')).save(p)
    t = m.node_tree.nodes.new('ShaderNodeTexImage'); t.image = bpy.data.images.load(p); m.node_tree.links.new(t.outputs['Color'], b.inputs['Base Color']); return m

# ------------------------------------------------------------------ geometry helpers
def place(objs, name, loc=(0, 0, 0), rotz=0.):
    """Join parts built in a local frame (back on y=0, facing -Y) and move them into the room."""
    o = join(objs, name); o.data.transform(Matrix.Translation(loc) @ Matrix.Rotation(rotz, 4, 'Z') @ o.matrix_world); o.matrix_world = Matrix(); bpy.context.view_layer.update(); return o

def move(o, loc=(0, 0, 0), rotz=0.): return place([o], o.name, loc, rotz)

def mesh(name, verts, faces, m, smooth=30):
    me = bpy.data.meshes.new(name); me.from_pydata(verts, [], faces); bm = bmesh.new(); bm.from_mesh(me); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(me); bm.free()
    me.shade_smooth(); me.set_sharp_from_angle(angle=D(smooth)); o = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(o); me.materials.append(m); bpy.context.view_layer.update(); boxuv(o); return o

def rprism(name, w, h, depth, m, loc, r=(.02,)*4, edge=.01, n=6, seg=3):
    """Rounded slab in the XZ plane, front face toward -Y with softened front and back rims. r = corner radii TL TR BR BL. loc = centre."""
    pts = []
    for (sx, sz, a0), rr in zip(((-1, 1, 180), (1, 1, 90), (1, -1, 0), (-1, -1, -90)), r):
        cx, cz = sx*(w/2-rr), sz*(h/2-rr)
        for k in range(n+1): a = D(a0-90*k/n); pts.append((cx+rr*math.cos(a), cz+rr*math.sin(a)))
    out = []
    for p in pts:
        if not out or math.dist(p, out[-1]) > 1e-5: out.append(p)
    pts = out; N = len(pts); bm = bmesh.new(); f = [bm.verts.new((x, -depth/2, z)) for x, z in pts]; b = [bm.verts.new((x, depth/2, z)) for x, z in pts]
    ff = bm.faces.new(f); fb = bm.faces.new(b[::-1])
    for i in range(N): bm.faces.new((f[i], f[(i+1) % N], b[(i+1) % N], b[i]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    if edge: bmesh.ops.bevel(bm, geom=list({e for q in (ff, fb) for e in q.edges}), offset=edge, segments=seg, profile=.5, affect='EDGES', clamp_overlap=True)
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free(); o = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(o); me.materials.append(m); o.location = loc
    bpy.context.view_layer.update(); boxuv(o); me.shade_smooth(); w_ = o.modifiers.new('wn', 'WEIGHTED_NORMAL'); w_.weight = 100; return o

def loft(name, secs, m, r=.03, n=5, smooth=28):
    """Hood shell: rounded rectangles with a flat back on y=0. secs = [(width, depth, z[, r])]."""
    v, f = [], []
    for s in secs:
        w, d, z = s[:3]; rr = s[3] if len(s) > 3 else r; ring = [(w/2, 0)]
        ring += [(w/2-rr+rr*math.cos(D(-90*k/n)), -d+rr+rr*math.sin(D(-90*k/n))) for k in range(n+1)]
        ring += [(-w/2+rr+rr*math.cos(D(-90-90*k/n)), -d+rr+rr*math.sin(D(-90-90*k/n))) for k in range(n+1)]+[(-w/2, 0)]
        v += [(x, y, z) for x, y in ring]; N = len(ring)
    for i in range(len(secs)-1): f += [(i*N+k, i*N+k+1, (i+1)*N+k+1, (i+1)*N+k) for k in range(N-1)]
    return mesh(name, v, f, m, smooth)

def cup(x, z, y, m, a=.045, b=.024, c=.030):
    """Bin pull: quarter ellipsoid open underneath, on a thin back plate."""
    U, V = 12, 5; v = [(x+a*math.cos(math.pi*i/U), y-b*math.sin(math.pi*i/U)*math.cos(math.pi/2*j/V)-.002, z+c*math.sin(math.pi*i/U)*math.sin(math.pi/2*j/V)) for j in range(V+1) for i in range(U+1)]
    f = [(j*(U+1)+i, j*(U+1)+i+1, (j+1)*(U+1)+i+1, (j+1)*(U+1)+i) for j in range(V) for i in range(U)]
    return [mesh('cup', v, f, m, 80), box('cupplate', (a*2.3, .003, c*1.25), (x, y-.0015, z+c*.5), m, .001, seg=1)]

def knob(x, z, y, m, s=1.):
    return lathe('knob', [(0, 0), (.011*s, 0), (.011*s, .002), (.005*s, .005), (.0048*s, .014*s), (.012*s, .018*s), (.0155*s, .023*s), (.0145*s, .028*s), (.008*s, .031*s), (0, .032*s)], (x, y, z), m, 20, (D(90), 0, 0))

def bar(x0, x1, z, y, m, r=.007, out=.045, ends=True):
    """Round bar handle parallel to X, standing off the face at y."""
    o = [cyl('bar', r, x1-x0, ((x0+x1)/2, y-out, z), m, 16, (0, D(90), 0))]
    for x in (x0+.03, x1-.03): o += [cyl('post', r*.8, out, (x, y-out/2, z), m, 12, (D(90), 0, 0)), cyl('rose', r*1.9, .004, (x, y-.002, z), m, 16, (D(90), 0, 0))]
    if ends: o += [lathe('fin', [(0, -.007), (r*1.25, -.004), (r*1.35, 0), (r*1.25, .004), (0, .007)], (x, y-out, z), m, 14, (0, D(90), 0)) for x in (x0, x1)]
    return o

def shaker(x0, x1, z0, z1, y, m, rail=.055, pull=None, brass=None, side=1, g=.0015):
    """Frame-and-panel front, back on plane y, 20 mm proud. side: which edge the knob sits at."""
    x0 += g; x1 -= g; z0 += g; z1 -= g; t = .02; yc = y-t/2; w = x1-x0; h = z1-z0; o = []
    for x in (x0+rail/2, x1-rail/2): o.append(box('stile', (rail, t, h), (x, yc, (z0+z1)/2), m, .0018, seg=1))
    for z in (z0+rail/2, z1-rail/2): o.append(box('rail', (w-2*rail, t, rail), ((x0+x1)/2, yc, z), m, .0018, seg=1))
    o.append(box('panel', (w-2*rail+.004, .008, h-2*rail+.004), ((x0+x1)/2, y-.007, (z0+z1)/2), m, 0))
    if pull == 'knob': o.append(knob(x1-rail/2 if side > 0 else x0+rail/2, z1-.085, y-t, brass))
    if pull == 'cup': o += cup((x0+x1)/2, (z0+z1)/2-.012, y-(.011 if h > 2*rail+.05 else t), brass)
    return o

def base_run(units, m, M, d=.58):
    """Base cabinets: units = [(x0, x1, kind)] with kind door-l | door-r | doors | drawers | filler | sink. Local frame, back on y=0."""
    x0, x1 = units[0][0], units[-1][1]; o = [box('carcass', (b-a, d, .77 if k != 'sink' else .54), ((a+b)/2, -d/2, .485 if k != 'sink' else .37), m, .002, seg=1) for a, b, k in units]+[box('toe', (x1-x0, .02, .1), ((x0+x1)/2, -d+.05, .05), M.toe, 0)]; y = -d
    for a, b, k in units:
        if k == 'drawers':
            for z0, z1 in ((.725, .867), (.43, .722), (.105, .427)): o += shaker(a, b, z0, z1, y, m, .036, 'cup', M.brass)
        elif k == 'filler': o.append(box('fil', (b-a-.003, .018, .762), ((a+b)/2, y-.009, .486), m, .0015, seg=1))
        elif k in ('doors', 'sink'):
            top = .867 if k == 'doors' else .645; c = (a+b)/2
            o += shaker(a, c, .105, top, y, m, pull='knob', brass=M.brass, side=1)+shaker(c, b, .105, top, y, m, pull='knob', brass=M.brass, side=-1)
        else: o += shaker(a, b, .105, .867, y, m, pull='knob', brass=M.brass, side=1 if k == 'door-r' else -1)
    return o

def tiles(x0, x1, z0, rows, m, p=.0967, y=0., skip=None):
    """Hand-made glazed tiles: each one its own bevelled chip with a slight tilt, so highlights break up."""
    v, f = [], []; n = round((x1-x0)/p); px = (x1-x0)/n; g = .0014; t = .007; b = .003
    for r in range(rows):
        for c in range(n):
            cx, cz = x0+(c+.5)*px, z0+(r+.5)*p
            if skip and skip(cx, cz): continue
            a, q = px/2-g, p/2-g; tx, tz, j = R.gauss(0, .010), R.gauss(0, .010), R.uniform(-.0006, .0006); i = len(v)
            v += [(cx+sx*a, y, cz+sz*q) for sx, sz in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
            v += [(cx+sx*a, y-t+b, cz+sz*q) for sx, sz in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
            v += [(cx+sx*(a-b), y-t+j+sx*a*tx+sz*q*tz, cz+sz*(q-b)) for sx, sz in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
            for k in range(4): k2 = (k+1) % 4; f += [(i+k, i+k2, i+4+k2, i+4+k), (i+4+k, i+4+k2, i+8+k2, i+8+k)]
            f.append((i+8, i+9, i+10, i+11))
    return mesh('tiles', v, f, m, 12)

def flip(o): o.data.flip_normals(); return o

def drop_faces(me, bad):
    """Delete faces by index without disturbing the weighted normals of the ones that stay."""
    bad = set(bad); nr = [tuple(me.corner_normals[l].vector) for p in me.polygons if p.index not in bad for l in p.loop_indices]
    bm = bmesh.new(); bm.from_mesh(me); bm.faces.ensure_lookup_table(); bmesh.ops.delete(bm, geom=[bm.faces[i] for i in bad], context='FACES'); bm.to_mesh(me); bm.free()
    if nr: me.normals_split_custom_set(nr)

def cull_hidden():
    """Drop static faces nobody can ever see (pressed against or buried in other solids): saves triangles and lightmap."""
    st = [o for o in bpy.context.scene.objects if o.type == 'MESH' and not o.get('dyn') and not o.get('nolm')]; apply(st); V, F = [], []
    for o in st:
        n = len(V); mw = o.matrix_world; V += [mw @ v.co for v in o.data.vertices]; F += [[n+i for i in p.vertices] for p in o.data.polygons]
    bvh = BVHTree.FromPolygons(V, F); gone = 0; tot = 0; area = [0, 0]
    eyes = [Vector(e) for x in (-1.6, -.5, .5, 1.5) for y in (-1.7, -.9, 0, .7, 1.25) for z in (.7, 1.25, 1.75) for e in [(x, y, z)]]
    def seen(o, p, n, c):       # is a sizeable face visible from anywhere a player can stand?
        vs = [o.matrix_world @ o.data.vertices[i].co for i in p.vertices]; q = [c]+[c.lerp(v, k) for v in vs for k in (.55, .95)]+[c.lerp((a+b)/2, .9) for a, b in zip(vs, vs[1:]+vs[:1])]
        for w in q:
            w = w+n*4e-4
            for e in eyes:
                d = e-w; l = d.length
                if d.dot(n) > 0 and bvh.ray_cast(w, d/l, l)[0] is None: return True
        return False
    for o in st:
        mw = o.matrix_world; n3 = mw.to_3x3(); bad = []
        for p in o.data.polygons:
            n = (n3 @ p.normal).normalized(); c = mw @ p.center; ok = False
            for q in [c]+[c.lerp(mw @ o.data.vertices[i].co, .92) for i in p.vertices]:
                h = bvh.ray_cast(q+n*2e-4, n, 6.)
                if h[0] is None or not (h[3] < .004 or (h[1].dot(n) > .05 and h[3] < 1.)): ok = True; break
            if ok and p.area > 6e-4: ok = seen(o, p, n, c)
            area[ok] += p.area
            if not ok: bad.append(p.index)
        tot += len(o.data.polygons); gone += len(bad)
        if bad:
            drop_faces(o.data, bad)
    print('culled', gone, 'of', tot, 'faces; m2 dropped/kept', [round(a, 1) for a in area])

def keep(o, fn):
    """Keep only faces whose world centre and normal satisfy fn(c, n)."""
    apply([o]); mw = o.matrix_world; n3 = mw.to_3x3(); drop_faces(o.data, [p.index for p in o.data.polygons if not fn(mw @ p.center, n3 @ p.normal)]); return o

# ------------------------------------------------------------------ materials
class Mats: pass
def materials():
    M = Mats(); M.plaster = recolor('wall.plaster-white', 1.7, '#e8dcc6', .35, .9, 2); M.ceil = recolor('wall.plaster-white', 1.7, '#ece4d4', .22, .95, 3, 'c')
    M.paint = mat('paint cream', '#e2d6bf', .55); M.green = mat('forest green', '#3a5145', .45); M.toe = mat('toe kick', '#17201b', .7)
    M.oak = recolor('timber.grey-oak', .9, '#b48b5c', 2.8, .55); M.oakd = recolor('timber.grey-oak', .9, '#8f6843', 2.8, .6); M.floor = recolor('floor.oak', 1.25, '#a67d56', 1.3, .42)
    M.stone = recolor('wall.plaster-white', .9, '#3d413f', .45, .38, 0, 's'); M.cream = mat('enamel cream', '#efe6d3', .25, coat=.5); M.genam = mat('enamel green', '#31493d', .22, coat=.5)
    M.brass = mat('aged brass', '#b08d57', .32, 1.); M.iron = mat('blackened iron', '#1d1c1a', .55, 1.); M.black = mat('black enamel', '#141413', .28); M.dark = mat('shadow gap', '#0c0c0b', .8)
    M.tile = mat('zellige cream', '#e9dfca', .16); M.grout = mat('grout', '#c9bda6', .9); M.white = mat('stoneware', '#ece6da', .3); M.stonew = mat('stoneware dark', '#59625a', .5)
    M.rust = recolor('fabric.linen', .35, '#a4502f', 1.2, .95); M.linen = recolor('fabric.linen', .35, '#d9ccb2', 1., .95); M.wool = recolor('floor.carpet-wool', .6, '#cbbd9f', 1., .98); M.woolg = recolor('floor.carpet-wool', .6, '#46584a', 1., .98, 0, 'g')
    M.cork = mat('cork', '#b98f62', .9); M.steel = mat('steel', '#a9a7a2', .3, 1.); M.ovenglass = mat('oven glass', '#0b0b0c', .08, coat=.6); return M

def emissive(name, path, strength, base='#0a0908', rough=.4):
    m = mat(name, base, rough); nt = m.node_tree; t = nt.nodes.new('ShaderNodeTexImage'); t.image = bpy.data.images.load(path); b = nt.nodes['Principled BSDF']
    nt.links.new(t.outputs['Color'], b.inputs['Emission Color']); b.inputs['Emission Strength'].default_value = strength; m['keepuv'] = 1; return m

# ------------------------------------------------------------------ room
WY0, WY1, WZ0, WZ1 = .25, 1.55, 1.0934, 2.12       # window opening in the west wall
DY, DW, DH = .30, .85, 2.05                        # door centre y, leaf
def shell(M):
    P = M.plaster; t = .25
    # plank floor: individual boards running toward the range
    x = -W; k = 0
    while x < W-.01:
        w = min(R.choice((.145, .165, .19)), W-x); w = W-x if W-x-w < .08 else w; y = -L-R.uniform(0, 1.6)
        while y < L:
            l = R.uniform(1.5, 2.4); a, b = max(y, -L), min(y+l, L); y += l
            if b-a < .02: continue
            o = box('board', (w-.0012, b-a-.0012, .02), (x+w/2, (a+b)/2, -.01+R.uniform(-.0004, .0004)), M.floor, .0016, seg=1, grain='y')
            du, dv = R.random(), R.random()
            for q in o.data.uv_layers['UVMap'].data: q.uv = (q.uv[0]+du, q.uv[1]+dv)
            keep(o, lambda c, n: n.z > .1)
        x += w
    box('subfloor', (2*W, 2*L, .01), (0, 0, -.03), M.dark, 0)
    keep(box('ceiling', (2*W, 2*L, .1), (0, 0, H+.05), M.ceil, 0), lambda c, n: n.z < -.5)
    keep(box('wall n', (2*W, .1, H), (0, L+.05, H/2), P, 0), lambda c, n: n.y < -.5)
    keep(box('wall s', (2*W, .1, H), (0, -L-.05, H/2), P, 0), lambda c, n: n.y > .5)
    keep(box('wall e', (.1, 2*L, H), (W+.05, 0, H/2), P, 0), lambda c, n: n.x < -.5)
    ins = lambda c, n: c.x > -W-t+.01 and abs(c.y) < L-.001 and .001 < c.z < H-.001 and (n.x > .5 or (WY0-.01 < c.y < WY1+.01 and WZ0-.01 < c.z < WZ1+.01))
    for y0, y1, z0, z1 in ((-L, WY0, 0, H), (WY1, L, 0, H), (WY0, WY1, 0, WZ0), (WY0, WY1, WZ1, H)): keep(box('wall w', (t, y1-y0, z1-z0), (-W-t/2, (y0+y1)/2, (z0+z1)/2), P, 0), ins)
    # beams carry the ceiling; a small cornice closes the edge
    for y in (-1.25, -.2, .85): box('beam', (2*W, .13, .12), (0, y, H-.06), M.oakd, .008, grain='x')
    c = .045
    box('cor', (2*W, c, c), (0, L-c/2, H-c/2), M.paint, .012); box('cor', (2*W, c, c), (0, -L+c/2, H-c/2), M.paint, .012)
    box('cor', (c, 2*L, c), (W-c/2, 0, H-c/2), M.paint, .012); box('cor', (c, 2*L, c), (-W+c/2, 0, H-c/2), M.paint, .012)
    # tongue and groove wainscot with cap rail and skirting
    def panel(length, loc, rot):
        n = round(length/.105); p = length/n; o = [box('tg', (p-.0005, .012, .93), (-length/2+(i+.5)*p, -.006, .465), M.paint, .0035, seg=1) for i in range(n)]
        o += [box('cap', (length, .028, .022), (0, -.014, .941), M.paint, .005), box('capm', (length, .018, .03), (0, -.009, .915), M.paint, .004), box('skirt', (length, .024, .13), (0, -.012, .065), M.paint, .006)]; return place(o, 'wainscot', loc, rot)
    panel(2*W, (0, -L, 0), D(180)); a = DW/2+.085
    s0, s1 = DY+a, 1.30; panel(s1-s0, (W, (s0+s1)/2, 0), D(-90)); s0, s1 = -L, DY-a; panel(s1-s0, (W, (s0+s1)/2, 0), D(-90)); s0, s1 = -L, .19; panel(s1-s0, (-W, (s0+s1)/2, 0), D(90))

def window(M):
    y0, y1, z0, z1 = WY0, WY1, WZ0, WZ1; c = (y0+y1)/2; x = -W-.15; o = []; f = .055; d = .06; P = M.paint
    for y in (y0+f/2, y1-f/2): o.append(box('jamb', (d, f, z1-z0), (x, y, (z0+z1)/2), P, .005))
    for z in (z0+f/2, z1-f/2): o.append(box('head', (d, y1-y0-2*f, f), (x, c, z), P, .005))
    o.append(box('meeting', (d*.9, .05, z1-z0-2*f), (x, c, (z0+z1)/2), P, .005))
    for s in (-1, 1):
        a, b = sorted((c+s*.025, c+s*((y1-y0)/2-f))); sw = .032; m = (a+b)/2
        for y in (a+sw/2, b-sw/2): o.append(box('sash', (.04, sw, z1-z0-2*f), (x+.012, y, (z0+z1)/2), P, .005))
        for z in (z0+f+sw/2, z1-f-sw/2): o.append(box('sash', (.04, b-a-2*sw, sw), (x+.012, m, z), P, .005))
        ih = z1-z0-2*f-2*sw; o.append(box('munt', (.026, .018, ih), (x+.01, m, (z0+z1)/2), P, .005))
        for k in (1, 2): o.append(box('munt', (.026, b-a-2*sw, .018), (x+.011, m, z0+f+sw+ih*k/3), P, .005))
        o += [cyl('hinge', .006, .06, (x+.036, b-.002 if s > 0 else a+.002, z), M.brass, 12) for z in (z0+.2, z1-.2)]
    # brass espagnolette
    o += [box('esp', (.006, .026, .11), (x+.035, c, z0+.42), M.brass, .002), tube('lever', [(x+.04, c, z0+.44), (x+.062, c, z0+.44), (x+.066, c-.015, z0+.438), (x+.066, c-.09, z0+.425)], .006, M.brass)]
    box('sill', (.31, y1-y0+.12, .03), (-W-.105, c, z0-.001), M.oak, .008, grain='y')
    nolm(plane('window.glass', y1-y0-.08, z1-z0-.08, (x-.004, c, (z0+z1)/2), mat('window glass', '#8fa6d8', .06, alpha=.07), (D(90), 0, D(90))))
    # painted dusk on an arc round the window, so it never looks stretched from the side of the room
    rad, h0, hh, n = 2.35, .12, 3.4, 40; v, uv, fc = [], [], []; rows = ((-1.4, .004), (h0, .004), (h0+hh, .996), (h0+hh+1.2, .996))
    for i in range(n+1):
        t = i/n; a = D(180-88+176*t)
        for z, q in rows: v.append((-W+rad*math.cos(a), c+rad*math.sin(a), z)); uv.append((1-t, q))
    for i in range(n): fc += [(i*4+j, i*4+j+1, i*4+j+5, i*4+j+4) for j in range(3)]
    me = bpy.data.meshes.new('window.backdrop'); me.from_pydata(v, [], fc); ul = me.uv_layers.new(name='UVMap')
    for l in me.loops: ul.data[l.index].uv = uv[l.vertex_index]
    me.shade_smooth(); b = bpy.data.objects.new('window.backdrop', me); bpy.context.scene.collection.objects.link(b); me.materials.append(emissive('backdrop', TX+'backdrop.png', .8, '#000000', 1.)); nolm(b); b.visible_shadow = False
    snow = mat('snow', '#c4d0ea', .95, emit='#8ea4d4', strength=.42); v = []; n = 24          # snow settled against the panes
    for i in range(n+1):
        y = y0-.05+(y1-y0+.1)*i/n; h = .030+.022*math.sin(i*.7)*math.sin(i*.23+1)+.02*abs(i/n-.5)*2; v += [(x-.02, y, z0+f*.55+h), (x-.10, y, z0+f*.5+h*.9), (x-.17, y, z0-.03)]
    s = mesh('snow', v, [(i*3+k, i*3+k+3, i*3+k+4, i*3+k+1) for i in range(n) for k in (0, 1)], snow, 80); nolm(s)
    # linen blind, drawn up
    o = []; bz = z1-.02
    for k in range(4): o.append(box('fold', (.018+.007*k, y1-y0-.03, .055), (-W-.035, c, bz-.035-.026*k), M.linen, .008))
    place(o, 'blind'); return

def tap(M):
    """Brass bridge tap, local frame of the sink run."""
    b = M.brass; o = []; z = .90; y = -.075
    for x in (-.09, .09):
        o += [lathe('p', [(0, 0), (.024, 0), (.024, .006), (.013, .014), (.011, .06), (.016, .066), (.016, .09), (.010, .096), (.010, .11), (.013, .114), (.009, .124), (0, .125)], (x, y, z), b, 20)]
        o += [tube('h', [(x-.030, y, z+.112), (x+.030, y, z+.112)], .0045, b)]+[lathe('e', [(0, -.007), (.007, 0), (0, .007)], (x+s*.032, y, z+.112), M.white, 12) for s in (-1, 1)]
    o += [tube('br', [(-.09, y, z+.078), (0, y, z+.078), (.09, y, z+.078)], .009, b), lathe('c', [(0, .06), (.016, .062), (.017, .095), (.012, .102), (0, .102)], (0, y, z), b, 20)]
    o += [tube('neck', [(0, y, z+.09), (0, y, z+.25), (0, y-.05, z+.325), (0, y-.13, z+.325), (0, y-.175, z+.27), (0, y-.18, z+.225)], .0095, b, 12), cyl('n', .0125, .02, (0, y-.18, z+.228), b, 18)]; return o

def joinery(M):
    G = M.green; o = base_run([(-W, -1.79, 'filler'), (-1.79, -1.745, 'filler'), (-1.745, -.925, 'doors'), (-.925, -.458, 'drawers')], G, M)
    o += base_run([(.458, .925, 'drawers'), (.925, 1.655, 'doors')], G, M)+[box('endp', (.018, .60, .77), (1.664, -.30, .485), G, .002, seg=1)]
    place(o, 'base n', (0, L, 0)); d = .61; S = M.stone
    box('top nl', (1.942, d+.012, .032), (-W+.971, L-(d+.012)/2, .885), S, .005); box('top nr', (1.217, d+.012, .032), (.458+.6085, L-(d+.012)/2, .885), S, .005)
    box('corner post', (.05, .05, .77), (-1.815, 1.435, .485), G, 0)
    # west run, sink under the window (local x = world y)
    c = .90; sw = .72; a, b = c-sw/2, c+sw/2; o = base_run([(.20, a, 'door-l'), (a, b, 'sink'), (b, 1.42, 'filler')], G, M)
    e = place(shaker(0, .58, .105, .867, 0, G), 'end', (.20, 0, 0), D(-90)); o.append(e)
    for x0, x1 in ((.178, a+.02), (b-.02, 1.40)): o.append(box('topw', (x1-x0, d, .032), ((x0+x1)/2, -d/2, .885), S, .005))
    o.append(box('topb', (sw, .10, .032), (c, -.05, .885), S, .003))
    # fireclay apron sink
    sm = M.white; f = .655; bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1); bmesh.ops.scale(bm, vec=(sw-.004, f-.09, .235), verts=bm.verts); bmesh.ops.translate(bm, vec=(c, -(f+.09)/2, .885-.1175), verts=bm.verts)
    bmesh.ops.bevel(bm, geom=[e for e in bm.edges if abs(e.verts[0].co.z-e.verts[1].co.z) > .1], offset=.018, segments=3, affect='EDGES', profile=.5)
    top = max(bm.faces, key=lambda q: q.calc_center_median().z*10+q.calc_area()); r = bmesh.ops.inset_region(bm, faces=[top], thickness=.026, depth=0)
    e = bmesh.ops.extrude_face_region(bm, geom=[top]); vs = [v for v in e['geom'] if isinstance(v, bmesh.types.BMVert)]; bmesh.ops.translate(bm, vec=(0, 0, -.19), verts=vs)
    cc = Vector((c, -(f+.09)/2, 0)); [setattr(v, 'co', Vector((cc.x+(v.co.x-cc.x)*.95, cc.y+(v.co.y-cc.y)*.94, v.co.z))) for v in vs]
    if top.is_valid: bmesh.ops.delete(bm, geom=[top], context='FACES_ONLY')
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces); me = bpy.data.meshes.new('sink'); bm.to_mesh(me); bm.free(); s = bpy.data.objects.new('sink', me); bpy.context.scene.collection.objects.link(s); me.materials.append(sm)
    q = s.modifiers.new('b', 'BEVEL'); q.width = .006; q.segments = 3; q.limit_method = 'ANGLE'; q.angle_limit = D(35); me.shade_smooth(); q = s.modifiers.new('w', 'WEIGHTED_NORMAL'); q.weight = 100; bpy.context.view_layer.update(); apply([s]); boxuv(s); o.append(s)
    o.append(lathe('drain', [(.0, .001), (.022, .001), (.03, .004), (.034, .001)], (c, -.37, .695), M.brass, 20)); T = tap(M); t = join(T, 'tap'); t.data.transform(Matrix.Translation((c, 0, 0))@t.matrix_world); t.matrix_world = Matrix(); o.append(t)
    place(o, 'base w', (-W, 0, 0), D(90))
    # splashback
    p = .0967; T = tiles(-W, 1.655, .901, 9, M.tile, p, -.002, lambda x, z: z > .901+6*p and abs(x) > (.50 if z < .901+8*p else .44)); move(T, (0, L, 0)); box('grout', (4.055, .002, 6*p), (-.3725, L-.001, .901+3*p), M.grout, 0); box('grout2', (1.0, .002, 2*p), (0, L-.001, .901+7*p), M.grout, 0)
    for x0, x1 in ((-W, -.505), (.505, 1.655)): box('trim', (x1-x0, .012, .012), ((x0+x1)/2, L-.006, .901+6*p+.006), M.tile, .004)
    T = tiles(.178, L, .901, 2, M.tile, p, -.002); move(T, (-W, 0, 0), D(90)); box('grout3', (.002, 1.82, 2*p-.02), (-W+.001, 1.09, .901+p-.01), M.grout, 0)

# ------------------------------------------------------------------ appliances
COILS = ((-.285, -.165, .085), (-.285, -.43, .072), (0, -.30, .10), (.285, -.165, .072), (.285, -.43, .085))
def cooker(M):
    C = M.cream; B = M.brass; o = []; y = -.60; w = .908
    o += [box('body', (w, .60, .78), (0, -.30, .49), C, .006), box('plinth', (w-.05, .5, .1), (0, -.27, .05), M.dark, .002)]
    for x in (-.41, .41): o.append(lathe('foot', [(0, 0), (.024, 0), (.026, .01), (.017, .03), (.015, .07), (.024, .085), (.024, .1)], (x, -.56, 0), B, 20))
    # hob: black enamel deck with rolled brass edge, back upstand
    o += [box('deck', (w+.004, .635, .022), (0, -.3175, .891), M.black, .006), tube('edge', [(-w/2+.012, -.636, .889), (0, -.636, .889), (w/2-.012, -.636, .889)], .0065, B), box('upstand', (w, .022, .065), (0, -.013, .932), C, .006)]
    for cx, cy, r in COILS: o.append(lathe('bowl', [(r*.25, .0015), (r+.004, .0015), (r+.010, .007), (r+.016, .007), (r+.020, .001)], (cx, cy, .902), M.steel, 40))
    # control panel
    o += [box('fascia', (w+.002, .032, .098), (0, y-.010, .824), C, .008, seg=3), box('trimb', (w, .008, .005), (0, y-.024, .7715), B, .001, seg=1)]
    for i, x in enumerate((-.375, -.275, -.175, .175, .275, .375)):
        o.append(lathe('kn', [(0, 0), (.026, 0), (.027, .003), (.024, .005), (.018, .006), (.0195, .010), (.0185, .028), (.016, .032), (0, .033)], (x, y-.026, .826), B, 28, (D(90), 0, 0)))
        a = (0, 0, 25, 0, -15, 0)[i]; o.append(box('mark', (.0032, .003, .015), (x+.008*math.sin(D(a)), y-.0595, .826+.008*math.cos(D(a))), M.black, .0008, (0, D(a), 0), 1))
        o += [cyl('tick', .0016, .002, (x+.034*math.sin(q), y-.0265, .826+.034*math.cos(q)), M.black, 6, (D(90), 0, 0), 0) for q in [D(-120+40*k) for k in range(7)]]
    bz = image_mat('badge', TX+'badge.png', .35); bz.node_tree.nodes['Principled BSDF'].inputs['Metallic'].default_value = .9
    o += [rprism('badgeback', .15, .034, .004, B, (0, y-.0275, .836), (.017,)*4, .0012, 6, 1), plane('badge', .112, .021, (0, y-.0300, .836), bz, (D(90), 0, 0))]
    o.append(lathe('pil', [(.0085, 0), (.0085, .004), (.0055, .005)], (0, y-.026, .800), B, 20, (D(90), 0, 0)))
    # doors
    def door(x0, x1, z0, z1, win=False, hinge=1):
        w_, h = x1-x0, z1-z0; cx, cz = (x0+x1)/2, (z0+z1)/2; q = [box('gap', (w_+.004, .004, h+.004), (cx, y-.001, cz), M.dark, 0), rprism('door', w_, h, .034, C, (cx, y-.019, cz), (.016,)*4, .007, 5, 3)]
        if win:
            ww, wh = w_-.13, h-.19; wz = cz-.022
            q += [rprism('winframe', ww+.028, wh+.028, .006, B, (cx, y-.0375, wz), (.024,)*4, .002, 6, 2), rprism('winglass', ww, wh, .004, M.ovenglass, (cx, y-.0398, wz), (.014,)*4, .0008, 5, 1)]; q.append((ww, wh, cx, wz))
        else: q.append(rprism('inset', w_-.09, h-.16, .004, C, (cx, y-.0372, cz-.022), (.012,)*4, .0018, 5, 2))
        q += [cyl('hng', .0065, .045, (x1+.0035 if hinge > 0 else x0-.0035, y-.030, z), B, 12) for z in (z0+.06, z1-.06)]; return q
    A = door(-.440, .085, .292, .762, True, -1); ww, wh, gx, gz = [k for k in A if isinstance(k, tuple)][0]; o += [k for k in A if not isinstance(k, tuple)]+door(.099, .440, .292, .762, False, 1)
    o += bar(-.405, .05, .722, y-.036, B, .0085, .05)+bar(.134, .405, .722, y-.036, B, .0085, .05)
    for x0, x1 in ((-.440, .085), (.099, .440)): o += [box('gap', (x1-x0+.004, .004, .166), ((x0+x1)/2, y-.001, .197), M.dark, 0), rprism('drw', x1-x0, .158, .034, C, ((x0+x1)/2, y-.019, .199), (.012,)*4, .007, 4, 3)]+cup((x0+x1)/2, .196, y-.036, B, .05, .026, .032)
    place(o, 'cooker', (0, L, 0))
    # rust linen towel over the right-hand rail: the room's only accent
    prof = [(-.128, .43), (-.1275, .55), (-.1275, .66), (-.1285, .715), (-.1265, .7335), (-.1185, .738), (-.1105, .7335), (-.108, .715), (-.107, .62), (-.106, .52)]; n = 18; v = []
    prof = [(y+.032+a, z) for a, z in prof]
    for i in range(n+1):
        u = i/n
        for j, (py, pz) in enumerate(prof): fall = max(0, (.72-pz)/.3); wob = .0045*math.sin(u*math.pi*5+.6)*min(1, fall*1.6+.12); v.append((.205+.15*u+.004*math.sin(j*.8+u*3)*fall, py+(-wob if j < 5 else -abs(wob)*.3), pz+(.004*math.sin(u*9) if j in (0, len(prof)-1) else 0)))
    k = len(prof); t = mesh('towel', v, [(i*k+j, i*k+j+1, (i+1)*k+j+1, (i+1)*k+j) for i in range(n) for j in range(k-1)], M.rust, 80); q = t.modifiers.new('s', 'SOLIDIFY'); q.thickness = .0035; q.offset = 0; move(t, (0, L, 0))
    # stove.glow: hob coils and the oven window share one emissive material
    gm = emissive('stove.glow', TX+'glow.png', 2.2, '#1a1817', .45); parts = []
    for cx, cy, r in COILS:
        turns = 3.6; N = int(turns*10); c = tube('coil', [(cx+(r*.2+r*.8*i/N)*math.cos(i/N*turns*2*math.pi), cy+(r*.2+r*.8*i/N)*math.sin(i/N*turns*2*math.pi), .9125) for i in range(N+1)], .0052, gm, 8)
        for q in c.data.uv_layers['UVMap'].data: q.uv = (.02, .5)
        parts.append(c)
    g = plane('ovenglow', ww-.012, wh-.012, (gx, y-.0421, gz), gm, (D(90), 0, 0))
    for q in g.data.uv_layers['UVMap'].data: q.uv = (.06+.94*q.uv[0], q.uv[1])
    parts.append(g); s = place(parts, 'stove.glow', (0, L, 0)); dyn(nolm(s), label='Range')
    p = lathe('stove.pilot', [(.0062, 0), (.0055, .004), (.003, .0062), (0, .007)], (0, L+y-.029, .800), mat('stove.pilot', '#5a2a10', .3, emit='#ff9a3c', strength=6.), 16, (D(90), 0, 0)); dyn(nolm(p))
    # brass saucepan at the back
    X, Y = .285, L-.165; lathe('pan', [(0, .002), (.078, .002), (.085, .008), (.086, .10), (.090, .104), (.086, .105), (.083, .10), (.081, .012), (0, .008)], (X, Y, .917), M.brass, 36); lathe('panl', [(.087, 0), (.087, .004), (.05, .018), (.012, .024), (.007, .026), (.006, .036), (.014, .042), (.013, .05), (0, .054)], (X, Y, 1.021), M.brass, 36)
    tube('panh', [(X+.06, Y-.055, 1.0), (X+.10, Y-.095, 1.008), (X+.20, Y-.19, 1.022)], .007, M.iron)

def hood(M):
    S = M.green; B = M.brass; z = 1.676; o = []; c = [(1.0, .53, z), (1.0, .53, z+.19)]
    for k in range(13): t = k/12; e = (1-t)**2.3; c.append((.50+.49*e, .285+.235*e, z+.196+(.50)*t))
    o.append(loft('band', [(.965, .495, z+.05, .02), (.965, .495, z, .02)]+[(1.0, .53, z+.0005, .03), (1.0, .53, z+.19, .03)], S, smooth=20)); o.append(loft('canopy', c[2:]+[(.50, .285, H-.03)], S, smooth=35))
    for zz, h, e in ((z-.001, .016, .010), (z+.186, .012, .008)): o.append(loft('trim', [(1.0-.03, .53-.015, zz, .02), (1.0+e, .53+e/2, zz, .03), (1.0+e, .53+e/2, zz+h, .03), (.97, .515, zz+h, .02)], B, smooth=30))
    o.append(loft('collar', [(.49, .28, H-.075, .02), (.52, .295, H-.075, .03), (.52, .295, H-.055, .03), (.49, .28, H-.055, .02)], B, smooth=30))
    o.append(box('plate', (.97, .50, .004), (0, -.25, z+.05), M.iron, 0)); fy = -.26
    o.append(lathe('port', [(.150, .05), (.150, -.004), (.142, -.008), (.134, -.004), (.134, .05)], (0, fy, z), B, 48))
    o += [tube('g', [(r*math.cos(2*math.pi*k/16), fy+r*math.sin(2*math.pi*k/16), z+.002) for k in range(16)], .0018, B, 4, True) for r in (.05, .092)]+[tube('g', [(.136*math.cos(a), fy+.136*math.sin(a), z+.003), (-.136*math.cos(a), fy-.136*math.sin(a), z+.003)], .0018, B, 4) for a in (D(45), D(135))]
    for x in (-.325, .325): o.append(lathe('lr', [(.050, .05), (.050, -.002), (.044, -.005), (.040, -.002), (.040, .05)], (x, fy, z), B, 32))
    place(o, 'hood', (0, L, 0))
    b = [cyl('hub', .024, .022, (0, 0, 0), M.brass, 20)]
    for k in range(5):
        v = []; a0 = k*2*math.pi/5
        for i in range(6):
            r = .02+.105*i/5; wd = .30+.22*i/5
            for j in range(5): a = a0+(j/4-.5)*wd*2*(1-.12*i/5)*.62; v.append((r*math.cos(a), r*math.sin(a), (j/4-.5)*-.020))
        b.append(mesh('bl', v, [(i*5+j, i*5+j+1, i*5+j+6, i*5+j+5) for i in range(5) for j in range(4)], M.steel, 80))
    f = join(b, 'fan.blades'); f.data.transform(f.matrix_world); f.matrix_world = Matrix.Translation((0, L+fy, z+.026)); dyn(f, label='Extractor fan')
    lm = mat('fan.lamp', '#fff1d8', .3, emit='#ffd9a8', strength=9.); q = join([lathe('l', [(.040, .004), (.034, -.008), (.018, -.015), (0, -.017)], (x, L+fy, z), lm, 28) for x in (-.325, .325)], 'fan.lamp'); dyn(nolm(q))
    # the note: tape-less, tilted, slightly curled off the metal by its own angle
    n = plane('note', .098, .098, (.13, L-.5345, z+.103), image_mat('note', TX+'note.png', .85), (D(87), D(-5), 0)); dyn(n, action='note', label='Sticky note')

def fridge(M):
    C = M.cream; B = M.brass; w = .66; o = [rprism('b', w-.004, 1.48, .56, C, (0, -.285, .814), (.105, .105, .045, .045), .012, 12, 3), rprism('gk', w-.018, 1.462, .03, M.dark, (0, -.575, .814), (.098, .098, .04, .04), 0, 10), box('kick', (w-.08, .4, .06), (0, -.30, .045), M.dark, .004)]
    o += [lathe('ft', [(0, 0), (.02, 0), (.02, .012), (.01, .014), (.01, .06)], (x, y, 0), M.iron, 16) for x in (-.27, .27) for y in (-.52, -.08)]
    f = -.585; t = .062; o += [rprism('fz', w, .372, t, C, (0, f-t/2, 1.368), (.105, .105, .012, .012), .030, 12, 6), rprism('dr', w, 1.098, t, C, (0, f-t/2, .626), (.012, .012, .045, .045), .030, 8, 6)]; y = f-t
    # long lever handles, hinge barrels, badge
    for z0, z1 in ((1.225, 1.375), (.88, 1.12)):
        x = -.262; o += [tube('hd', [(x, y-.004, z0), (x, y-.034, z0+.018), (x, y-.041, (z0+z1)/2), (x, y-.034, z1-.018), (x, y-.004, z1)], .0085, B, 12)]+[rprism('hp', .030, .046, .006, B, (x, y-.002, z), (.012,)*4, .002, 5, 2) for z in (z0, z1)]
    o += [cyl('h', .009, .03, (w/2-.02, y+.02, z), B, 14) for z in (1.178,)]
    bz = image_mat('badge', TX+'badge.png'); o += [rprism('bb', .17, .036, .005, B, (.13, y-.001, 1.40), (.018,)*4, .0015, 6, 2), plane('bp', .125, .0234, (.13, y-.0040, 1.40), bz, (D(90), 0, 0)), lathe('lr', [(.010, 0), (.010, .004), (.0065, .005)], (.255, y, 1.40), B, 20, (D(90), 0, 0))]
    X = 2.005; o = place(o, 'fridge', (X, L-.015, 0)); l = lathe('fridge.lamp', [(.0068, 0), (.0058, .004), (.003, .0062), (0, .007)], (X+.255, L-.015+y-.003, 1.40), mat('fridge.lamp', '#1d3a26', .3, emit='#9dffb0', strength=5.), 16, (D(90), 0, 0)); dyn(nolm(l), label='Fridge')

def small(M):
    z = .901; B = M.brass; G = M.genam
    # kettle on its base
    X, Y = -1.40, L-.27; o = [lathe('base', [(0, 0), (.088, 0), (.092, .004), (.092, .018), (.086, .023), (0, .023)], (0, 0, 0), M.black, 40)]
    o += [lathe('k', [(0, .025), (.088, .025), (.094, .032), (.094, .05), (.088, .10), (.076, .155), (.066, .19), (.060, .20)], (0, 0, 0), G, 48), lathe('rim', [(.0945, .034), (.0965, .037), (.0965, .043), (.0935, .046)], (0, 0, 0), B, 48), lathe('lid', [(.061, .199), (.0625, .202), (.060, .207), (.040, .217), (.012, .222), (.006, .225), (.0055, .232), (.012, .239), (.012, .247), (0, .251)], (0, 0, 0), B, 36)]
    s = [(-.070, .075, .017), (-.100, .100, .013), (-.118, .135, .0105), (-.128, .168, .0095), (-.148, .186, .009), (-.158, .184, .0095)]; v = []; n = 14
    for i, (x, zz, r) in enumerate(s):
        a = s[max(0, i-1)]; b = s[min(len(s)-1, i+1)]; T = Vector((b[0]-a[0], 0, b[1]-a[1])).normalized(); U = Vector((-T.z, 0, T.x)); v += [Vector((x, 0, zz))+U*r*math.cos(2*math.pi*k/n)+Vector((0, 1, 0))*r*math.sin(2*math.pi*k/n) for k in range(n)]
    o.append(mesh('spout', v, [(i*n+k, i*n+(k+1) % n, (i+1)*n+(k+1) % n, (i+1)*n+k) for i in range(len(s)-1) for k in range(n)], G, 60))
    o += [tube('hd', [(.062, 0, .185), (.095, 0, .215), (.135, 0, .195), (.140, 0, .135), (.118, 0, .085), (.090, 0, .065)], .0085, M.black, 12), box('sw', (.03, .02, .008), (.103, 0, .020), B, .003, (0, D(12), 0))]
    a = D(24); place(o, 'kettle', (X, Y, z), a); Rz = Matrix.Rotation(a, 4, 'Z'); p = Rz @ Vector((.03, -.0915, .0115))
    dyn(nolm(lathe('kettle.lamp', [(.006, 0), (.005, .003), (0, .005)], (X+p.x, Y+p.y, z+p.z), mat('kettle.lamp', '#4a1a10', .3, emit='#ff7a3a', strength=7.), 14, (D(90), 0, a+D(18)))), label='Kettle'); p = Rz @ Vector((-.165, 0, .19)); anchor('kettle.spout', (X+p.x, Y+p.y, z+p.z))
    # toaster
    X, Y = -.80, L-.24; w, h, d = .30, .19, .165; o = []
    b = rprism('t', d, h-.02, w, G, (0, 0, .02+(h-.02)/2), (.05, .05, .018, .018), .012, 8, 4); o.append(place([b], 't', (0, 0, 0), D(90)))
    o += [box('bs', (w-.02, d-.02, .018), (0, 0, .013), M.black, .005), box('tp', (w-.075, .095, .003), (0, 0, h+.0005), M.steel, .001, seg=1)]
    for s in (-.024, .024): o += [box('sl', (w-.10, .024, .0015), (0, s, h+.0025), M.dark, 0)]+[box('lip', (w-.092, .003, .004), (0, s+q*.0135, h+.003), M.steel, .001, seg=1) for q in (-1, 1)]
    o += [box('slot', (.002, .010, .09), (-w/2-.0005, 0, .105), M.dark, 0), box('lev', (.018, .034, .010), (-w/2-.011, 0, .142), B, .003), cyl('kn', .015, .014, (-w/2-.007, 0, .045), B, 24, (0, D(90), 0)), box('band', (w+.0012, d+.0012, .004), (0, 0, .040), B, .001, seg=1)]
    o += [lathe('f', [(0, 0), (.012, 0), (.012, .006)], (x, y, 0), M.dark, 12) for x in (-.12, .12) for y in (-.055, .055)]
    a = D(14); place(o, 'toaster', (X, Y, z), a); gm = mat('toaster.glow', '#120a06', .8, emit='#ff6a22', strength=3.); g = [box('tg', (w-.106, .0018, .003), (0, s+q*.010, h+.0045), gm, 0) for s in (-.024, .024) for q in (-1, 1)]; dyn(nolm(place(g, 'toaster.glow', (X, Y, z), a)), label='Toaster')
    # oak shelf left of the hood with everyday crockery
    x0, x1, sz = -1.98, -.66, 1.545; box('shelf', (x1-x0, .21, .034), ((x0+x1)/2, L-.108, sz), M.oak, .005, grain='x')
    for x in (x0+.17, x1-.17): place([tube('bk', [(0, -.18, -.020), (0, -.10, -.026), (0, -.03, -.06), (0, -.008, -.15)], .006, B), box('bp', (.024, .006, .17), (0, -.004, -.10), B, .002), box('bt', (.022, .19, .005), (0, -.10, -.0195), B, .001)], 'bracket', (x, L, sz))
    s = sz+.0172; W_ = M.white
    def plate(r): return [(0, .004), (r*.6, .004), (r*.62, .0), (r*.66, .0), (r*.70, .006), (r, .018), (r-.001, .021), (r*.70, .011), (0, .008)]
    def bowl(r, h): return [(0, .003), (r*.45, .003), (r*.47, 0), (r*.52, 0), (r*.55, .006), (r*.85, h*.45), (r, h), (r-.004, h+.001), (r*.8, h*.5), (r*.45, .012), (0, .010)]
    for k, (x, r) in enumerate(((-1.84, .12), (-1.74, .105))): lathe('plate', plate(r), (x, L-.055-.028*k, s+r*math.cos(D(14))+.001), W_ if k == 0 else M.stonew, 48, (D(76), 0, 0))
    for k in range(3): lathe('bowl', bowl(.078, .06), (-1.44, L-.11, s+.017*k), M.stonew if k == 0 else W_, 40)
    for x, r, h, m in ((-1.10, .052, .15, W_), (-.975, .046, .115, W_), (-.86, .040, .085, M.stonew)):
        lathe('jar', [(0, 0), (r*.92, 0), (r, .008), (r, h-.02), (r*.93, h-.006), (r*.84, h), (0, h)], (x, L-.10, s), m, 36); lathe('jl', [(r*.80, 0), (r*.80, .012), (r*.76, .016), (0, .016)], (x, L-.10, s+h), M.cork, 28)
    def mug(x, y, zz, m, rot):
        r = .040; place([lathe('m', [(0, 0), (r*.88, 0), (r, .008), (r, .086), (r-.0015, .088), (r-.003, .086), (r-.004, .012), (0, .008)], (0, 0, 0), m, 32), tube('mh', [(r-.002, 0, .070), (r+.022, 0, .068), (r+.027, 0, .045), (r+.018, 0, .024), (r-.002, 0, .018)], .0046, m, 8)], 'mug', (x, y, zz), rot)
    # right of the range: utensil crock, two boards
    X, Y = .60, L-.12; lathe('crock', [(0, 0), (.058, 0), (.062, .006), (.064, .12), (.068, .128), (.068, .138), (.062, .140), (.058, .13), (.056, .012), (0, .01)], (X, Y, z), W_, 40)
    for k, (dx, dy, ln, m) in enumerate(((-.03, .01, .30, M.oak), (.028, .02, .27, M.oakd), (.004, -.026, .31, M.oak), (.02, -.012, .285, B))):
        a = Vector((X-dx*.5, Y-dy*.5, z+.02)); d_ = Vector((dx*2.0, dy*1.2, ln)); e = a+d_; tube('ut', [a, a+d_*.5, e], .0052, m, 8); q = lathe('sp', [(0, -.034), (.014, -.026), (.021, 0), (.018, .022), (0, .032)], e, m, 16); q.scale = (1, .35, 1); bpy.context.view_layer.update()
    for w_, h, x, yo, m, tl in ((.27, .40, .86, .047, M.oakd, 6), (.21, .31, .955, .082, M.oak, 8)):
        b = rprism('cb', w_, h, .018, m, (0, 0, h/2), (.03, .03, .03, .03), .004, 6, 2); q = [b, rprism('cbh', .05, .10, .018, m, (0, 0, h+.035), (.022, .022, .001, .001), .004, 6, 2), cyl('ch', .010, .0190, (0, 0, h+.055), M.dark, 16, (D(90), 0, 0), .0005)]
        g = join(q, 'cutting board'); g.data.transform(g.matrix_world); g.matrix_world = Matrix.Translation((x, L-.012-yo-.009, z+.002)) @ Matrix.Rotation(D(-tl), 4, 'X'); bpy.context.view_layer.update(); boxuv(g)
        for q in g.data.uv_layers['UVMap'].data: q.uv = (q.uv[1], q.uv[0])
    # clock
    c = Vector((1.13, L, 1.86)); r = .155; lathe('clockrim', [(r*.5, 0), (r+.006, 0), (r+.012, .010), (r+.012, .026), (r+.004, .036), (r-.006, .036), (r-.010, .028), (r-.012, .014)], c, B, 56, (D(90), 0, 0))
    v = [(0, 0, 0)]+[(math.cos(2*math.pi*k/48)*(r-.009), 0, math.sin(2*math.pi*k/48)*(r-.009)) for k in range(48)]; me = bpy.data.meshes.new('face'); me.from_pydata(v, [], [(0, 1+k, 1+(k+1) % 48) for k in range(48)]); uv = me.uv_layers.new(name='UVMap')
    for l in me.loops: q = v[l.vertex_index]; uv.data[l.index].uv = (.5+q[0]/(r-.009)/2, .5+q[2]/(r-.009)/2)
    me.materials.append(image_mat('clock face', TX+'clock.png', .5)); f = bpy.data.objects.new('clock face', me); bpy.context.scene.collection.objects.link(f); f.location = c-Vector((0, .0145, 0)); bpy.context.view_layer.update()
    for n, ln, wd, yy, m in (('clock.hour', .078, .0095, .019, M.black), ('clock.minute', .116, .0065, .022, M.black), ('clock.second', .122, .0022, .025, M.rustm)):
        g = join([box('h', (wd, .0018, ln+.022), (0, 0, (ln-.022)/2), m, .0006, seg=1), cyl('hb', .010 if wd > .003 else .006, .0022, (0, 0, 0), m if wd > .003 else B, 20, (D(90), 0, 0), .0004)], n); g.data.transform(g.matrix_world); g.matrix_world = Matrix.Translation(c-Vector((0, yy, 0))); dyn(g)
    # sill plant and soap
    p = prop('plant.table', (-W-.07, .47, WZ0+.014), .6, .85, 'sill plant')
    lathe('soap', [(0, 0), (.028, 0), (.030, .004), (.030, .085), (.022, .10), (.010, .104), (.010, .118), (0, .118)], (-W+.075, 1.21, z), M.stonew, 28); tube('pump', [(-W+.075, 1.21, z+.115), (-W+.075, 1.21, z+.140), (-W+.088, 1.21, z+.145), (-W+.115, 1.21, z+.140)], .0035, B)
    return mug

def anchor(name, p): dyn(nolm(box('anchor.'+name, (.01, .01, .01), p, mat('anchor', '#000000', 1., alpha=.01), 0)))

def dining(M, mug):
    T = Vector((-1.0, -.22, 0)); o = [lathe('top', [(0, .716), (.405, .716), (.425, .724), (.43, .735), (.427, .745), (.418, .75), (0, .75)], (0, 0, 0), M.oak, 72), flip(lathe('apr', [(.30, .66), (.312, .664), (.312, .717)], (0, 0, 0), M.oak, 56))]
    o.append(lathe('ped', [(0, .13), (.052, .13), (.060, .15), (.060, .20), (.046, .215), (.040, .23), (.050, .26), (.062, .31), (.058, .38), (.040, .47), (.033, .54), (.036, .57), (.050, .585), (.050, .60), (.040, .612), (.055, .66), (.10, .70), (.12, .717)], (0, 0, 0), M.oak, 32)); flip(o[-1])
    for k in range(3):
        a = D(100+120*k); s = [(.03, .215, .036, .10), (.10, .20, .036, .085), (.18, .145, .034, .065), (.26, .075, .034, .05), (.33, .035, .036, .038), (.37, .022, .040, .036)]; v = []
        for x, zz, w, h in s: v += [(x, -w/2, zz-h/2), (x, w/2, zz-h/2), (x, w/2, zz+h/2), (x, -w/2, zz+h/2)]
        f = [(i*4+j, i*4+(j+1) % 4, i*4+4+(j+1) % 4, i*4+4+j) for i in range(5) for j in range(4)]+[(0, 1, 2, 3), (20, 21, 22, 23)]; q = mesh('leg', v, f, M.oak, 50); b = q.modifiers.new('b', 'BEVEL'); b.width = .007; b.segments = 2; b.limit_method = 'ANGLE'; b.angle_limit = D(50); q.data.shade_smooth(); n = q.modifiers.new('w', 'WEIGHTED_NORMAL'); n.weight = 100
        o.append(place([q], 'leg', (0, 0, 0), a))
    place(o, 'table', T)
    # two ladder-back chairs, one pulled out as if someone just got up
    def chair(loc, rot):
        m = M.oakd; o = [box('seat', (.40, .385, .026), (0, 0, .452), m, .010, seg=3, grain='x')]; q = [(-.165, -.155), (.165, -.155)]
        for x, y in q: o.append(tube('l', [(x*1.12, y*1.12, 0), (x*1.05, y*1.05, .22), (x, y, .445)], .0155, m, 12))
        for s in (-1, 1): o += [tube('p', [(s*.185, .195, 0), (s*.172, .172, .24), (s*.168, .165, .46), (s*.172, .185, .68), (s*.176, .225, .92)], .0155, m, 12), lathe('fin', [(0, 0), (.0155, 0), (.013, .012), (.017, .022), (.010, .034), (0, .037)], (s*.176, .226, .915), m, 16)]
        for zz, yy, h in ((.60, .176, .05), (.715, .190, .055), (.835, .208, .065)):
            v = []; N = 10
            for i in range(N+1): u = i/N*2-1; b = yy+.028*(1-u*u); hh = h/2*(1-.22*u*u); v += [(u*.170, b-.006, zz-hh), (u*.170, b+.006, zz-hh), (u*.170, b+.006, zz+hh), (u*.170, b-.006, zz+hh)]
            o.append(mesh('slat', v, [(i*4+j, i*4+(j+1) % 4, i*4+4+(j+1) % 4, i*4+4+j) for i in range(N) for j in range(4)], m, 40))
        o += [tube('st', [(-.178, -.165, zz), (.178, -.165, zz)], .009, m) for zz in (.16, .27)]+[tube('st', [(s*.180, -.165, zz), (s*.176, .180, zz)], .009, m) for s in (-1, 1) for zz in (.20, .31)]+[tube('st', [(-.176, .180, .24), (.176, .180, .24)], .009, m)]; return place(o, 'chair', loc, rot)
    chair((-1.33, -.62, 0), D(228-90)); chair((-.52, .07, 0), D(31-90+8))
    # lantern
    P = T+Vector((-.03, .05, .7505)); I = M.iron; B = M.brass; o = [lathe('tank', [(0, 0), (.070, 0), (.074, .004), (.074, .012), (.066, .018), (.066, .040), (.056, .054), (.030, .060), (.028, .070), (.040, .074), (.050, .078), (.050, .084), (.040, .086), (.018, .088), (.015, .098), (0, .098)], (0, 0, 0), B, 44)]
    o.append(lathe('cap', [(.040, .222), (.050, .224), (.053, .230), (.044, .240), (.034, .250), (.034, .272), (.044, .275), (.046, .280), (.030, .292), (.012, .300), (0, .301)], (0, 0, 0), B, 40))
    for s in (-1, 1): o += [tube('side', [(s*.060, 0, .030), (s*.082, 0, .055), (s*.084, 0, .15), (s*.080, 0, .225), (s*.055, 0, .262), (s*.030, 0, .264)], .0055, B, 10)]
    o += [tube('wire', [(r*math.cos(2*math.pi*k/14), r*math.sin(2*math.pi*k/14), zz) for k in range(14)], .0014, B, 4, True) for r, zz in ((.056, .125), (.054, .185))]+[tube('bail', [(-.082, 0, .19), (-.088, .05, .235), (-.05, .115, .275), (0, .135, .285), (.05, .115, .275), (.088, .05, .235), (.082, 0, .19)], .0024, B, 6), cyl('wk', .009, .006, (.030, -.052, .066), B, 14, (D(90), 0, D(30))), tube('ws', [(.0, 0, .066), (.030, -.050, .066)], .002, B, 6)]
    place(o, 'lantern', P, D(24)); g = lathe('lantern.glass', [(.040, .084), (.049, .105), (.054, .140), (.050, .180), (.041, .223)], P, mat('lantern glass', '#ffe9cf', .05, alpha=.10), 36); nolm(g); g.visible_shadow = False
    f = plane('flame.lantern', .036, .075, P+Vector((0, 0, .095)), mat('flame', '#000000', 1., alpha=.02), (D(90), 0, 0)); f.data.transform(Matrix.Translation((0, .0375, 0))); f.visible_shadow = False; dyn(nolm(f)); anchor('lantern', P+Vector((0, 0, .13)))
    if MODE == 'preview': k = lathe('pv', [(0, 0), (.006, .006), (.0085, .018), (.006, .036), (.002, .054), (0, .062)], P+Vector((0, 0, .098)), mat('pv', '#000000', 1., emit='#ffb060', strength=40.), 16); k.visible_shadow = False
    mug(T.x+.20, T.y-.16, .7502, M.stonew, D(-40)); b = box('book', (.13, .18, .020), (T.x-.20, T.y-.15, .761), M.green, .002, (0, 0, D(20))); box('pages', (.126, .174, .015), (T.x-.1975, T.y-.151, .7607), mat('paper', '#f1e7cf', .9), .001, (0, 0, D(20)), 1)
    # enamel pendant hung from the middle beam
    X, Y, Z = T.x, -.20, 1.66; o = [lathe('sh', [(.190, 0), (.186, .012), (.165, .060), (.120, .105), (.070, .130), (.040, .140), (.036, .165), (.028, .172), (0, .172)], (0, 0, 0), M.genam, 56), flip(lathe('shi', [(.187, .001), (.182, .012), (.161, .058), (.117, .101), (.068, .126), (0, .134)], (0, 0, 0), mat('shade lining', '#fbf0dc', .35), 56)), lathe('rm', [(.1865, .003), (.1865, -.002), (.193, -.002), (.193, .004), (.190, .006)], (0, 0, 0), B, 56), lathe('cp', [(.030, .168), (.031, .19), (.020, .20), (.010, .215), (0, .216)], (0, 0, 0), B, 24)]
    o += [tube('cord', [(0, 0, .21), (0, 0, H-.12-Z)], .0032, M.black, 6), lathe('rose', [(.0, -.03), (.02, -.028), (.045, -.010), (.048, 0)], (0, 0, H-.12-Z), B, 28)]; place(o, 'pendant', (X, Y, Z))
    b = lathe('lights.bulb', [(0, 0), (.022, .006), (.038, .026), (.042, .048), (.034, .076), (.020, .098), (.018, .125)], (X, Y, Z+.004), mat('lights.bulb', '#fff4e2', .4, emit='#ffc58a', strength=14.), 28); b.visible_shadow = False; dyn(nolm(b), label='Pendant lamp')

def east_south(M, mug):
    # door to the living room
    O = M.oak; o = []; w, h = DW, DH; st = .11
    for x in (-w/2+st/2, w/2-st/2): o.append(box('st', (st, .034, h), (x, -.010, h/2+.004), O, .003, grain='z'))
    for z, rh in ((.10, .20), (.98, .15), (h-.06, .12)): o.append(box('rl', (w-2*st, .034, rh), (0, -.010, z+.004), O, .003, grain='x'))
    for z0, z1 in ((.20, .905), (1.055, h-.12)):
        iw = w-2*st; n = 5; o += [box('pn', (iw/n-.001, .014, z1-z0+.01), (-iw/2+(i+.5)*iw/n, -.004, (z0+z1)/2+.004), O, .0035, seg=1, grain='z') for i in range(n)]
    aw = .075; P = M.paint
    for s in (-1, 1): o += [box('ar', (aw, .03, h+.012), (s*(w/2+.004+aw/2), -.015, (h+.012)/2), P, .006), box('jb', (.004, .02, h), (s*(w/2+.002), -.01, h/2), M.dark, 0)]
    o += [box('ah', (w+.008+2*aw, .03, aw), (0, -.015, h+.012+aw/2), P, .006), box('ahc', (w+.05+2*aw, .045, .022), (0, -.0225, h+.012+aw+.011), P, .006)]
    kx = -w/2+.062; yk = -.027; o += [rprism('esc', .044, .17, .005, M.brass, (kx, yk-.002, .985), (.02,)*4, .0015, 6, 2), lathe('dk', [(0, 0), (.017, 0), (.015, .005), (.009, .010), (.009, .030), (.020, .038), (.028, .050), (.027, .062), (.016, .070), (0, .072)], (kx, yk-.004, 1.02), M.brass, 32, (D(90), 0, 0)), rprism('kh', .006, .016, .001, M.dark, (kx, yk-.005, .935), (.003,)*4, 0, 4)]
    o += [cyl('hg', .0075, .09, (w/2+.002, -.031, z), M.brass, 14) for z in (.24, 1.0, 1.82)]; place(o, 'door', (W, DY, 0), D(-90))
    rprism('sw', .075, .115, .006, M.brass, (0, 0, 0), (.006,)*4, .002, 4, 2); s = bpy.data.objects['sw']; place([s, lathe('swt', [(.012, 0), (.012, .003), (.006, .006), (.0045, .022), (0, .024)], (0, -.003, 0), M.brass, 16, (D(75), 0, 0))], 'light switch', (W-.003, DY+DW/2+.17, 1.40), D(-90))
    # sideboard with the radio shelf above
    y0 = -1.12; hw = .43; dp = .36; G = M.green; o = [box('c', (2*hw, dp-.02, .74), (0, -(dp-.02)/2-.026, .47), G, .003), box('p', (2*hw-.04, dp-.09, .1), (0, -.16, .05), M.toe, 0), box('tp', (2*hw+.03, dp+.03, .028), (0, -(dp+.03)/2-.026, .854), M.oak, .006, grain='x')]
    yy = -.026-(dp-.02); o += shaker(-hw+.02, 0, .115, .825, yy, G, pull='knob', brass=M.brass, side=1)+shaker(0, hw-.02, .115, .825, yy, G, pull='knob', brass=M.brass, side=-1); place(o, 'sideboard', (W, y0, 0), D(-90))
    sz = 1.31; o = [box('shelf', (.86, .22, .032), (0, -.11, sz), M.oak, .005, grain='x')]
    for x in (-.30, .30): o += [tube('bk', [(x, -.185, sz-.020), (x, -.10, sz-.026), (x, -.03, sz-.06), (x, -.008, sz-.15)], .006, M.brass), box('bp', (.024, .006, .17), (x, -.004, sz-.10), M.brass, .002), box('bt', (.022, .19, .005), (x, -.10, sz-.0185), M.brass, .001)]
    place(o, 'radio shelf', (W, y0, 0), D(-90)); s = sz+.0165
    # radio: oak case, linen grille, brass bezel, glowing dial
    w, h, d = .32, .20, .105; fr = -d/2; o = [rprism('case', w, h, d, M.oakd, (0, 0, h/2+.008), (.036, .036, .02, .02), .008, 8, 3), rprism('face', w-.026, h-.026, .004, M.cream, (0, fr-.0005, h/2+.008), (.026, .026, .012, .012), .0015, 8, 1)]
    o += [rprism('gr', .150, .142, .003, M.linen, (-.062, fr-.0030, h/2+.008), (.014,)*4, .0008, 6, 1)]+[box('ba', (.0035, .004, .138), (-.128+.0147*k, fr-.0055, h/2+.008), M.brass, .001, seg=1) for k in range(10)]
    o += [rprism('bz', .118, .046, .005, M.brass, (.080, fr-.003, .150), (.006,)*4, .0016, 4, 2)]
    for x, r in ((.050, .017), (.110, .017)): o.append(lathe('rk', [(0, 0), (r+.003, 0), (r+.003, .002), (r, .004), (r-.001, .018), (r-.004, .021), (0, .021)], (x, fr-.0025, .078), M.brass, 28, (D(90), 0, 0)))
    o += [box('ml', (.0018, .002, .010), (x, fr-.0245, .085), M.dark, 0) for x in (.050, .110)]+[tube('hn', [(-.11, 0, h+.006), (-.10, 0, h+.034), (0, 0, h+.040), (.10, 0, h+.034), (.11, 0, h+.006)], .0055, M.brass, 10), tube('an', [(.125, .03, h), (.165, .035, h+.33)], .0020, M.steel, 6), lathe('at', [(0, -.004), (.004, 0), (0, .004)], (.165, .035, h+.332), M.steel, 10)]
    o += [lathe('ft', [(0, 0), (.010, 0), (.010, .010)], (x, y, 0), M.dark, 12) for x in (-.12, .12) for y in (-.03, .03)]
    X, Y, a = W-.115, y0+.14, D(-90-8); place(o, 'radio', (X, Y, s), a); q = plane('radio.dial', .108, .036, (.080, fr-.0060, .150), emissive('radio.dial', TX+'dial.png', 2.2, '#3a2c18', .3), (D(90), 0, 0)); dyn(nolm(place([q], 'radio.dial', (X, Y, s), a)), label='Radio'); anchor('radio', (X-.08, Y, s+.1))
    lathe('vase', [(0, 0), (.032, 0), (.036, .004), (.052, .05), (.056, .085), (.046, .12), (.024, .145), (.020, .165), (.027, .18), (.024, .18), (.017, .165), (0, .15)], (W-.11, y0-.26, s), M.white, 40)
    for k in range(5): a = k*1.3; e = Vector((.05*math.cos(a), .06*math.sin(a), .20+.03*(k % 3))); p = Vector((W-.11, y0-.26, s+.16)); tube('stem', [p, p+e*.5+Vector((0, 0, .02)), p+e], .0011, M.oakd, 4); lathe('bud', [(0, -.012), (.0045, -.004), (.004, .008), (0, .016)], p+e, M.linen, 8)
    zt = .8685
    for k, (r, hh) in enumerate(((.115, .05),)): lathe('fbowl', [(0, .003), (r*.4, .003), (r*.42, 0), (r*.48, 0), (r*.5, .008), (r*.85, .035), (r, .075), (r-.004, .076), (r*.8, .038), (r*.4, .014), (0, .012)], (W-.21, y0-.20, zt), M.stonew, 44)
    for k, (dx, dy, dz) in enumerate(((-.03, .02, .045), (.035, .015, .046), (0, -.038, .046))): lathe('egg', [(0, -.026), (.014, -.021), (.021, -.004), (.017, .015), (.008, .026), (0, .029)], (W-.21+dx, y0-.20+dy, zt+dz), M.white, 18, (D(50+30*k), D(70*k), 0))
    # framed print and bench on the wall behind the spawn point
    o = []; fw, fh, z = .72, .54, 1.60; f = .028
    for x in (-fw/2+f/2, fw/2-f/2): o.append(box('f', (f, .024, fh), (x, -.012, z), M.oakd, .003, grain='z'))
    for q in (-fh/2+f/2, fh/2-f/2): o.append(box('f', (fw-2*f, .024, f), (0, -.012, z+q), M.oakd, .003, grain='x'))
    o += [box('mount', (fw-2*f, .006, fh-2*f), (0, -.006, z), mat('paper', '#f1e7cf', .9), 0), plane('art', fw-2*f-.10, fh-2*f-.10, (0, -.0095, z), image_mat('art', TX+'art.png', .85), (D(90), 0, 0))]; place(o, 'framed print', (0, -L, 0), D(180))
    o = [box('s', (1.15, .30, .034), (0, -.19, .443), M.oak, .007, grain='x')]+[box('l', (.034, .26, .427), (x, -.19, .2135), M.oak, .005, grain='z') for x in (-.47, .47)]+[box('r', (.91, .022, .07), (0, -.19, .385), M.oak, .004, grain='x')]; place(o, 'bench', (0, -L, 0), D(180))
    # runner in front of the range
    x0, y1 = 1.45, .62; box('rug', (x0, y1, .010), (0, .93, .005), M.wool, .004); [box('rs', (.035, y1-.02, .0106), (s*a, .93, .0056), M.woolg, .003, seg=1) for s in (-1, 1) for a in (.655, .60)]

# ------------------------------------------------------------------ light
def lights(M):
    a = light('dusk', 'base', 'AREA', (-W-.55, .90, 1.95), 85, '#7f9fe0', 1.7, (0, D(-72), 0), 1.4)
    light('dusk fill', 'base', 'AREA', (.3, -.2, 2.42), 6, '#6c8fe0', 3.2, (0, 0, 0), 2.6)
    light('lantern', 'base', 'POINT', (-1.03, -.17, .75+.150), 7.5, '#ff9a4a', .022)
    light('bulb', 'lights', 'POINT', (-1.0, -.20, 1.70), 34, '#ffc58a', .045); light('bulb fill', 'lights', 'AREA', (0, -.1, 2.44), 14, '#ffc58a', 2.6, (0, 0, 0), 2.0)
    for x in (-.325, .325): light('hood', 'fan', 'SPOT', (x, L-.26, 1.655), 36, '#ffd9a8', .04, (D(-4), 0, 0)).data.spot_size = D(150)
    light('hood spill', 'fan', 'AREA', (0, L-.30, 1.655), 3.0, '#ffd9a8', .7, (D(22), 0, 0), .3)
    light('coils', 'stove', 'AREA', (0, L-.30, .935), 4.5, '#ff7a3a', .72, (D(180), 0, 0), .42); light('oven', 'stove', 'AREA', (-.18, L-.66, .50), 5, '#ff8a42', .36, (D(68), 0, 0), .26)
    n = Vector((.13, L-.535, 1.779)); f = Vector((.05, .35, 2.38)); r = tuple((n-f).to_track_quat('-Z', 'Y').to_euler())     # a kiss of light on the note, as if thrown by the pendant
    for g, e in (('base', 1.6), ('lights', 6.)): d = light('note '+g, g, 'SPOT', f, e, '#ffc58a', .03, r).data; d.spot_size = D(17); d.spot_blend = 1.
    for o in bpy.context.scene.objects:
        if o.type == 'LIGHT': o.visible_camera = False; o.visible_glossy = o.data.type == 'AREA' and o['group'] == 'base' and o.name == 'dusk'

GLOW = {'lights': ['lights.bulb'], 'fan': ['fan.lamp'], 'stove': ['stove.glow', 'stove.pilot']}
VIEWS = {'spawn': ((0, -1.3, 1.6), (0, 2, 1.28), 95), 'west': ((.9, -.9, 1.6), (-2.4, .85, 1.25), 80), 'east': ((-.9, -.5, 1.6), (2.4, .35, 1.2), 85),
         'range': ((.1, .25, 1.6), (0, 2, 1.25), 70), 'sink': ((-.75, .55, 1.6), (-2.4, 1.1, 1.05), 75), 'table': ((-.1, -1.0, 1.45), (-1.05, -.15, .85), 60), 'radio': ((1.05, -.75, 1.6), (2.4, -1.1, 1.2), 70), 'fridge': ((1.3, .3, 1.5), (1.75, 2, 1.15), 75), 'south': ((0, 1.1, 1.6), (0, -2, 1.1), 90),
         'pendant': ((0, -1.1, 1.6), (-1.0, -.2, 1.62), 40), 'front': ((.05, .1, 1.35), (0, 1.4, .75), 62), 'close': ((-1.72, .9, 1.6), (-2.6, .9, 1.35), 85),
         'counter': ((-1.0, .85, 1.5), (-1.1, 2, 1.15), 75), 'under': ((.0, .55, 1.6), (0, 1.75, 1.72), 45), 'right': ((.9, .8, 1.55), (1.0, 2, 1.3), 80), 'note': ((.1, .9, 1.65), (.1, 1.5, 1.74), 45)}

def oidn(px):
    """Denoise a lightmap with Cycles' own OpenImageDenoise: show it on an emissive plane to an orthographic camera and render one sample."""
    n = px.shape[0]; sc = bpy.data.scenes.new('dn'); sc.render.engine = 'CYCLES'; c = sc.cycles; c.samples = 1; c.use_adaptive_sampling = False; c.use_denoising = True; c.denoiser = 'OPENIMAGEDENOISE'; c.denoising_input_passes = 'RGB'; c.pixel_filter_type = 'BOX'; c.max_bounces = 0
    sc.render.resolution_x = sc.render.resolution_y = n; sc.render.resolution_percentage = 100; sc.view_settings.view_transform = 'Raw'; sc.render.image_settings.file_format = 'OPEN_EXR'; sc.render.image_settings.color_depth = '32'
    im = bpy.data.images.new('dn', n, n, float_buffer=True, alpha=False); a = np.ones((n, n, 4), 'f'); a[..., :3] = px[::-1]; im.pixels.foreach_set(a.ravel()); im.update()
    m = bpy.data.materials.new('dn'); m.use_nodes = True; nt = m.node_tree; nt.nodes.clear(); t = nt.nodes.new('ShaderNodeTexImage'); t.image = im; t.interpolation = 'Closest'; e = nt.nodes.new('ShaderNodeEmission'); o = nt.nodes.new('ShaderNodeOutputMaterial'); nt.links.new(t.outputs[0], e.inputs[0]); nt.links.new(e.outputs[0], o.inputs[0])
    me = bpy.data.meshes.new('dn'); me.from_pydata([(-1, -1, 0), (1, -1, 0), (1, 1, 0), (-1, 1, 0)], [], [(0, 1, 2, 3)]); uv = me.uv_layers.new(name='UVMap')
    for l, q in zip(uv.data, [(0, 0), (1, 0), (1, 1), (0, 1)]): l.uv = q
    me.materials.append(m); ob = bpy.data.objects.new('dn', me); sc.collection.objects.link(ob); cd = bpy.data.cameras.new('dn'); cd.type = 'ORTHO'; cd.ortho_scale = 2; cam = bpy.data.objects.new('dncam', cd); cam.location = (0, 0, 1); sc.collection.objects.link(cam); sc.camera = cam
    sc.render.filepath = OUT+'dn_kitchen.exr'; bpy.ops.render.render(write_still=True, scene='dn'); r = bpy.data.images.load(OUT+'dn_kitchen.exr'); out = np.empty(n*n*4, 'f'); r.pixels.foreach_get(out); out = np.maximum(out.reshape(n, n, 4)[::-1, :, :3], 0).copy()
    for x in (ob, cam): bpy.data.objects.remove(x, do_unlink=True)
    bpy.data.images.remove(r); bpy.data.images.remove(im); bpy.data.materials.remove(m); bpy.data.scenes.remove(sc); return out
lib._denoise = oidn

def build():
    reset(); [f() for f in (tx_backdrop, tx_note, tx_clock, tx_dial, tx_glow, tx_art, tx_badge)]
    M = materials(); M.rustm = mat('rust enamel', '#a4502f', .4); shell(M); window(M); joinery(M); cooker(M); hood(M); fridge(M); mug = small(M); dining(M, mug); east_south(M, mug); lights(M); cull_hidden(); return M

META = {'spawn': {'position': [0, 0, 1.3], 'yaw': 0}, 'eye': 1.6, 'bounds': [-W, -L, W, L],
        'colliders': [[-2.4, -2.0, 1.68, -1.34], [1.66, -2.0, 2.4, -1.30], [-2.4, -1.4, -1.76, -.18], [-1.40, -.18, -.60, .62], [-1.55, .42, -1.12, .84], [-.74, -.29, -.30, .15], [1.98, .67, 2.4, 1.57], [-.58, 1.65, .58, 2.0]]}

if __name__ == '__main__':
    t0 = time.time(); build(); print('built', round(time.time()-t0, 1), 's')
    dg = bpy.context.evaluated_depsgraph_get(); print('tris', sum(len(o.evaluated_get(dg).to_mesh().loop_triangles) for o in bpy.context.scene.objects if o.type == 'MESH'))
    if MODE == 'preview':
        views = sys.argv[2].split(',') if len(sys.argv) > 2 else ['spawn', 'west', 'east']; combos = sys.argv[3].split('/') if len(sys.argv) > 3 else ['all']   # e.g. base/base+fan/all
        hi = len(sys.argv) > 4; bpy.context.scene.cycles.max_bounces = 6; em = {n: bpy.data.materials[n].node_tree.nodes['Principled BSDF'].inputs['Emission Strength'] for v in GLOW.values() for n in v}; e0 = {n: e.default_value for n, e in em.items()}
        for c in combos:
            gs = None if c == 'all' else c.split('+')
            for g, ns in GLOW.items():
                for n in ns: em[n].default_value = e0[n] if gs is None or g in gs else 0
            for v in views: p, t, f = VIEWS[v]; preview(f'/tmp/kitchen_{v}{"_"+c if gs else ""}.png', p, t, gs, f, (1280, 720) if hi else (640, 360), 64 if hi else 20, 0.)
    else:
        size, sm = {'draft': (512, 16), 'mid': (1024, 32), 'final': (2048, 48)     # oidn() below makes 48 cleaner than 96 raw
                   , 'export': (2048, 0)}[MODE]
        finish('kitchen', ['base', 'lights', 'fan', 'stove'], size, sm, META, MODE != 'export')
