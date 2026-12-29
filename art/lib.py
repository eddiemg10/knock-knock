"""Shared Blender (bpy) helpers for the Knock Knock rooms. Metres, Z up, floor at z=0, room centred on origin.
Build a scene, tag objects, then finish(): lightmap UVs, one baked lightmap per light group, GLB export."""
import bpy, bmesh, math, os, sys, json, subprocess, time
from mathutils import Vector, Matrix, Euler
HERE = os.path.dirname(os.path.abspath(__file__)); RAW = HERE + '/.cache/raw/'; OUT = HERE + '/.cache/out/'
PUB = os.path.dirname(HERE) + '/public/assets/'
os.makedirs(OUT, exist_ok=True)
_mats = {}

def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True); _mats.clear()
    s = bpy.context.scene; s.render.engine = 'CYCLES'; w = bpy.data.worlds.new('w'); s.world = w; w.color = (0, 0, 0)
    s.view_settings.view_transform = 'AgX'; return s

def srgb(h):
    h = h.lstrip('#'); c = [int(h[i:i+2], 16)/255 for i in (0, 2, 4)]
    return tuple(x/12.92 if x <= .04045 else ((x+.055)/1.055)**2.4 for x in c) + (1.,)

def mat(name, color='#888888', rough=.6, metal=0., emit=None, strength=0., alpha=1., coat=0.):
    """Plain PBR material. Colours are sRGB hex. emit is a hex colour."""
    if name in _mats: return _mats[name]
    m = bpy.data.materials.new(name); m.use_nodes = True; b = m.node_tree.nodes['Principled BSDF']; i = b.inputs
    i['Base Color'].default_value = srgb(color); i['Roughness'].default_value = rough; i['Metallic'].default_value = metal
    if emit: i['Emission Color'].default_value = srgb(emit); i['Emission Strength'].default_value = strength
    if coat: i['Coat Weight'].default_value = coat
    if alpha < 1: i['Alpha'].default_value = alpha; m.surface_render_method = 'BLENDED'
    _mats[name] = m; return m

def tex(asset, tile=1., tint=None, rough=None, name=None):
    """Material from a CC0 tile, e.g. tex('floor.oak'). tile = metres per repeat. tint multiplies colour (hex)."""
    name = name or f'{asset}@{tile}{tint or ""}'
    if name in _mats: return _mats[name]
    before = set(bpy.data.objects); bpy.ops.import_scene.gltf(filepath=RAW + asset + '.glb')
    new = [o for o in bpy.data.objects if o not in before]
    m = next(o for o in new if o.type == 'MESH').data.materials[0].copy(); m.name = name
    for o in new: bpy.data.objects.remove(o, do_unlink=True)
    b = next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
    if tint and b.inputs['Base Color'].links:   # MULTIPLY mix is exported as baseColorFactor
        l = b.inputs['Base Color'].links[0]; src = l.from_socket; mx = m.node_tree.nodes.new('ShaderNodeMix')
        mx.data_type = 'RGBA'; mx.blend_type = 'MULTIPLY'; mx.inputs['Factor'].default_value = 1
        m.node_tree.links.new(src, mx.inputs[6]); mx.inputs[7].default_value = srgb(tint)
        m.node_tree.links.new(mx.outputs[2], b.inputs['Base Color'])
    if rough is not None:
        for l in list(b.inputs['Roughness'].links): m.node_tree.links.remove(l)
        b.inputs['Roughness'].default_value = rough
    m['tile'] = tile; _mats[name] = m; return m

def image_mat(name, path, rough=.7, emit=0.):
    """Material from an image file (labels, notes, window backdrop). emit>0 makes it glow."""
    if name in _mats: return _mats[name]
    m = mat(name, '#ffffff', rough); nt = m.node_tree; t = nt.nodes.new('ShaderNodeTexImage'); t.image = bpy.data.images.load(path)
    b = nt.nodes['Principled BSDF']; nt.links.new(t.outputs['Color'], b.inputs['Base Color'])
    if emit: nt.links.new(t.outputs['Color'], b.inputs['Emission Color']); b.inputs['Emission Strength'].default_value = emit
    m['keepuv'] = 1; return m

def boxuv(o):
    """World-scale box projection into UV0, so tiled textures never stretch."""
    me = o.data; uv = me.uv_layers.get('UVMap') or me.uv_layers.new(name='UVMap'); mw = o.matrix_world; n3 = mw.to_3x3()
    for p in me.polygons:
        m = me.materials[p.material_index] if me.materials else None
        if m and m.get('keepuv'): continue
        t = (m.get('tile', 1.) if m else 1.); n = n3 @ p.normal; a = max(range(3), key=lambda k: abs(n[k]))
        for li in p.loop_indices:
            v = mw @ me.vertices[me.loops[li].vertex_index].co
            uv.data[li].uv = ((v.y, v.z) if a == 0 else (v.x, v.z) if a == 1 else (v.x, v.y))
            uv.data[li].uv = (uv.data[li].uv[0]/t, uv.data[li].uv[1]/t)

def _add(name, me, m, loc=(0, 0, 0), rot=(0, 0, 0), smooth=False):
    o = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(o); o.location = loc; o.rotation_euler = rot
    if m: me.materials.append(m)
    if smooth: me.shade_smooth()
    bpy.context.view_layer.update(); return o

def box(name, size, loc, m, bevel=.004, rot=(0, 0, 0), seg=2, grain=None):
    """Bevelled box; loc is the CENTRE. bevel in metres; keep real edges soft, never razor sharp.
    grain='x'|'y'|'z' rotates the wood UVs so the grain (texture U) runs along that axis."""
    bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1); bmesh.ops.scale(bm, vec=size, verts=bm.verts)
    b = min(bevel, min(size)*.45)
    if b > 0: bmesh.ops.bevel(bm, geom=bm.edges[:], offset=b, segments=seg, profile=.5, affect='EDGES')
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free(); o = _add(name, me, m, loc, rot); boxuv(o)
    if grain:
        ax = 'xyz'.index(grain)
        uv = me.uv_layers['UVMap'].data; n3 = o.matrix_world.to_3x3()
        for p in me.polygons:
            n = n3 @ p.normal; a = max(range(3), key=lambda k: abs(n[k])); u_ax = 1 if a == 0 else 0
            if u_ax != ax and a != ax:
                for li in p.loop_indices: u, v = uv[li].uv; uv[li].uv = (v, u)
    if b > 0: _wn(o)
    return o

def _wn(o):
    o.data.shade_smooth(); w = o.modifiers.new('wn', 'WEIGHTED_NORMAL'); w.keep_sharp = False; w.weight = 100

def lathe(name, profile, loc, m, seg=32, rot=(0, 0, 0)):
    """Surface of revolution around local Z. profile = [(radius, z), ...] bottom to top. Knobs, lamps, jars, kettles."""
    bm = bmesh.new(); rings = []
    for r, z in profile:
        rings.append([bm.verts.new((r*math.cos(2*math.pi*k/seg), r*math.sin(2*math.pi*k/seg), z)) for k in range(seg)] if r > 1e-6 else [bm.verts.new((0, 0, z))])
    for a, b in zip(rings, rings[1:]):
        for k in range(seg):
            q = [a[k % len(a)], a[(k+1) % len(a)], b[(k+1) % len(b)], b[k % len(b)]]; q = list(dict.fromkeys(q))
            if len(q) > 2: bm.faces.new(q)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces); me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    me.shade_smooth(); me.set_sharp_from_angle(angle=math.radians(40)); o = _add(name, me, m, loc, rot); boxuv(o); return o

def cyl(name, r, h, loc, m, seg=32, rot=(0, 0, 0), bevel=.002):
    b = min(bevel, r*.4, h*.4); return lathe(name, [(0, -h/2), (r-b, -h/2), (r, -h/2+b), (r, h/2-b), (r-b, h/2), (0, h/2)], loc, m, seg, rot)

def tube(name, pts, r, m, res=8, cyclic=False):
    """Round pipe, wire or handle through points."""
    c = bpy.data.curves.new(name, 'CURVE'); c.dimensions = '3D'; c.bevel_depth = r; c.bevel_resolution = max(1, res//4); c.resolution_u = 6; c.use_fill_caps = True
    s = c.splines.new('BEZIER'); s.bezier_points.add(len(pts)-1); s.use_cyclic_u = cyclic
    for p, q in zip(s.bezier_points, pts): p.co = q; p.handle_left_type = p.handle_right_type = 'AUTO'
    t = bpy.data.objects.new(name, c); bpy.context.scene.collection.objects.link(t); bpy.context.view_layer.update()
    me = bpy.data.meshes.new_from_object(t.evaluated_get(bpy.context.evaluated_depsgraph_get())); bpy.data.objects.remove(t)
    o = _add(name, me, m, smooth=True); boxuv(o); return o

def plane(name, w, h, loc, m, rot=(0, 0, 0)):
    """Flat w x h quad in local XY with a 0..1 UV: labels, notes, pictures, backdrops. Faces +Z before rotation."""
    me = bpy.data.meshes.new(name); me.from_pydata([(-w/2, -h/2, 0), (w/2, -h/2, 0), (w/2, h/2, 0), (-w/2, h/2, 0)], [], [(0, 1, 2, 3)])
    uv = me.uv_layers.new(name='UVMap')
    for l, c in zip(uv.data, [(0, 0), (1, 0), (1, 1), (0, 1)]): l.uv = c
    return _add(name, me, m, loc, rot)

def prop(asset, loc, rotz=0., scale=1., name=None):
    """Drop in a CC0 model, origin at its floor centre; seats face +Y (their backs are at -Y) at rotz=0. Returns one joined mesh."""
    before = set(bpy.data.objects); bpy.ops.import_scene.gltf(filepath=RAW + asset + '.glb'); new = [o for o in bpy.data.objects if o not in before]
    ms = [o for o in new if o.type == 'MESH']
    for o in ms:
        w = o.matrix_world.copy(); o.parent = None; o.data = o.data.copy(); o.data.transform(w); o.matrix_world = Matrix()
        if o.data.uv_layers: o.data.uv_layers[0].name = 'UVMap'
    for o in new:
        if o.type != 'MESH': bpy.data.objects.remove(o, do_unlink=True)
    o = join(ms, name or asset); o.location = loc; o.rotation_mode = 'XYZ'; o.rotation_euler = (0, 0, rotz); o.scale = (scale,)*3
    bpy.context.view_layer.update(); return o

def join(objs, name):
    objs = [o for o in objs if o]; apply(objs)
    if len(objs) > 1:
        with bpy.context.temp_override(active_object=objs[0], selected_editable_objects=objs, selected_objects=objs): bpy.ops.object.join()
    objs[0].name = name; return objs[0]

def apply(objs):
    dg = bpy.context.evaluated_depsgraph_get()
    for o in objs:
        if o.modifiers:
            me = bpy.data.meshes.new_from_object(o.evaluated_get(dg)); o.modifiers.clear(); o.data = me

def set_origin(o, p):
    """Move an object's pivot to world point p (hinges, switch levers) without moving the mesh. Leaves rotation at zero."""
    apply([o]); o.data.transform(Matrix.Translation(-Vector(p)) @ o.matrix_world); o.matrix_world = Matrix.Translation(p); bpy.context.view_layer.update()

def dyn(o, **props):
    """Keep this object separate and named in the GLB because the game moves, hides or clicks it. props go to userData."""
    o['dyn'] = 1
    for k, v in props.items(): o[k] = v
    return o

def nolm(o): o['nolm'] = 1; return o      # glass, foliage, glowing parts, flames: not lightmapped

def light(name, group, kind, loc, energy, color='#ffffff', size=.1, rot=(0, 0, 0), size_y=None):
    """A light that is only baked, into the lightmap of `group`. kind POINT|SPOT|AREA|SUN; energy in watts."""
    d = bpy.data.lights.new(name, kind); d.energy = energy; d.color = srgb(color)[:3]
    if kind == 'AREA':
        d.size = size
        if size_y: d.shape = 'RECTANGLE'; d.size_y = size_y
    elif kind != 'SUN': d.shadow_soft_size = size
    o = bpy.data.objects.new(name, d); bpy.context.scene.collection.objects.link(o); o.location = loc; o.rotation_euler = rot; o['group'] = group; return o

def camera(loc, target, fov=70):
    s = bpy.context.scene; c = bpy.data.objects.get('cam') or bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
    if c.name not in s.collection.objects: s.collection.objects.link(c)
    c.location = loc; c.rotation_euler = (Vector(target)-Vector(loc)).to_track_quat('-Z', 'Y').to_euler(); c.data.angle = math.radians(fov); c.data.clip_start = .02; s.camera = c

def preview(path, loc, target, groups=None, fov=70, res=(960, 540), samples=48, exposure=0):
    """Cycles still with only the given light groups on (None = all)."""
    s = bpy.context.scene; camera(loc, target, fov); s.cycles.samples = samples; s.cycles.use_denoising = True
    s.render.resolution_x, s.render.resolution_y = res; s.view_settings.exposure = exposure
    for o in s.objects:
        if o.type == 'LIGHT': o.hide_render = groups is not None and o['group'] not in groups
    s.render.filepath = path; bpy.ops.render.render(write_still=True)

def finish(room, groups, size=1024, samples=64, meta=None, bake=True):
    """Join static meshes, pack one lightmap atlas (UV1), bake one map per group, export public/assets/<room>.glb + <room>.json"""
    s = bpy.context.scene; t0 = time.time(); ms = [o for o in s.objects if o.type == 'MESH']; apply(ms)
    for o in ms:
        o.data = o.data.copy() if o.data.users > 1 else o.data
        if not o.data.uv_layers.get('UVMap'): o.data.uv_layers.new(name='UVMap')
        for u in [u.name for u in o.data.uv_layers if u.name != 'UVMap']: o.data.uv_layers.remove(o.data.uv_layers[u])
    st = [o for o in ms if not o.get('dyn')]; lm = [o for o in st if not o.get('nolm')]; nl = [o for o in st if o.get('nolm')]
    objs = [o for o in ms if o.get('dyn') and not o.get('nolm')]
    if lm: a = join(lm, 'static'); objs.append(a)
    if nl: join(nl, 'static_nolm')
    for o in objs:
        o.data.uv_layers.new(name='LM'); o.data.uv_layers.active = o.data.uv_layers['LM']
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs: o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(66), island_margin=0., scale_to_bounds=False)
    bpy.ops.uv.select_all(action='SELECT'); bpy.ops.uv.average_islands_scale()
    bpy.ops.uv.pack_islands(margin_method='FRACTION', margin=1.5/size, rotate=True, shape_method='AABB')
    bpy.ops.object.mode_set(mode='OBJECT'); print('uv', round(time.time()-t0)); info = {'groups': {}, **(meta or {})}
    if bake:
        s.cycles.samples = samples; s.cycles.max_bounces = 6; s.cycles.sample_clamp_indirect = 4; s.render.bake.margin = 6
        s.render.bake.use_pass_direct = s.render.bake.use_pass_indirect = True; s.render.bake.use_pass_color = False
        img = bpy.data.images.new('lm', size, size, float_buffer=True, alpha=False); added = []
        for m in {m for o in objs for m in o.data.materials if m}:
            n = m.node_tree.nodes.new('ShaderNodeTexImage'); n.image = img; m.node_tree.nodes.active = n; added.append((m, n))
        emis = [(b, b.inputs['Emission Strength'].default_value) for m in bpy.data.materials if m.use_nodes for b in m.node_tree.nodes if b.type == 'BSDF_PRINCIPLED']
        import numpy as np; from PIL import Image
        for g in groups:
            t = time.time()
            for o in s.objects:
                if o.type == 'LIGHT': o.hide_render = o['group'] != g
            for b, e in emis: b.inputs['Emission Strength'].default_value = 0      # glow is drawn at runtime, light comes from light()
            for o in objs: o.select_set(True)
            img.pixels.foreach_set(np.zeros(size*size*4, 'f')); bpy.ops.object.bake(type='DIFFUSE', margin=6)
            px = np.empty(size*size*4, 'f'); img.pixels.foreach_get(px); px = _denoise(px.reshape(size, size, 4)[::-1, :, :3])
            gain = float(np.percentile(px.max(axis=2), 99.7)) or 1.; enc = np.sqrt(np.clip(px/gain, 0, 1))
            Image.fromarray((enc*255+.5).astype('uint8')).save(f'{PUB}{room}.{g}.webp', quality=90, method=6)
            info['groups'][g] = {'map': f'{room}.{g}.webp', 'gain': gain}; print('baked', g, round(time.time()-t), 's gain', round(gain, 3))
        for b, e in emis: b.inputs['Emission Strength'].default_value = e
        for m, n in added: m.node_tree.nodes.remove(n)
    for o in [o for o in s.objects if o.type in ('LIGHT', 'CAMERA')]: bpy.data.objects.remove(o, do_unlink=True)
    os.makedirs(PUB, exist_ok=True); raw = f'{OUT}{room}.glb'
    bpy.ops.export_scene.gltf(filepath=raw, export_extras=True, export_yup=True, export_apply=True, export_animations=False)
    subprocess.run(['node', HERE+'/optimize.mjs', raw, f'{PUB}{room}.glb'], check=True)
    if not bake and os.path.exists(f'{PUB}{room}.json'): info = {**json.load(open(f'{PUB}{room}.json')), **(meta or {})}
    json.dump(info, open(f'{PUB}{room}.json', 'w'), indent=1); print('done', round(time.time()-t0), 's')

def _denoise(px):
    """Edge-aware denoise of a lightmap with Blender's OpenImageDenoise through the compositor is fragile headless; use a small joint median."""
    import numpy as np
    s = np.stack([np.roll(np.roll(px, dy, 0), dx, 1) for dy in (-1, 0, 1) for dx in (-1, 0, 1)]); lum = s.sum(-1); c = px.sum(-1)
    med = np.median(s, axis=0); fire = c > 3*(med.sum(-1)+1e-4); w = np.exp(-np.abs(lum-c)/(.12*c+.02))[..., None]
    out = (s*w).sum(0)/w.sum(0); out[fire] = med[fire]; return out
