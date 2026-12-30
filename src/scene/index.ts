import { adminParam } from '../admin';
import type { CreateScene } from './api';
import { createCabinScene } from './cabin';
import { createDebugScene } from './debug';

/** `?text` keeps the plain text version, which the network tests drive. Asked each time, because the password can come after the page has loaded. */
export const createScene: CreateScene = (...args) => (adminParam('text') !== null ? createDebugScene : createCabinScene)(...args);
