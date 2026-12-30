import * as THREE from 'three';
import type { GameState } from '../core/types';

/**
 * The room photographs itself, and everything shiny reflects that photograph. Six sides and then a blurring
 * step: taken in one go that was a visible stutter after every action, so it takes one step per frame.
 */
export function createReflections(renderer: THREE.WebGLRenderer, scene: THREE.Scene, at: THREE.Vector3) {
  const cube = new THREE.WebGLCubeRenderTarget(128, { type: THREE.HalfFloatType, generateMipmaps: false });
  const eye = new THREE.CubeCamera(0.05, 20, cube);
  eye.position.copy(at);
  const pmrem = new THREE.PMREMGenerator(renderer);
  let environment: ReturnType<typeof pmrem.fromCubemap> | null = null;
  /** The next side to take, or 6 for the blurring. */
  let step: number | null = null;

  const untoned = (run: () => void) => {
    const mapping = renderer.toneMapping;
    renderer.toneMapping = THREE.NoToneMapping;
    run();
    renderer.toneMapping = mapping;
  };
  const develop = () => {
    environment = pmrem.fromCubemap(cube.texture, environment);
    scene.environment = environment.texture;
    scene.environmentIntensity = 1.6;
  };
  return {
    /** All of it now, behind the loading screen. */
    take() {
      untoned(() => {
        if (!environment) {
          // Start from a dark photograph, not from none: every shader would have to be built twice.
          eye.update(renderer, new THREE.Scene());
          develop();
        }
        eye.update(renderer, scene);
        develop();
      });
      step = null;
    },
    /** Begin a new one, unless one is being taken. */
    begin() {
      step ??= 0;
    },
    /** Once per frame. */
    update() {
      if (step === null) return;
      const side = step++;
      untoned(() => {
        if (side === 6) {
          develop();
          step = null;
          return;
        }
        renderer.setRenderTarget(cube, side);
        renderer.render(scene, eye.children[side] as THREE.PerspectiveCamera);
        renderer.setRenderTarget(null);
      });
    },
    dispose() {
      environment?.dispose();
      pmrem.dispose();
      cube.dispose();
    },
  };
}

/** The yes and no of a game: what is on, open, solved or burning. Only that changes how a room is lit, not a scoop more or a hint. */
export const lighting = ({ hints: _, ...state }: GameState) =>
  JSON.stringify(state, (key, value: unknown) => {
    if (key === 'flames') return (value as unknown[]).length;
    if (Array.isArray(value)) return value.filter((v) => typeof v === 'boolean');
    return key === 'puzzle' || (value !== null && typeof value !== 'object' && typeof value !== 'boolean') ? undefined : value;
  });
