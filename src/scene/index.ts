import type { CreateScene } from './api';
import { createDebugScene } from './debug';

/** The design team swaps the real 3D scene in here. */
export const createScene: CreateScene = createDebugScene;
