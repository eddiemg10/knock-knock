import * as THREE from 'three';

/**
 * What can be used catches the light, every time it is pointed at: a warm wash over the thing and a
 * faint edge around it. Nothing has to be registered. The touch box of a target finds the
 * meshes inside it; where a thing is baked into something larger, only the part in the box warms.
 */
const vertex = /* glsl */ `
  uniform vec3 middle;
  uniform vec3 grow;
  varying vec3 vNormal;
  varying vec3 vView;
  varying vec3 vWorld;
  void main() {
    vec4 world = modelMatrix * vec4(middle + (position - middle) * grow, 1.0);
    vec4 view = viewMatrix * world;
    vWorld = world.xyz;
    vView = -view.xyz;
    vNormal = normalMatrix * normal;
    gl_Position = projectionMatrix * view;
  }`;
const fragment = /* glsl */ `
  uniform vec3 colour;
  uniform float level;
  uniform float rim;
  uniform vec3 boxAt;
  uniform vec3 boxHalf;
  varying vec3 vNormal;
  varying vec3 vView;
  varying vec3 vWorld;
  void main() {
    float edge = rim * pow(max(0.0, 1.0 - abs(dot(normalize(vNormal), normalize(vView)))), 2.0);
    vec3 inside = smoothstep(vec3(0.0), max(boxHalf * 0.35, vec3(0.004)), boxHalf - abs(vWorld - boxAt));
    gl_FragColor = vec4(colour * (1.0 + edge) * level * inside.x * inside.y * inside.z, 1.0);
  }`;

const AMBER = new THREE.Color(0xffa040);
const EDGE = new THREE.Color(0xffc070);
/** Soft on purpose: firelight catching the thing, not a highlight. The wash multiplies, so a thing keeps its own colour. */
const WASH = 0.42;
/** Shells around the thing, each wider and fainter: how far out at a metre away, and how bright. */
const SHELLS = [[0.0013, 0.06], [0.0026, 0.032], [0.0042, 0.016], [0.006, 0.007]] as const;
const everywhere = new THREE.Vector3(1e4, 1e4, 1e4);

/** Only the player's camera sees this layer. In the picture the room takes of itself for its reflections, a glow would darken everything. */
export const GLOW = 3;

interface Layer {
  mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  material: THREE.ShaderMaterial;
  strength: number;
  /** How far the edge stands out, in metres at one metre away. 0 for the wash. */
  out: number;
  size: THREE.Vector3;
}
interface Lit {
  layers: Layer[];
  level: number;
  to: number;
}

const visible = (o: THREE.Object3D | null): boolean => !o || (o.visible && visible(o.parent));

export function createHighlight(scene: THREE.Scene) {
  const lit = new Map<THREE.Mesh, Lit>();
  /** Layers that have done their work, to use again. A new material each time meant building the shader again each time. */
  const spare: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>[] = [];
  const blank = () => {
    const material = new THREE.ShaderMaterial({
      vertexShader: vertex,
      fragmentShader: fragment,
      uniforms: {
        colour: { value: new THREE.Color() },
        level: { value: 0 },
        rim: { value: 0 },
        middle: { value: new THREE.Vector3() },
        grow: { value: new THREE.Vector3(1, 1, 1) },
        boxAt: { value: new THREE.Vector3() },
        boxHalf: { value: new THREE.Vector3() },
      },
      transparent: true,
      blending: THREE.CustomBlending,
      blendDst: THREE.OneFactor,
      depthWrite: false,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
      // Every point is lit once: the wash marks where the thing is, and each shell only draws around what came before.
      stencilWrite: true,
      stencilRef: 1,
      stencilFunc: THREE.NotEqualStencilFunc,
      stencilZPass: THREE.ReplaceStencilOp,
    });
    const mesh = new THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>(new THREE.BufferGeometry(), material);
    mesh.userData.highlight = true;
    mesh.layers.set(GLOW);
    mesh.raycast = () => undefined;
    return mesh;
  };
  // Never used, only there so that the shader is built with all the others while the room loads, and stays.
  const first = blank();
  first.geometry = new THREE.PlaneGeometry(); // with normals, as everything it will light
  first.visible = false;
  scene.add(first);

  const layer = (over: THREE.Mesh, strength: number, out: number, clip: THREE.Box3 | null): Layer => {
    over.geometry.boundingBox ?? over.geometry.computeBoundingBox();
    const bounds = over.geometry.boundingBox!;
    const mesh = spare.pop() ?? blank();
    const { material } = mesh;
    const { uniforms } = material;
    uniforms.colour!.value.copy(out ? EDGE : AMBER);
    uniforms.level!.value = 0;
    uniforms.rim!.value = out ? 0 : 1.2;
    bounds.getCenter(uniforms.middle!.value);
    uniforms.grow!.value.set(1, 1, 1);
    uniforms.boxHalf!.value.copy(everywhere);
    if (clip) {
      clip.getCenter(uniforms.boxAt!.value);
      clip.getSize(uniforms.boxHalf!.value).multiplyScalar(0.5);
    } else uniforms.boxAt!.value.set(0, 0, 0);
    material.blendSrc = out ? THREE.OneFactor : THREE.DstColorFactor;
    mesh.geometry = over.geometry;
    mesh.renderOrder = 900 + out * 1000;
    over.add(mesh);
    return { mesh, material, strength, out, size: bounds.getSize(new THREE.Vector3()) };
  };

  /** The meshes that make up the thing in this touch box. */
  const inside = (hit: THREE.Mesh) => {
    hit.updateWorldMatrix(true, false);
    const box = new THREE.Box3().setFromObject(hit);
    const roomy = box.clone().expandByScalar(0.018);
    const most = box.getSize(new THREE.Vector3()).multiplyScalar(1.4).addScalar(0.02);
    const whole: THREE.Mesh[] = [];
    const partly: THREE.Mesh[] = [];
    scene.traverse((o) => {
      if (!(o instanceof THREE.Mesh) || o.userData.highlight || !visible(o)) return;
      const material = (Array.isArray(o.material) ? o.material[0] : o.material) as THREE.Material;
      if (material.transparent) return;
      const bounds = new THREE.Box3().setFromObject(o);
      if (!bounds.intersectsBox(box)) return;
      const size = bounds.getSize(new THREE.Vector3());
      const fits = roomy.containsPoint(bounds.getCenter(new THREE.Vector3())) && size.x <= most.x && size.y <= most.y && size.z <= most.z;
      (fits ? whole : partly).push(o);
    });
    return whole.length ? { meshes: whole, clip: null } : { meshes: partly, clip: box };
  };

  const snuff = (hit: THREE.Mesh, it: Lit) => {
    for (const { mesh } of it.layers) {
      mesh.removeFromParent();
      spare.push(mesh);
    }
    lit.delete(hit);
  };

  return {
    /** Warm the things behind these touch boxes, and let every other one cool. */
    show(hits: readonly (THREE.Mesh | null)[]) {
      for (const [hit, it] of lit) it.to = hits.includes(hit) ? 1 : 0;
      for (const hit of hits) {
        if (!hit || lit.has(hit)) continue;
        const { meshes, clip } = inside(hit);
        const layers = meshes.flatMap((mesh) => (clip ? [layer(mesh, WASH, 0, clip)] : [layer(mesh, WASH, 0, null), ...SHELLS.map(([out, strength]) => layer(mesh, strength, out, null))]));
        lit.set(hit, { layers, level: 0, to: 1 });
      }
    },
    update(dt: number, camera: THREE.Camera) {
      const at = new THREE.Vector3();
      const scale = new THREE.Vector3();
      for (const [hit, it] of lit) {
        it.level = THREE.MathUtils.damp(it.level, it.to, it.to ? 9 : 5, dt);
        if (!it.to && it.level < 0.01) {
          snuff(hit, it);
          continue;
        }
        for (const { mesh, material, strength, out, size } of it.layers) {
          material.uniforms.level!.value = strength * it.level;
          if (!out) continue;
          mesh.getWorldPosition(at);
          mesh.getWorldScale(scale);
          const by = out * Math.max(0.35, at.distanceTo(camera.position));
          const grow = (length: number, k: number) => (length * k > 1e-5 ? 1 + (2 * by) / (length * k) : 1);
          (material.uniforms.grow!.value as THREE.Vector3).set(grow(size.x, scale.x), grow(size.y, scale.y), grow(size.z, scale.z));
        }
      }
    },
    /** Which of them are warm now, for the browser checks. */
    count: () => [...lit.values()].map((it) => it.layers.length),
    dispose() {
      for (const [hit, it] of lit) snuff(hit, it);
      for (const { material } of [first, ...spare]) material.dispose();
    },
  };
}
