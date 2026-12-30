import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';

/** What the addon keeps to itself. Checked against three 0.188. */
interface Insides {
  _fsQuad: FullScreenQuad;
  highPassUniforms: Record<string, THREE.IUniform>;
  materialHighPassFilter: THREE.Material;
  renderTargetBright: THREE.WebGLRenderTarget;
  separableBlurMaterials: THREE.ShaderMaterial[];
  renderTargetsHorizontal: THREE.WebGLRenderTarget[];
  renderTargetsVertical: THREE.WebGLRenderTarget[];
  compositeMaterial: THREE.ShaderMaterial;
  nMips: number;
}
const ACROSS = new THREE.Vector2(1, 0);
const DOWN = new THREE.Vector2(0, 1);

/**
 * The room, softened where it is very bright, then toned for the screen. The same picture as three's own
 * chain of passes, except that the soft light is added while toning. Adding it to the room's own buffer
 * meant drawing and resolving every one of its samples a second time.
 */
export function createPicture(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera) {
  // Nothing reads the depth or stencil afterwards, and on Windows copying them out is slow.
  const target = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4, stencilBuffer: true, resolveDepthBuffer: false, resolveStencilBuffer: false });
  const bloom = new UnrealBloomPass(new THREE.Vector2(4, 4), 0.1, 0.4, 2);
  const inside = bloom as unknown as Insides;
  const output = new OutputPass();
  const { material } = output;
  material.uniforms.tBloom = { value: inside.renderTargetsHorizontal[0]!.texture };
  material.fragmentShader = material.fragmentShader
    .replace('uniform sampler2D tDiffuse;', 'uniform sampler2D tDiffuse;\nuniform sampler2D tBloom;')
    .replace('gl_FragColor = texture2D( tDiffuse, vUv );', 'gl_FragColor = texture2D( tDiffuse, vUv ) + texture2D( tBloom, vUv );');
  output.renderToScreen = true;
  const quad = inside._fsQuad;
  const clear = new THREE.Color();
  const draw = (what: THREE.Material, to: THREE.WebGLRenderTarget) => {
    quad.material = what;
    renderer.setRenderTarget(to);
    renderer.clear();
    quad.render(renderer);
  };
  const soften = () => {
    renderer.getClearColor(clear);
    const alpha = renderer.getClearAlpha();
    const { autoClear } = renderer;
    renderer.autoClear = false;
    renderer.setClearColor(0x000000, 0);
    inside.highPassUniforms.tDiffuse!.value = target.texture;
    inside.highPassUniforms.luminosityThreshold!.value = bloom.threshold;
    draw(inside.materialHighPassFilter, inside.renderTargetBright);
    let from = inside.renderTargetBright;
    for (let i = 0; i < inside.nMips; i++) {
      const blur = inside.separableBlurMaterials[i]!;
      const across = inside.renderTargetsHorizontal[i]!;
      const down = inside.renderTargetsVertical[i]!;
      blur.uniforms.colorTexture!.value = from.texture;
      blur.uniforms.direction!.value = ACROSS;
      draw(blur, across);
      blur.uniforms.colorTexture!.value = across.texture;
      blur.uniforms.direction!.value = DOWN;
      draw(blur, down);
      from = down;
    }
    const { uniforms } = inside.compositeMaterial;
    uniforms.bloomStrength!.value = bloom.strength;
    uniforms.bloomRadius!.value = bloom.radius;
    uniforms.bloomTintColors!.value = bloom.bloomTintColors;
    draw(inside.compositeMaterial, inside.renderTargetsHorizontal[0]!);
    renderer.setClearColor(clear, alpha);
    renderer.autoClear = autoClear;
  };
  return {
    /** Where the room itself is drawn, for preparing shaders. */
    target,
    setSize(width: number, height: number) {
      target.setSize(width, height);
      bloom.setSize(width, height);
    },
    render() {
      renderer.setRenderTarget(target);
      renderer.render(scene, camera);
      soften();
      output.render(renderer, target, target, 0, false);
    },
    dispose() {
      bloom.dispose();
      output.dispose();
      target.dispose();
    },
  };
}
