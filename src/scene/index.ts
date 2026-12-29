import type { CreateScene } from './api';
import { createCabinScene } from './cabin';
import { createDebugScene } from './debug';

/** `?text` keeps the plain text version, which the network tests drive. */
const plain = new URLSearchParams(location.search).has('text');
export const createScene: CreateScene = plain ? createDebugScene : createCabinScene;
