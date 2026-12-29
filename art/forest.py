"""The view from the cabin windows: snowy pines at blue hour, rendered once as a half-circle panorama.
/opt/bl/bin/python art/forest.py [width] [samples]  ->  art/textures/forest.png, cropped by the rooms' own scripts."""
import bpy, math, os, random, sys
from mathutils import Vector
HERE = os.path.dirname(os.path.abspath(__file__)); W = int(sys.argv[1]) if len(sys.argv) > 1 else 3072; S = int(sys.argv[2]) if len(sys.argv) > 2 else 48
LAT = (-38, 46)      # degrees seen below and above the horizon
OUT = sys.argv[3] if len(sys.argv) > 3 else HERE+'/textures/forest.png'
R = random.Random(11); bpy.ops.wm.read_factory_settings(use_empty=True); sc = bpy.context.scene; col = sc.collection
lin = lambda h: tuple(((int(h[i:i+2], 16)/255+.055)/1.055)**2.4 for i in (1, 3, 5))+(1,)
FOG = lin('#6f83b4')

def material(name, build, fog=80.):
    m = bpy.data.materials.new(name); m.use_nodes = True; nt = m.node_tree; N = nt.nodes; L = nt.links; b = N['Principled BSDF']; out = N['Material Output']
    b.inputs['Roughness'].default_value = .9; b.inputs['Specular IOR Level'].default_value = .15; build(N, L, b)
    # distance haze, only for what the camera sees
    cam = N.new('ShaderNodeCameraData'); e = N.new('ShaderNodeMath'); e.operation = 'DIVIDE'; e.inputs[1].default_value = -fog; L.new(cam.outputs['View Distance'], e.inputs[0])
    x = N.new('ShaderNodeMath'); x.operation = 'EXPONENT'; L.new(e.outputs[0], x.inputs[0]); f = N.new('ShaderNodeEmission'); f.inputs[0].default_value = FOG; f.inputs[1].default_value = .8
    mx = N.new('ShaderNodeMixShader'); L.new(x.outputs[0], mx.inputs[0]); L.new(f.outputs[0], mx.inputs[1]); L.new(b.outputs[0], mx.inputs[2]); L.new(mx.outputs[0], out.inputs[0]); return m

def snowy(colour, lo, hi):
    def build(N, L, b):
        g = N.new('ShaderNodeNewGeometry'); s = N.new('ShaderNodeSeparateXYZ'); L.new(g.outputs['Normal'], s.inputs[0]); n = N.new('ShaderNodeTexNoise'); n.inputs['Scale'].default_value = 3.5; L.new(g.outputs['Position'], n.inputs['Vector'])
        a = N.new('ShaderNodeMath'); a.operation = 'MULTIPLY_ADD'; L.new(n.outputs['Fac'], a.inputs[0]); a.inputs[1].default_value = .9; L.new(s.outputs['Z'], a.inputs[2])
        r = N.new('ShaderNodeMapRange'); r.inputs[1].default_value = lo; r.inputs[2].default_value = hi; L.new(a.outputs[0], r.inputs[0])
        m = N.new('ShaderNodeMix'); m.data_type = 'RGBA'; L.new(r.outputs[0], m.inputs['Factor']); m.inputs[6].default_value = lin(colour); m.inputs[7].default_value = lin('#dfe6f2'); L.new(m.outputs[2], b.inputs['Base Color'])
    return build
def plain(c):
    def build(N, L, b): b.inputs['Base Color'].default_value = lin(c)
    return build
NEEDLE = material('needle', snowy('#16281f', 1.15, 1.6)); BARK = material('bark', plain('#2a211c')); SNOW = material('snow', plain('#e4eaf4'))

def mesh(name, v, f, mats, idx=None, smooth=False):
    me = bpy.data.meshes.new(name); me.from_pydata(v, [], f); [me.materials.append(m) for m in mats]
    if idx: me.polygons.foreach_set('material_index', idx)
    if smooth: me.shade_smooth()
    return me

def branch(seed):
    """One metre long bough along +X: drooping spine, side twigs, needles, and snow resting on top."""
    r = random.Random(seed); v = []; f = []; mi = []
    spine = lambda t: Vector((t, .03*math.sin(t*4+seed), .10*t-.34*t*t))
    def strip(a, b, w, m):
        d = (b-a).normalized(); s = d.cross(Vector((r.uniform(-.4, .4), r.uniform(-.4, .4), 1))).normalized()*w; k = len(v); v.extend([a-s, a+s, b+s*.25, b-s*.25]); f.append((k, k+1, k+2, k+3)); mi.append(m)
    for i in range(8): strip(spine(i/8), spine((i+1)/8), .010*(1-i/9), 1)
    n = 15
    for i in range(n):
        t = .12+.86*i/n; base = spine(t); ln = .40*(1-t)**.75+.07
        for side in (-1, 1):
            a = math.radians(r.uniform(42, 62)); d = Vector((math.cos(a), side*math.sin(a), r.uniform(-.28, -.05))); l = ln*r.uniform(.75, 1.15); tip = lambda q: base+d*l*q+Vector((0, 0, -.10*l*q*q)); strip(base, tip(1), .004, 1)
            for k in range(int(16+44*l)):
                q = r.uniform(.05, 1); p = tip(q); u = Vector((r.gauss(0, 1), r.gauss(0, 1), r.gauss(.15, .7))).normalized()+d*.9; strip(p, p+u.normalized()*r.uniform(.035, .06), .0042, 0)
            # a soft ridge of snow along the twig
            if r.random() < .8:
                k = len(v); c = 6; hw = .022+.05*l
                for j in range(c+1):
                    q = .1+.85*j/c; p = tip(q); w = hw*math.sin(math.pi*(j+.35)/(c+.7))*r.uniform(.7, 1.2); s = Vector((-d.y, d.x, 0)).normalized()*w; v.extend([p-s+Vector((0, 0, .004)), p+Vector((0, 0, .016+w*.55)), p+s+Vector((0, 0, .004))])
                for j in range(c):
                    q = k+j*3; f.extend([(q, q+3, q+4, q+1), (q+1, q+4, q+5, q+2)]); mi.extend([2, 2])
    return mesh(f'branch{seed}', v, f, [NEEDLE, BARK, SNOW], mi)
BR = [branch(i) for i in range(5)]

def tree(seed, h):
    """A spruce h metres tall, as a collection of bough instances."""
    r = random.Random(seed); c = bpy.data.collections.new(f'tree{seed}'); tr = .016*h; v = [(tr*(1-z)*math.cos(a), tr*(1-z)*math.sin(a), h*z) for z in (0, .5, .98) for a in [k*math.pi/5 for k in range(10)]]
    c.objects.link(bpy.data.objects.new('trunk', mesh('trunk', v, [(j*10+k, j*10+(k+1) % 10, (j+1)*10+(k+1) % 10, (j+1)*10+k) for j in range(2) for k in range(10)], [BARK])))
    z = .07*h; a = 0; wide = .20*h*r.uniform(.85, 1.15)
    while z < h*.985:
        t = z/h; ln = wide*(1-t)**.85*(.55+.45*min(1, t/.16))+.12
        for _ in range(max(4, int(7*(1-t)+3))):
            a += 2.4+r.uniform(-.35, .35); o = bpy.data.objects.new('b', r.choice(BR)); l = ln*r.uniform(.72, 1.12); o.location = (0, 0, z+r.uniform(-.06, .06)); o.rotation_euler = (r.uniform(-.15, .15), .30-.95*t+r.uniform(-.1, .1), a); o.scale = (l, l*r.uniform(.85, 1.1), l); c.objects.link(o)
        z += .035*h*(1-t)**.6+.07
    return c
TREES = [tree(i, h) for i, h in enumerate((9.5, 11, 8, 12.5, 6.5, 10, 3.2))]

ground = lambda x, y: (.5*math.sin(x*.11+1)+.35*math.sin(y*.17+x*.05)+.12*math.sin(x*.6+y*.4))*min(1, math.hypot(x, y)/14)+max(0, math.hypot(x, y)-22)*.085
n = 170; ext = 150; q = lambda i: math.copysign(abs(i/n*2-1)**1.9, i/n*2-1)*ext
v = [(q(i), q(j), ground(q(i), q(j))+.018*math.sin(q(i)*5.1+q(j)*3.7)) for j in range(n+1) for i in range(n+1)]
col.objects.link(bpy.data.objects.new('ground', mesh('ground', v, [(j*(n+1)+i, j*(n+1)+i+1, (j+1)*(n+1)+i+1, (j+1)*(n+1)+i) for j in range(n) for i in range(n)], [SNOW], smooth=True)))
def put(k, deg, d, s=1.):
    a = math.radians(90+deg); x, y = d*math.cos(a), d*math.sin(a); o = bpy.data.objects.new('t', None); o.instance_type = 'COLLECTION'; o.instance_collection = TREES[k]; o.location = (x, y, ground(x, y)-.12); o.rotation_euler = (R.uniform(-.03, .03), R.uniform(-.03, .03), R.uniform(0, 7)); o.scale = (s,)*3; col.objects.link(o)
# composition: a clearing in the middle that leads the eye back, taller framing trees either side
for k, deg, d in ((0, -31, 13), (6, -21, 10.5), (3, -44, 14), (2, 24, 14.5), (1, 37, 13), (6, 15, 16), (5, 58, 12), (4, -62, 11), (3, 74, 14), (0, -78, 13), (6, 47, 9), (4, 6, 23), (2, -8, 27)): put(k, deg, d)
for d0, d1, count, gap in ((19, 32, 74, 10), (32, 55, 190, 4), (55, 95, 330, 0)):
    for _ in range(count):
        deg = R.uniform(-94, 94)
        if abs(deg) < gap: continue
        put(R.randrange(6), deg, R.uniform(d0, d1), R.uniform(.85, 1.3))
# distant ridges, almost lost in the haze
for dist, hgt, sd in ((135, 20, 1), (148, 34, 5)):
    v = []; m = 260
    for i in range(m+1):
        a = math.pi*i/m; z = hgt*(.62+.22*math.sin(a*3.1+sd)+.11*math.sin(a*7.3+sd*2)+.05*math.sin(a*19+sd))+R.uniform(0, 1.6); v += [(dist*math.cos(a), dist*math.sin(a), -5), (dist*math.cos(a), dist*math.sin(a), z)]
    col.objects.link(bpy.data.objects.new('ridge', mesh('ridge', v, [(2*i, 2*i+2, 2*i+3, 2*i+1) for i in range(m)], [NEEDLE])))

w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True; N = w.node_tree.nodes; L = w.node_tree.links; tc = N.new('ShaderNodeTexCoord'); s = N.new('ShaderNodeSeparateXYZ'); L.new(tc.outputs['Generated'], s.inputs[0]); cr = N.new('ShaderNodeValToRGB'); L.new(s.outputs['Z'], cr.inputs[0]); e = cr.color_ramp.elements
e[0].position = 0; e[0].color = lin('#b9a5b4'); e[1].position = .75; e[1].color = lin('#1c2c5c')
for p, c in ((.07, '#93a0c6'), (.22, '#5f7bb4'), (.45, '#35508c')): x = e.new(p); x.color = lin(c)
L.new(cr.outputs[0], N['Background'].inputs[0]); N['Background'].inputs[1].default_value = 1.55
def lamp(kind, loc, energy, c, **k):
    d = bpy.data.lights.new('l', kind); d.energy = energy; d.color = lin(c)[:3]; [setattr(d, a, b) for a, b in k.items()]; o = bpy.data.objects.new('l', d); o.location = loc; col.objects.link(o); return o
lamp('POINT', (0, 1.2, 1.4), 26, '#ff9d52', shadow_soft_size=.5)      # window glow spilling onto the near snow
c = bpy.data.cameras.new('c'); c.type = 'PANO'; c.panorama_type = 'EQUIRECTANGULAR'; c.latitude_min, c.latitude_max = (math.radians(a) for a in LAT); c.longitude_min, c.longitude_max = -math.pi/2, math.pi/2; c.clip_end = 1000
o = bpy.data.objects.new('c', c); o.location = (0, 0, 1.7+ground(0, 0)); o.rotation_euler = (math.pi/2, 0, 0); col.objects.link(o); sc.camera = o
sc.render.engine = 'CYCLES'; sc.cycles.samples = S; sc.cycles.use_denoising = True; sc.cycles.max_bounces = 3; sc.view_settings.view_transform = 'Standard'; sc.render.resolution_x = W; sc.render.resolution_y = round(W*(LAT[1]-LAT[0])/180); sc.render.film_transparent = False
sc.render.filepath = OUT; bpy.ops.render.render(write_still=True)

# Grade and publish: colder darks, paler snow, so it reads as a bright blue hour from a dim room.
import numpy as np; from PIL import Image
a = np.asarray(Image.open(OUT).convert('RGB')).astype(float)/255; l = a.mean(2, keepdims=True); a = l+(a-l)*.72; a = np.clip((a-.10)*1.62, 0, 1)**.92
if len(sys.argv) < 4: Image.fromarray((a*255).astype('uint8')).save(os.path.dirname(HERE)+'/public/assets/forest.webp', quality=86, method=6)
