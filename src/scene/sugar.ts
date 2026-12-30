import * as THREE from 'three';
import type { GameState, Intent, Role, SugarState } from '../core/types';
import { SHEETS } from '../puzzles/sugar';
import type { CabinAudio } from './audio';
import { HAND, paper } from './ink';
import { flat } from './level';
import type { LampLight } from './materials';
import { cakeFromAbove, cakePage, paint, picture, sheetPicture } from './pictures';
import { box, oakFrom, lit, planed, rounded, shadow, texture, warm, type AddTarget, type Facing, type Reads, type Spot } from './opening';

/**
 * The sugar on top, in 3D. The living room's coffee table has four sheets on
 * waxed paper and a cake board. The kitchen has Grandma's picture of the
 * finished cake, and beside it hangs whatever last came under the door.
 */
interface Deps {
  role: Role;
  scene: THREE.Scene;
  room: THREE.Object3D;
  audio: CabinAudio;
  lamplight: LampLight;
  addTarget: AddTarget;
  addSpot(at: THREE.Vector3, w: number, h: number, facing: Facing, rise?: number): Spot;
  onIntent(intent: Intent): void;
  reads: Reads;
  say(text: string): void;
}
const vec = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const lathe = (points: [number, number][], m: THREE.Material) => new THREE.Mesh(new THREE.LatheGeometry(points.map(([x, y]) => new THREE.Vector2(x, y)), 64), m);
const live = (hit: THREE.Object3D, on: boolean) => hit.layers.set(on ? 0 : 1);

export const createSugar = (deps: Deps, first: GameState) => (deps.role === 'kitchen' ? pictures(deps, first) : table(deps, first));

/** Removes baked triangles whose middle lies in a box: the two books that used to lie on the table. */
function clear(room: THREE.Object3D, zone: THREE.Box3) {
  room.updateMatrixWorld(true);
  const [p, q] = [vec(0, 0, 0), vec(0, 0, 0)];
  room.traverse((o) => {
    if (!(o instanceof THREE.Mesh) || !o.geometry.index) return;
    let top: THREE.Object3D | null = o;
    while (top && !top.name.startsWith('static')) top = top.parent;
    if (!top) return;
    const { index } = o.geometry;
    const at = o.geometry.getAttribute('position');
    const keep: number[] = [];
    for (let i = 0; i < index.count; i += 3) {
      p.set(0, 0, 0);
      for (let k = 0; k < 3; k++) p.add(q.fromBufferAttribute(at, index.getX(i + k)));
      if (!zone.containsPoint(p.divideScalar(3).applyMatrix4(o.matrixWorld))) keep.push(index.getX(i), index.getX(i + 1), index.getX(i + 2));
    }
    if (keep.length !== index.count) o.geometry.setIndex(keep);
  });
}

// --- the living room ----------------------------------------------------------------------------
const TABLE = vec(-1, 0.4405, -1.02);
/** From the middle of the table; +z is towards the room. */
const BOARD = { x: 0.105, z: 0.165 };
const PAPERS = [[-0.155, 0.235], [-0.275, 0.035], [0.055, -0.27], [0.255, -0.11]] as const;
const R = 0.084;
/** Six thin layers make one sheet as thick as sugar. */
const LAYERS = 5;
const THICK = 0.0045;

function table({ scene, room, audio, lamplight, addTarget, addSpot, onIntent, say }: Deps, first: GameState) {
  clear(room, new THREE.Box3(vec(-0.98, 0.4425, -1.05), vec(-0.7, 0.52, -0.72)));
  const all = new THREE.Group();
  all.position.copy(TABLE);
  scene.add(all);
  const china = warm(0xe6decd, 0.012, 0.3);
  all.add(
    lathe([[0, 0], [0.122, 0], [0.126, 0.004], [0.122, 0.009], [0, 0.009]], china).translateX(BOARD.x).translateZ(BOARD.z),
    flat(shadow(0.23, 0.23, 0.03, 0.5), BOARD.x + 0.004, 0.0007, BOARD.z + 0.008),
  );
  // A linen napkin under the board, over the bare patch where the books were baked in.
  const linen = texture(256, 256, (c) => {
    c.fillStyle = '#7f9488';
    c.fillRect(0, 0, 256, 256);
    c.fillStyle = 'rgba(235,228,208,.75)';
    for (const at of [18, 30, 220, 232]) {
      c.fillRect(at, 0, 6, 256);
      c.fillRect(0, at, 256, 6);
    }
    for (let i = 0; i < 128; i++) {
      c.fillStyle = i % 2 ? 'rgba(20,30,25,.07)' : 'rgba(255,255,255,.05)';
      c.fillRect(i * 2, 0, 1, 256);
      c.fillRect(0, i * 2, 256, 1);
    }
  });
  all.add(flat(new THREE.Mesh(new THREE.PlaneGeometry(0.262, 0.262), lit(linen, 0.012, 0.95)), 0.145, 0.0004, 0.142, 0.5));
  // The same two marks as in the kitchen's picture: a cherry at the top and a mint leaf on the right.
  const cherry = new THREE.Mesh(new THREE.SphereGeometry(0.0085, 24, 16), warm(0xb01734, 0.02, 0.2));
  cherry.position.set(BOARD.x, 0.0165, BOARD.z - 0.105);
  const stalk = new THREE.Mesh(new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(vec(0, 0.007, 0), vec(0.003, 0.02, 0), vec(0.012, 0.024, -0.004)), 12, 0.0008, 6), warm(0x4b6b3c, 0.012, 0.7));
  cherry.add(stalk);
  const mint = new THREE.Mesh(new THREE.SphereGeometry(0.011, 24, 12), warm(0x3f8a50, 0.02, 0.5));
  mint.scale.set(1.25, 0.16, 0.72);
  mint.position.set(BOARD.x + 0.107, 0.0115, BOARD.z);
  all.add(cherry, mint);

  const waxed = new THREE.MeshStandardMaterial({
    map: texture(256, 256, (c) => {
      c.fillStyle = '#d9c7a0';
      c.fillRect(0, 0, 256, 256);
      // A curled arrow in the corner nearest the room: this corner turns the sheet.
      c.strokeStyle = '#7a5a36';
      c.lineWidth = 6;
      c.lineCap = c.lineJoin = 'round';
      c.beginPath();
      c.arc(222, 222, 15, -2.6, 1.9);
      c.stroke();
      c.beginPath();
      c.moveTo(231, 246);
      c.lineTo(216, 237);
      c.lineTo(228, 226);
      c.stroke();
    }),
    roughness: 0.6,
  });
  const PAPER = 0.21;
  let state = first;
  const sheets = SHEETS.map((_, sheet) => {
    const [x, z] = PAPERS[sheet]!;
    all.add(flat(new THREE.Mesh(new THREE.PlaneGeometry(PAPER, PAPER), waxed), x, 0.0009, z), flat(shadow(PAPER, PAPER, 0.006, 0.3), x, 0.0005, z));
    const { map } = picture(512, 512, sheetPicture({ sheet, turn: 0 }));
    const body = new THREE.Group();
    for (let k = 0; k < LAYERS; k++) {
      const skin = new THREE.MeshStandardMaterial({ map, alphaTest: 0.5, roughness: k === LAYERS - 1 ? 0.18 : 0.5, color: k === LAYERS - 1 ? 0xffffff : 0xb4b4b4 });
      body.add(flat(new THREE.Mesh(new THREE.PlaneGeometry(2 * R, 2 * R), skin), 0, 0.0008 + (k * (THICK - 0.001)) / LAYERS, 0));
    }
    body.position.set(x, 0.0012, z);
    body.rotation.y = -(first.sugar.turns[sheet]! * Math.PI) / 2;
    all.add(body);
    const at = TABLE.clone().add(vec(x, 0.012, z));
    const lay = addTarget(at, [R * 1.75, 0.03, R * 1.75], '', () => {
      onIntent({ type: 'sugar/lay', sheet });
    });
    const turn = addTarget(at.clone().add(vec(PAPER / 2 - 0.024, -0.004, PAPER / 2 - 0.024)), [0.048, 0.022, 0.048], '', () => onIntent({ type: 'sugar/turn', sheet }));
    return { body, lay, turn, home: vec(x, 0.0012, z), spun: body.rotation.y };
  });
  // A little stack of paper with a pencil: a copy goes under the door.
  const pad = new THREE.Group();
  pad.position.set(-0.2, 0, -0.205);
  const cream = warm(0xe9dcc0, 0.012, 0.9);
  const top = texture(256, 256, (c) => {
    paper(c, 256, 256, '#efe4c8', 0.2);
    c.strokeStyle = '#4d4338';
    c.lineWidth = 4;
    c.beginPath();
    c.arc(128, 138, 76, 0, 7);
    c.stroke();
    c.fillStyle = '#4d4338';
    c.font = `600 40px ${HAND}`;
    c.textAlign = 'center';
    c.fillText('for the kitchen', 128, 42);
  });
  pad.add(box(0.12, 0.012, 0.12, [cream, cream, lit(top, 0.012), cream, cream, cream], 0, 0.006, 0), flat(shadow(0.12, 0.12, 0.012, 0.5), 0.002, 0.0006, 0.003));
  const pencil = new THREE.Mesh(new THREE.CylinderGeometry(0.0033, 0.0033, 0.1, 6), warm(0xb5533f, 0.012, 0.5));
  pencil.rotation.set(Math.PI / 2, 0, 0.7);
  pencil.position.set(0.02, 0.0155, 0.03);
  pad.add(pencil);
  pad.rotation.y = 0.12;
  all.add(pad);
  lamplight(all);

  const boardHit = addTarget(TABLE.clone().add(vec(BOARD.x, 0.02, BOARD.z)), [0.235, 0.034, 0.235], '', () => {
    if (state.sugar.stack.length) onIntent({ type: 'sugar/lift' });
    else say('Nothing on the board yet.');
  });
  const padHit = addTarget(TABLE.clone().add(vec(-0.2, 0.012, -0.205)), [0.13, 0.035, 0.13], '', () => {
    const left = SHEETS.length - state.sugar.stack.length;
    if (left) say(left === SHEETS.length ? 'Nothing on the board to draw.' : 'Not every sheet is on the board yet.');
    else onIntent({ type: 'sugar/send' });
  });
  // From above and a little towards the room, so that up is up.
  addSpot(TABLE.clone().add(vec(0, 0.01, 0)), 0.8, 0.78, vec(0, 1, 0.3));

  const reach = () => {
    const on = state.oven.baking && !state.sugar.solved;
    sheets.forEach(({ lay, turn }, i) => {
      live(lay, on && !state.sugar.stack.includes(i));
      live(turn, on && !state.sugar.stack.includes(i));
    });
    live(boardHit, on);
    live(padHit, on);
  };
  const goal = (sheet: number, { sugar }: GameState) => {
    const deep = sugar.stack.indexOf(sheet);
    return deep < 0 ? sheets[sheet]!.home : vec(BOARD.x, 0.0096 + deep * THICK, BOARD.z);
  };
  return {
    apply(next: GameState, initial: boolean) {
      const last = state.sugar;
      state = next;
      sheets.forEach((s, i) => {
        // Always on to the right, never the long way back.
        const steps = (next.sugar.turns[i]! - last.turns[i]! + 4) % 4;
        s.spun -= (steps * Math.PI) / 2;
        if (!initial) return;
        s.spun = -(next.sugar.turns[i]! * Math.PI) / 2;
        s.body.position.copy(goal(i, next));
        s.body.rotation.y = s.spun;
      });
      reach();
      if (initial) return;
      const at = TABLE;
      if (next.sugar.solved && !last.solved) audio.play('solved', { position: at });
      else if (next.sugar.tries > last.tries) {
        audio.play('paper_put', { position: vec(2.9, 0.05, 1), gain: 1.1 });
        say('Off it goes, under the door.');
      } else if (next.sugar.stack.length !== last.stack.length) audio.play(next.sugar.stack.length > last.stack.length ? 'paper_put' : 'paper_pick', { position: at, gain: 0.8, rate: 1.4 });
      else if (next.sugar.turns !== last.turns) audio.play('paper_pick', { position: at, gain: 0.5, rate: 1.7 });
    },
    update(dt: number) {
      sheets.forEach(({ body, spun }, i) => {
        const to = goal(i, state);
        const far = Math.hypot(body.position.x - to.x, body.position.z - to.z);
        body.position.x = THREE.MathUtils.damp(body.position.x, to.x, 8, dt);
        body.position.z = THREE.MathUtils.damp(body.position.z, to.z, 8, dt);
        // Over the others, not through them.
        body.position.y = THREE.MathUtils.damp(body.position.y, to.y + Math.min(0.07, far * 0.6), 10, dt);
        body.rotation.y = THREE.MathUtils.damp(body.rotation.y, spun, 9, dt);
      });
    },
  };
}

// --- the kitchen --------------------------------------------------------------------------------
const PICTURE = vec(-1.36, 1.5, 1.994);
const COPY = vec(-1.86, 1.5, 1.994);

function pictures({ scene, room, audio, lamplight, addTarget, addSpot, reads }: Deps, first: GameState) {
  const oak = oakFrom(room);
  const cream = warm(0xe9dcc0, 0.012, 0.9);
  const W = 0.6;
  const H = 0.416;
  const map = texture(1488, 1032, (c) => paper(c, 1488, 1032, '#f0e6cf', 0.25));
  paint(cakePage(first.sugar.puzzle.goal), (image) => {
    (map.image as HTMLCanvasElement).getContext('2d')!.drawImage(image, 0, 0);
    map.needsUpdate = true;
  });
  const frame = new THREE.Group();
  frame.position.copy(PICTURE);
  frame.rotation.y = Math.PI;
  const cast = shadow(W + 0.04, H + 0.04, 0.03, 0.5);
  cast.position.set(0.006, -0.014, 0.0008);
  frame.add(cast, box(W, H, 0.006, [cream, cream, cream, cream, lit(map, 0.015), cream], 0, 0, 0.007));
  for (const k of [-1, 1]) frame.add(planed(rounded(W + 0.04, 0.022, 0.022, 0.003, oak, 0, k * (H / 2 + 0.009), 0.011)), planed(rounded(0.022, H + 0.004, 0.0215, 0.003, oak, k * (W / 2 + 0.009), 0, 0.011)));

  // A clip beside it, empty until something comes under the door.
  const S = 0.3;
  const copy = new THREE.Group();
  copy.position.copy(COPY);
  copy.rotation.y = Math.PI;
  const page = texture(860, 860, (c) => paper(c, 860, 860, '#efe4c8', 0.2));
  const sheet = new THREE.Group();
  const under = shadow(S, S, 0.014, 0.5);
  under.position.set(0.004, -0.008, 0.0008);
  sheet.add(under, box(S, S, 0.0014, [cream, cream, cream, cream, lit(page, 0.015), cream], 0, 0, 0.004));
  copy.add(sheet, rounded(0.07, 0.022, 0.014, 0.004, warm(0xa07a45, 0.008, 0.36, 0.85), 0, S / 2 + 0.002, 0.009), planed(rounded(0.13, 0.05, 0.008, 0.003, oak, 0, S / 2 + 0.012, 0.004)));
  lamplight(frame);
  lamplight(copy);
  scene.add(frame, copy);
  const front = (at: THREE.Vector3) => at.clone().setZ(at.z - 0.02);
  addTarget(front(PICTURE), [W, H, 0.04], '', reads('Her cake', map));
  const copyHit = addTarget(front(COPY), [S, S, 0.04], '', reads('Came under the door', page));
  addSpot(front(PICTURE), W * 1.04, H * 1.06, 'north');
  // Both at once, to compare.
  addSpot(front(PICTURE.clone().lerp(COPY, 0.42)), 1.02, 0.5, 'north');

  let shown: SugarState['sent'] = null;
  const draw = (sent: SugarState['sent']) => {
    shown = sent;
    if (!sent) return;
    paint(cakeFromAbove(sent), (image) => {
      if (shown !== sent) return;
      const c = (page.image as HTMLCanvasElement).getContext('2d')!;
      paper(c, 860, 860, '#efe4c8', 0.2);
      c.drawImage(image, 70, 70, 720, 720);
      page.needsUpdate = true;
    });
  };
  let drop = 1;
  return {
    apply({ sugar }: GameState, initial: boolean) {
      if (sugar.sent !== shown) {
        draw(sugar.sent);
        if (!initial && sugar.sent) {
          drop = 0;
          audio.play(sugar.solved ? 'solved' : 'paper_put', sugar.solved ? {} : { position: COPY, gain: 1.2, rate: 0.9 });
        }
      }
      sheet.visible = sugar.sent !== null;
      live(copyHit, sugar.sent !== null);
    },
    update(dt: number) {
      drop = THREE.MathUtils.damp(drop, 1, 5, dt);
      sheet.position.y = (drop - 1) * 0.25;
      sheet.rotation.z = (1 - drop) * 0.25;
    },
  };
}
