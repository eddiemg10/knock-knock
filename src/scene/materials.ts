import * as THREE from 'three';

/** Up to four baked light groups per room. Weights are live, so a lamp is a uniform, not a new bake. */
export interface LightRig {
  weights: THREE.Vector3[];
  readonly gains: number[];
  readonly maps: THREE.Texture[];
}

const MAX = 4;

/**
 * Lights a material from the sum of the room's lightmaps (UV set 1). Baked light replaces the
 * environment's diffuse part; reflections stay, dimmed where the bake says it is dark.
 */
export function useLightmaps(material: THREE.MeshStandardMaterial, rig: LightRig) {
  const count = Math.min(MAX, rig.maps.length);
  material.lightMap = rig.maps[0]!; // switches on three's own lightmap UV plumbing
  material.onBeforeCompile = (shader) => {
    shader.uniforms.lmWeight = { value: rig.weights };
    shader.uniforms.lmGain = { value: rig.gains };
    rig.maps.forEach((map, i) => (shader.uniforms[`lm${i}`] = { value: map }));
    const range = Array.from({ length: count }, (_, i) => i);
    shader.fragmentShader = shader.fragmentShader
      .replace(
        'void main() {',
        `uniform vec3 lmWeight[${count}];\nuniform float lmGain[${count}];\n${range.map((i) => `uniform sampler2D lm${i};`).join('\n')}\nvoid main() {`,
      )
      .replace(
        '#include <lights_fragment_maps>',
        `vec3 baked = vec3(0.);
        ${range.map((i) => `{ vec3 t = texture2D(lm${i}, vLightMapUv).rgb; baked += t * t * lmGain[${i}] * lmWeight[${i}]; }`).join('\n')}
        irradiance += baked * PI;
        #if defined(USE_ENVMAP) && defined(RE_IndirectSpecular)
          float lit = clamp(dot(baked, vec3(.33)) * 9. + .3, 0., 1.);
          radiance += getIBLRadiance(geometryViewDir, geometryNormal, material.roughness) * lit;
          #ifdef USE_CLEARCOAT
            clearcoatRadiance += getIBLRadiance(geometryViewDir, geometryClearcoatNormal, material.clearcoatRoughness) * lit;
          #endif
        #endif`,
      );
  };
  material.customProgramCacheKey = () => `baked${count}`;
}

const NOISE = `float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5);}
float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}`;

/** An animated flame on a card that always turns to face the player. Origin at the bottom centre. */
export function makeFlame(width: number, height: number, time: { value: number }, seed: number): THREE.Mesh {
  const geometry = new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0);
  const material = new THREE.ShaderMaterial({
    uniforms: { time, seed: { value: seed }, size: { value: new THREE.Vector2(width, height) } },
    vertexShader: `uniform vec2 size; varying vec2 vUv;
      void main(){ vUv=uv; vec3 c=(modelMatrix*vec4(0,0,0,1)).xyz; vec3 d=cameraPosition-c; vec3 r=normalize(vec3(d.z,0.,-d.x));
      gl_Position=projectionMatrix*viewMatrix*vec4(c+r*position.x*size.x+vec3(0.,position.y*size.y,0.),1.); }`,
    fragmentShader: `uniform float time,seed; varying vec2 vUv; ${NOISE}
      void main(){ vec2 p=vec2(vUv.x*2.-1.,vUv.y); float t=time*1.7+seed*9.;
      float w=(n(vec2(p.x*2.+seed*7.,p.y*3.-t))-.5)*.9*p.y+(n(vec2(p.x*5.,p.y*7.-t*2.))-.5)*.35*p.y; float x=abs(p.x+w);
      float edge=(1.-p.y)*sqrt(clamp(p.y*5.+.12,0.,1.))*.72; float a=smoothstep(edge,edge*.25,x)*smoothstep(1.,.55,p.y);
      vec3 c=mix(vec3(1.,.22,.03),vec3(1.,.72,.28),smoothstep(edge*.9,0.,x)*(1.-p.y*.6)); gl_FragColor=vec4(c*a*3.2,a); }`,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  return mesh;
}
