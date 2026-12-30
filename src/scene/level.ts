import * as THREE from 'three';
import type { Animal, CardPuzzle, CupsPuzzle, Flame, GameState, Intent, ItemId, PhotosPuzzle, Role } from '../core/types';
import { ANIMALS, CARD_WRITING, FLAMES } from '../puzzles/card';
import { DRY } from '../puzzles/cups';
import type { CabinAudio } from './audio';
import { CHART, HAND, animal, childSign, dryGoods, roseHead, paper, sign, wrap, type Sign } from './ink';
import { makeFlame, type LampLight } from './materials';
import { flamePrint, wallTiles } from './tiles';
import { makeCandles } from './ending';
import { PLACE, box, lit, makeKey, rounded, shadow, texture, warm, type AddTarget, type Facing, type Reads, type Spot } from './opening';

/**
 * What the players hand each other, and the recipe card, in 3D.
 * The rules say which room a thing is in. Where in that room it is (still in
 * the tin, in the player's hand, on the floor by the door) is nobody else's
 * business, so that lives here.
 */
export interface LevelDeps {
  role: Role;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  audio: CabinAudio;
  puff: THREE.Texture;
  lamplight: LampLight;
  time: { value: number };
  addTarget: AddTarget;
  addSpot(at: THREE.Vector3, w: number, h: number, facing: Facing, rise?: number): Spot;
  onIntent(intent: Intent): void;
  /** Hold a drawn page up to the player's face. */
  reads: Reads;
  say(text: string): void;
  touch(): boolean;
  /** Where a thing waits until it is first taken, if not in the tin: a hook in the kitchen's cupboard for the desk's key. */
  homes: Partial<Record<ItemId, THREE.Object3D>>;
  /** The cake is out of the oven, so the candles can be taken. */
  cakeReady(): boolean;
}

const vec = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
/** 'away' is the other room, or used up. */
type Where = 'tin' | 'hand' | 'floor' | 'stove' | 'away';
const PLACES: readonly Where[] = ['tin', 'hand', 'floor', 'stove', 'away'];

const CARD_W = 0.11;
const CARD_H = 0.15;
const SIGNS: readonly Sign[] = ['height', 'rose', 'bowl', 'chair', 'radio', 'cake'];
/** The middle burner, just above the coil. */
const BURNER = vec(0, 0.921, -1.7);
/** Three buttons let into the hob, in front of the burner they work: seen from above, with the card and its flame. */
const KEYS = vec(0, 0.9045, -1.452);
const KEY_STEP = 0.092;
/** The knob under them on the cooker's front turns along. */
const HEAT = vec(-0.175, 0.826, -1.3735);

const page = (map: THREE.CanvasTexture) => map.image as HTMLCanvasElement;
export const flat = (mesh: THREE.Object3D, x: number, y: number, z: number, turn = 0) => {
  mesh.rotation.set(-Math.PI / 2, 0, turn);
  mesh.position.set(x, y, z);
  return mesh;
};

/** Granny's rose cup, whole. The rose is the one on the real cup. */
function roseCup(c: CanvasRenderingContext2D, x: number, y: number, w: number) {
  const h = w * 0.86;
  c.save();
  c.translate(x, y);
  c.lineWidth = Math.max(1.6, w * 0.07);
  c.lineJoin = 'round';
  c.lineCap = 'round';
  c.strokeStyle = '#74421a';
  c.beginPath();
  c.moveTo(w * 0.8, h * 0.2);
  c.bezierCurveTo(w * 1.04, h * 0.1, w * 1.04, h * 0.68, w * 0.7, h * 0.7);
  c.stroke();
  c.fillStyle = '#fffaf0';
  c.beginPath();
  c.moveTo(w * 0.03, 0);
  c.lineTo(w * 0.82, 0);
  c.bezierCurveTo(w * 0.82, h * 0.62, w * 0.7, h, w * 0.43, h);
  c.bezierCurveTo(w * 0.15, h, w * 0.03, h * 0.62, w * 0.03, 0);
  c.closePath();
  c.fill();
  c.stroke();
  roseHead(c, w * 0.425, h * 0.45, w * 0.23, '#b8322c');
  c.restore();
}

/** The recipe card. `warmth` is how far the ink has started to show, `lines` how many lines can be read, `ticks` how far each step's tick is drawn. */
export function drawCard(c: CanvasRenderingContext2D, amounts: CupsPuzzle['amounts'], warmth: number, lines: number, ticks: readonly number[] = []) {
  const W = 760;
  const H = 1040;
  c.globalAlpha = 1;
  c.fillStyle = '#f4ead2';
  c.fillRect(0, 0, W, H);
  c.strokeStyle = '#a9824f';
  c.lineWidth = 5;
  c.strokeRect(26, 26, W - 52, H - 52);
  scorch(c, W, H, lines < CARD_WRITING.lines.length);
  c.textAlign = 'center';
  c.fillStyle = '#2b2f45';
  c.font = `700 84px ${HAND}`;
  const title = wrap(c, CARD_WRITING.title, 650);
  title.forEach((row, k) => c.fillText(row, W / 2, (title.length > 1 ? 110 : 146) + k * 76));
  // The amounts need more room than the other steps.
  const TOP = 214;
  const tall = (i: number) => (i === 1 ? 1.9 : 1);
  const unit = (H - 40 - TOP) / CARD_WRITING.lines.reduce((sum, _, i) => sum + tall(i), 0);
  let y = TOP;
  CARD_WRITING.lines.forEach((text, i) => {
    const h = unit * tall(i);
    const mid = y + h / 2;
    c.globalAlpha = 1;
    c.strokeStyle = 'rgba(90,120,150,.45)';
    c.lineWidth = 2;
    c.beginPath();
    c.moveTo(48, y);
    c.lineTo(W - 48, y);
    c.stroke();
    const shown = THREE.MathUtils.clamp(lines - i, 0, 1);
    // Something is there, but not yet anything that can be read.
    c.globalAlpha = warmth * 0.4 * (1 - shown);
    c.strokeStyle = '#a8712f';
    c.lineWidth = 7;
    c.beginPath();
    for (let x = 0; x <= 60; x++) c.lineTo(170 + x * (6 + (i % 3)), mid + Math.sin(x * 1.3 + i * 2) * 12 + Math.sin(x * 0.47) * 9);
    c.stroke();
    if (shown) {
      const tick = ticks[i] ?? 0;
      const brown = '#74421a';
      c.globalAlpha = shown;
      if (i === 1) roseCup(c, 58, mid - 38, 88);
      else if (SIGNS[i]) sign(c, SIGNS[i], 102, mid + 48, 92, brown);
      c.globalAlpha = shown * (1 - 0.35 * Math.min(1, tick));
      c.fillStyle = brown;
      c.textAlign = 'left';
      c.font = `700 48px ${HAND}`;
      const rows = wrap(c, text, 478);
      if (i === 1) {
        c.fillText(rows[0]!, 168, y + 56);
        // One rose cup for every cupful, with a gap after each five.
        DRY.forEach((dry, k) => {
          const base = y + 108 + k * 46;
          dryGoods(c, dry, 186, base, 42);
          for (let n = 0; n < amounts[dry]; n++) roseCup(c, 216 + n * 29.5 + Math.floor(n / 5) * 9, base - 31, 28);
        });
      } else rows.forEach((row, k) => c.fillText(row, 168, mid + 16 + (k - (rows.length - 1) / 2) * 48));
      if (tick > 0) {
        c.globalAlpha = 1;
        c.strokeStyle = '#2b3f7a';
        c.lineWidth = 9;
        c.lineCap = 'round';
        c.lineJoin = 'round';
        c.setLineDash([130 * tick, 400]);
        c.beginPath();
        c.moveTo(648, mid + 2);
        c.quadraticCurveTo(658, mid + 10, 667, mid + 30);
        c.quadraticCurveTo(682, mid - 12, 714, mid - 34);
        c.stroke();
        c.setLineDash([]);
        c.lineCap = 'butt';
        c.lineJoin = 'miter';
      }
    }
    y += h;
  });
  c.globalAlpha = 1;
  c.textAlign = 'center';
}

/** Where a hot pan ring once touched the corner. The ink under it has already browned a little. */
function scorch(c: CanvasRenderingContext2D, W: number, H: number, early: boolean) {
  const [x, y, r] = [W - 92, H - 96, 128];
  c.save();
  c.beginPath();
  c.rect(0, 0, W, H);
  c.clip();
  for (const [width, colour] of [[58, 'rgba(150,95,40,.16)'], [34, 'rgba(120,68,24,.24)'], [13, 'rgba(84,44,14,.38)']] as const) {
    c.lineWidth = width;
    c.strokeStyle = colour;
    c.beginPath();
    c.arc(x, y, r, 0, 7);
    c.stroke();
  }
  if (early) {
    // Pieces of handwriting, only as far as the heat reached. Not enough to read.
    c.beginPath();
    c.arc(x, y, r + 30, 0, 7);
    c.arc(x, y, r - 34, 0, 7, true);
    c.clip();
    c.fillStyle = '#74421a';
    c.textAlign = 'right';
    c.font = `700 48px ${HAND}`;
    c.fillText('make it', W - 52, H - 170);
    c.fillText('pretty', W - 60, H - 60);
  }
  c.restore();
}
/** The back of the recipe, in ordinary ink. */
const cardBack = () =>
  texture(760, 1040, (c) => {
    paper(c, 760, 1040, '#efe3c6', 0.3);
    c.fillStyle = '#2b2f45';
    c.font = `600 74px ${HAND}`;
    c.textAlign = 'left';
    wrap(c, CARD_WRITING.back, 610).forEach((row, i) => c.fillText(row, 78, 220 + i * 92));
    // The scorch comes through.
    const g = c.createRadialGradient(92, 944, 84, 92, 944, 160);
    for (const [at, a] of [[0, 0], [0.45, 0.2], [0.6, 0.24], [1, 0]] as const) g.addColorStop(at, `rgba(110,62,22,${a})`);
    c.fillStyle = g;
    c.fillRect(0, 0, 760, 1040);
  });

/** Four animals in a row, and nothing else. */
const letterPage = ({ letter }: CardPuzzle) =>
  texture(800, 1080, (c) => {
    paper(c, 800, 1080, '#efe3c6');
    letter.forEach((which: Animal, i) => animal(c, which, 145 + i * 170, 560, 158));
    c.strokeStyle = 'rgba(58,44,34,.35)';
    c.lineWidth = 4;
    c.beginPath();
    c.moveTo(70, 564);
    c.quadraticCurveTo(400, 576, 730, 562);
    c.stroke();
  });

/** What the fire left of another card. */
const scrapPage = () =>
  texture(720, 520, (c) => {
    c.beginPath();
    c.moveTo(20, 26);
    c.lineTo(690, 18);
    c.lineTo(700, 200);
    for (let i = 0; i <= 24; i++) c.lineTo(700 - i * 28, 250 + i * 7 + Math.sin(i * 2.1) * 22 + Math.sin(i * 5.3) * 12);
    c.closePath();
    c.save();
    c.clip();
    paper(c, 720, 520, '#dcc496', 0.5);
    c.fillStyle = '#2b2f45';
    c.textAlign = 'center';
    c.font = `700 118px ${HAND}`;
    c.fillText(CARD_WRITING.scrap, 350, 150);
    c.lineJoin = 'round';
    for (const [width, colour] of [[120, 'rgba(90,48,14,.3)'], [78, 'rgba(60,30,10,.5)'], [44, 'rgba(24,13,7,.85)'], [20, '#0a0605']] as const) {
      c.lineWidth = width;
      c.strokeStyle = colour;
      c.beginPath();
      for (let i = -1; i <= 25; i++) c.lineTo(700 - i * 28, 250 + i * 7 + Math.sin(i * 2.1) * 22 + Math.sin(i * 5.3) * 12);
      c.stroke();
    }
    c.restore();
  });

/** The board on the kitchen's door frame, from the floor up, with the birthdays marked beside it. */
export const chartPage = (marks: PhotosPuzzle['marks']) =>
  texture(440, 2200, (c) => {
    const y = (metres: number) => 2200 - ((metres - CHART.foot) / CHART.height) * 2200;
    c.fillStyle = '#e9dcc0';
    c.fillRect(0, 0, 440, 2200);
    for (let i = 0; i < 300; i++) {
      c.fillStyle = `rgba(110,75,35,${Math.random() * 0.07})`;
      c.fillRect(Math.random() * 440, 0, 1 + Math.random() * 3, 2200);
    }
    c.strokeStyle = '#6b4a30';
    for (let i = 1; i < 62; i++) {
      c.lineWidth = i % 5 ? 3 : 5;
      c.beginPath();
      c.moveTo(0, i * 35.5);
      c.lineTo(i % 5 ? 20 : 38, i * 35.5);
      c.stroke();
    }
    c.font = `700 68px ${HAND}`;
    c.textAlign = 'left';
    ANIMALS.forEach((which, i) => {
      const line = y(CHART.line(i));
      c.lineWidth = 6;
      c.strokeStyle = '#a4502f';
      c.beginPath();
      c.moveTo(50, line);
      c.lineTo(424, line - 3);
      c.stroke();
      animal(c, which, 126, line - 4, 190);
      marks
        .filter((mark) => mark.reaches === which)
        .forEach((mark, k) => {
          childSign(c, mark.child, 248, line - 122 + k * 104, 70);
          c.fillStyle = '#2b2f45';
          c.fillText(String(mark.year), 280, line - 134 + k * 104);
        });
    });
  });

export function createLevel({ role, scene, camera, audio, puff, lamplight, time, addTarget, addSpot, onIntent, reads, say, touch, homes, cakeReady }: LevelDeps, { card: { puzzle }, cups: { puzzle: { amounts } } }: GameState) {
  const place = PLACE[role];
  const doorAt = vec(place.wall, 0.02, place.door);
  let state: GameState | null = null;
  const live = (hit: THREE.Object3D, on: boolean) => hit.layers.set(on ? 0 : 1);

  // --- the gap under the door ---
  const strip = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 0.011), new THREE.MeshBasicMaterial({ color: 0xffb765 }));
  strip.rotation.y = -Math.PI / 2;
  const spill = new THREE.Mesh(
    new THREE.PlaneGeometry(0.42, 0.98),
    new THREE.MeshBasicMaterial({
      map: texture(128, 256, (c) => {
        const across = c.createLinearGradient(128, 0, 0, 0);
        across.addColorStop(0, '#fff');
        across.addColorStop(0.18, '#777');
        across.addColorStop(1, '#000');
        c.fillStyle = across;
        c.fillRect(0, 0, 128, 256);
        const ends = c.createLinearGradient(0, 0, 0, 256);
        ends.addColorStop(0, '#000');
        ends.addColorStop(0.25, 'rgba(0,0,0,0)');
        ends.addColorStop(0.75, 'rgba(0,0,0,0)');
        ends.addColorStop(1, '#000');
        c.fillStyle = ends;
        c.fillRect(0, 0, 128, 256);
      }),
      color: 0xffa04a, transparent: true, opacity: 0.42, blending: THREE.AdditiveBlending, depthWrite: false,
    }),
  );

  const spillLight = spill.material;
  // --- things to carry ---
  const cardMap = texture(760, 1040, (c) => drawCard(c, amounts, 0, 0));
  const cream = warm(0xe9dcc0, 0.1, 0.9);
  const cardFace = lit(cardMap, 0.28);
  const card = new THREE.Group();
  card.add(box(CARD_W, CARD_H, 0.0016, [cream, cream, cream, cream, cardFace, cream]));
  const key = new THREE.Group();
  {
    const metal = makeKey();
    metal.scale.setScalar(1.45);
    metal.position.y = -0.03;
    const ribbon = warm(0x8f4128, 0.2, 0.8);
    const loop = new THREE.Mesh(new THREE.TorusGeometry(0.016, 0.0022, 8, 24), ribbon);
    loop.scale.set(0.75, 1.3, 1);
    loop.position.set(0, 0.07, 0);
    const tail = box(0.007, 0.05, 0.001, ribbon, 0.006, 0.025, 0.007);
    tail.rotation.z = 0.25;
    key.add(metal, loop, tail);
  }
  const deskKey = new THREE.Group();
  {
    const metal = makeKey();
    metal.scale.setScalar(1.35);
    metal.children[0]!.visible = false;
    const petals = warm(0xa8323a, 0.12, 0.4);
    for (let i = 0; i < 5; i++) {
      const petal = new THREE.Mesh(new THREE.SphereGeometry(0.0115, 16, 12), petals);
      const a = (i / 5) * Math.PI * 2 + 0.3;
      petal.scale.z = 0.4;
      petal.position.set(Math.cos(a) * 0.0125, 0.066 + Math.sin(a) * 0.0125, 0);
      deskKey.add(petal);
    }
    const heart = new THREE.Mesh(new THREE.SphereGeometry(0.0075, 16, 12), warm(0xb08d57, 0.1, 0.3, 0.85));
    heart.scale.z = 0.8;
    heart.position.y = 0.066;
    deskKey.add(metal, heart);
  }
  const bunch = makeCandles(time, 0.009);
  const candles = new THREE.Group();
  candles.add(bunch.group);
  const model = { card, key, deskKey, candles };
  const IDS = ['card', 'key', 'deskKey', 'candles'] as const;
  type Id = (typeof IDS)[number];
  const ORIGIN: Record<Id, Role> = { card: 'living', key: 'kitchen', deskKey: 'kitchen', candles: 'kitchen' };
  const NAME: Record<Id, string> = { card: 'Take the card', key: 'Take the key', deskKey: 'Take the rose key', candles: 'Take the candles' };
  const where: Record<Id, Where> = { card: 'away', key: 'away', deskKey: 'away', candles: 'away' };
  /** 0 under the door, 1 in its place on the floor. */
  const slid: Record<Id, number> = { card: 1, key: 1, deskKey: 1, candles: 1 };
  let hand: Id | null = null;
  let told = false;
  /** Standing on the cake, where ending.ts draws them. */
  let onCake = false;

  const tinSpace = new THREE.Group();
  tinSpace.position.copy(place.tin);
  tinSpace.rotation.y = -Math.PI / 2;
  const grip = new THREE.Group();
  camera.add(grip);
  scene.add(tinSpace, camera);
  tinSpace.updateMatrixWorld(true);

  const floorAt: Record<Id, THREE.Vector3> = { card: vec(place.wall - 0.42, 0.004, place.door - 0.12), key: vec(place.wall - 0.36, 0.008, place.door + 0.17), deskKey: vec(place.wall - 0.5, 0.008, place.door + 0.1), candles: vec(place.wall - 0.4, 0.012, place.door + 0.06) };
  const floorShadow: Record<Id, THREE.Mesh> = { card: shadow(CARD_W, CARD_H, 0.008, 0.55), key: shadow(0.03, 0.1, 0.008, 0.6), deskKey: shadow(0.03, 0.1, 0.008, 0.6), candles: shadow(0.022, 0.08, 0.008, 0.6) };
  for (const id of IDS) scene.add(flat(floorShadow[id], floorAt[id].x + 0.003, 0.002, floorAt[id].z, -Math.PI / 2));

  const put = (id: Id, to: Where) => {
    where[id] = to;
    const it = model[id];
    it.visible = to !== 'away' || slid[id] < 1;
    floorShadow[id].visible = to === 'floor';
    const home = homes[id];
    if (to === 'tin' && home) {
      home.add(it);
      it.position.set(0, id === 'candles' ? 0 : -0.045, 0);
      it.rotation.set(id === 'candles' ? -Math.PI / 2 : 0, 0, id === 'candles' ? 0.5 : 0.06);
    } else if (to === 'tin') {
      tinSpace.add(it);
      it.rotation.set(-0.1, 0, id !== 'card' ? 0.12 : -0.05);
    } else if (to === 'hand') {
      grip.add(it);
      it.position.set(0, id !== 'card' ? -0.01 : 0, 0);
      it.rotation.set(-0.25, id !== 'card' ? 0.5 : -0.2, id !== 'card' ? -0.5 : -0.08);
    } else {
      scene.add(it);
      if (to === 'stove') flat(it, BURNER.x, BURNER.y + 0.003, BURNER.z, 0.06);
      else flat(it, floorAt[id].x, floorAt[id].y, floorAt[id].z, -Math.PI / 2 + (id !== 'card' ? 0.5 : 0.12));
    }
    if (to === 'hand') hand = id;
    else if (hand === id) hand = null;
  };
  const take = (id: Id) => {
    if (hand && hand !== id) {
      slid[hand] = 1;
      put(hand, 'floor');
    }
    put(id, 'hand');
    if (id !== 'card') audio.play('switch_off', { gain: 0.4, rate: 1.9 });
    else {
      audio.play('paper_pick');
      if (!told) window.setTimeout(() => hand === 'card' && say(touch() ? 'Tap the card to read it' : 'Right-click to read the card'), 500);
      told = true;
    }
  };
  // Before the ink shows there is something to find on the back. Afterwards the front is all anyone wants.
  const backMap = cardBack();
  const readCard = reads('card', cardMap, () => (state?.card.revealed ? null : backMap));
  const readHand = () => {
    if (hand !== 'card') return false;
    readCard();
    return true;
  };

  const inTin = tinSpace.localToWorld(vec(0.08, 0.2, 0.012));
  const tinHit = addTarget(inTin, [0.05, 0.17, 0.1], () => NAME[role === 'living' ? 'card' : 'key'], () => take(role === 'living' ? 'card' : 'key'));
  const homeHits = (['deskKey', 'candles'] as const).flatMap((id) => {
    const home = homes[id];
    if (!home) return [];
    home.updateWorldMatrix(true, false);
    const at = home.getWorldPosition(vec(0, 0, 0)).add(id === 'deskKey' ? vec(0, -0.01, 0.03) : vec(0, 0.02, -0.02));
    return [{ id, hit: addTarget(at, id === 'deskKey' ? [0.1, 0.13, 0.08] : [0.16, 0.08, 0.18], NAME[id], () => take(id)) }];
  });
  const floorHit = Object.fromEntries(
    IDS.map((id) => [id, addTarget(floorAt[id].clone().setY(0.03), ({ card: [0.22, 0.06, 0.2], key: [0.2, 0.06, 0.18], deskKey: [0.19, 0.06, 0.17], candles: [0.21, 0.07, 0.19] } as const)[id] as unknown as [number, number, number], NAME[id], () => take(id))]),
  ) as Record<Id, THREE.Object3D>;
  // Held low in the corner. Only a fingertip can reach it there; the mouse has its right button.
  const heldHit = addTarget(vec(0, 0, 0), [0.13, 0.17, 0.012], 'Read the recipe', readHand);
  grip.add(heldHit);
  const gapHit = addTarget(vec(place.wall - 0.1, 0.09, place.door), [0.24, 0.18, 0.9], '', () => {
    if (!hand || !state) return;
    if (!(state.opening.open.kitchen && state.opening.open.living)) {
      say('Something is still in the way');
      audio.play('paper_put', { position: doorAt, gain: 0.6 });
      return;
    }
    onIntent({ type: 'item/slide', item: hand });
  });

  // --- the letter, behind the card in the living room's tin; the scrap on the hearth ---
  let letter: THREE.Mesh | null = null;
  let letterHit: THREE.Object3D | null = null;
  if (role === 'living') {
    const map = letterPage(puzzle);
    const face = lit(map, 0.16);
    const back = warm(0xe2d3b0, 0.1, 0.9);
    letter = box(0.115, 0.155, 0.001, [back, back, back, back, face, back]);
    letter.rotation.set(-0.14, 0, 0.07);
    tinSpace.add(letter);
    letterHit = addTarget(tinSpace.localToWorld(vec(0.08, 0.215, -0.036)), [0.04, 0.2, 0.13], 'Look at the animals', reads('letter', map));

    const scrapMap = scrapPage();
    const scrap = new THREE.Mesh(new THREE.PlaneGeometry(0.15, 0.108), lit(scrapMap, 0.22));
    (scrap.material as THREE.MeshStandardMaterial).alphaTest = 0.5;
    const at = vec(0.08, HEARTH + 0.004, -1.78);
    const cast = shadow(0.13, 0.08, 0.01, 0.5);
    scene.add(flat(scrap, at.x, at.y, at.z, 0.35), flat(cast, at.x, at.y - 0.002, at.z, 0.35));
    addTarget(at, [0.18, 0.05, 0.14], 'Look at the scrap', reads('scrap', scrapMap));
    addSpot(at, 0.24, 0.2, vec(0, 1, 0.55));
  }

  // --- the burner: somewhere to lay the card, three flames to choose from ---
  let burnerHit: THREE.Object3D | null = null;
  const flameHits: THREE.Object3D[] = [];
  const ring = new THREE.Group();
  let heat = 0;
  let size: Flame = 0;
  const flameLamp: THREE.MeshStandardMaterial[] = [];
  const heatKnob = new THREE.Group();
  const buttons: THREE.Group[] = [];
  /** How far each one is pushed in. */
  const press = [0, 0, 0];
  if (role === 'kitchen') {
    burnerHit = addTarget(BURNER.clone().setY(0.95), [0.25, 0.08, 0.25], () => (state?.card.onStove ? 'Take the card' : 'Lay the card down'), () => {
      if (state?.card.onStove || hand === 'card') onIntent({ type: 'card/place' });
    });
    for (let i = 0; i < 12; i++) {
      const flame = makeFlame(1, 1, time, i * 1.37);
      const a = (i / 12) * Math.PI * 2;
      flame.position.set(Math.cos(a) * 0.105, 0, Math.sin(a) * 0.105);
      ring.add(flame);
    }
    ring.position.copy(BURNER).setY(0.913);
    scene.add(ring);

    // The three flames, each on a button of its own the size of a jam jar's lid.
    const plinth = warm(0x8a6236, 0.01, 0.34, 0.85);
    const plate = new THREE.Group();
    plate.position.copy(KEYS);
    plate.add(rounded(KEY_STEP * 2 + 0.094, 0.005, 0.094, 0.002, plinth, 0, 0.001, 0));
    [0.0085, 0.0125, 0.0185].forEach((tall, n) => {
      const map = texture(320, 320, (c) => {
        c.fillStyle = '#f3ead6';
        c.fillRect(0, 0, 320, 320);
        c.translate(160, 160 + tall * 5400);
        c.scale(tall * 108, tall * 108);
        flamePrint(c, '#a3401c');
      });
      const face = new THREE.MeshStandardMaterial({ map, roughness: 0.28, emissiveMap: map, emissive: 0xff9a4a, emissiveIntensity: 0 });
      flameLamp.push(face);
      const button = new THREE.Group();
      const enamel = warm(0xf3ead6, 0.01, 0.28);
      const side = new THREE.Mesh(new THREE.LatheGeometry(([[0.0385, 0], [0.0385, 0.008], [0.037, 0.0098], [0.0352, 0.0102]] as const).map(([x, y]) => new THREE.Vector2(x, y)), 56), enamel);
      button.add(side, flat(new THREE.Mesh(new THREE.CircleGeometry(0.0353, 56), face), 0, 0.0102, 0));
      const rim = new THREE.Mesh(new THREE.TorusGeometry(0.0405, 0.0018, 10, 64), plinth);
      plate.add(button, flat(rim, (n - 1) * KEY_STEP, 0.0036, 0));
      button.position.set((n - 1) * KEY_STEP, 0.0035, 0);
      buttons.push(button);
      flameHits.push(
        addTarget(KEYS.clone().add(vec((n - 1) * KEY_STEP, 0.02, 0)), [KEY_STEP - 0.002 + n * 0.0005, 0.045, 0.1], ['Low flame', 'Middle flame', 'High flame'][n]!, () => {
          size = n as Flame;
          heat = 1;
          press[n] = 1;
          face.emissiveIntensity = 1.6;
          audio.play('stove_ignite', { position: BURNER, gain: 0.25 + n * 0.2, rate: 1.35 - n * 0.2 });
          onIntent({ type: 'stove/flame', flame: n as Flame });
        }),
      );
    });
    scene.add(plate, flat(shadow(KEY_STEP * 2 + 0.09, 0.09, 0.008, 0.5), KEYS.x, KEYS.y - 0.0008, KEYS.z + 0.002));
    lamplight(plate);
    const metal = warm(0x6a4a28, 0.008, 0.4, 0.85);
    const barrel = new THREE.Mesh(new THREE.LatheGeometry(([[0, 0], [0.026, 0], [0.027, 0.003], [0.024, 0.005], [0.018, 0.006], [0.0195, 0.01], [0.0185, 0.028], [0.016, 0.032], [0, 0.033]] as const).map(([x, y]) => new THREE.Vector2(x, y)), 40), metal);
    barrel.rotation.x = Math.PI / 2;
    heatKnob.add(barrel, box(0.0034, 0.015, 0.002, warm(0xf0e6d2, 0.012, 0.5), 0, 0.008, 0.033));
    heatKnob.position.copy(HEAT);
    heatKnob.rotation.z = Math.PI;
    scene.add(heatKnob);
    lamplight(heatKnob);
    // The card, its flame and the buttons at once.
    addSpot(vec(0, 0.93, -1.585), 0.4, 0.44, vec(0, 1, 0.42));
    scene.add(wallTiles(puzzle));
  }

  // --- smoke ---
  const smoke = Array.from({ length: 14 }, () => {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: puff, transparent: true, depthWrite: false, opacity: 0, color: 0x9a948c }));
    s.visible = false;
    scene.add(s);
    return { s, born: -1, from: vec(0, 0, 0), drift: vec(0, 0, 0) };
  });
  /** One wisp, let out over a second or two. */
  const wisp = (now: number) => {
    smoke.forEach((w, i) => {
      w.born = now + i * 0.13;
      if (role === 'living') {
        w.from.set(place.wall - 0.05, 0.02, place.door + (((i * 5) % 14) / 14 - 0.5) * 0.7);
        w.drift.set(-0.28 - (i % 3) * 0.08, 0.5 + (i % 4) * 0.12, 0);
      } else {
        w.from.copy(BURNER).add(vec((((i * 5) % 14) / 14 - 0.5) * 0.1, 0.01, 0));
        w.drift.set(0, 0.42 + (i % 4) * 0.08, 0.03);
      }
    });
  };

  // --- the ink ---
  let warmth = 0;
  let lines = 0;
  /** The steps on the card, in order, and how far each tick is drawn. */
  const solved = (s: GameState) => [s.photos.open, s.cups.solved, s.mixing.solved, s.fellows.solved, s.oven.baking, s.icing.solved];
  let ticks: number[] = [];
  let drawn = '';
  const redraw = () => {
    if (!card.visible) return; // in the other room; drawn as it should be when it comes back
    const now = `${warmth.toFixed(2)} ${lines.toFixed(1)} ${ticks.map((t) => t.toFixed(2)).join(' ')}`;
    if (now === drawn) return;
    drawn = now;
    drawCard(page(cardMap).getContext('2d')!, amounts, warmth, lines, ticks);
    cardMap.needsUpdate = true;
  };

  strip.position.set(place.wall - GAP, 0.007, place.door);
  spill.rotation.x = -Math.PI / 2;
  spill.position.set(place.wall - GAP - 0.21, 0.0035, place.door);
  scene.add(strip, spill);

  const reach = () => {
    if (!state) return;
    const { opening, card: c, breakers } = state;
    const mine = role === 'living' ? 'card' : 'key';
    live(tinHit, opening.open[role] && where[mine] === 'tin');
    for (const id of IDS) live(floorHit[id], where[id] === 'floor');
    for (const { id, hit } of homeHits) live(hit, where[id] === 'tin' && (id === 'deskKey' ? state.photos.open : cakeReady()));
    live(gapHit, hand !== null);
    live(heldHit, hand === 'card');
    if (letterHit) live(letterHit, opening.open.living);
    if (burnerHit) live(burnerHit, c.onStove || hand === 'card');
    for (const hit of flameHits) live(hit, breakers.solved && c.onStove && !c.revealed);
  };

  return {
    /** What the player has in hand. */
    holding: () => hand,
    /** The candles leave the hand for the cake. */
    setDown() {
      if (hand !== 'candles') return;
      onCake = true;
      slid.candles = 1;
      put('candles', 'away');
    },
    readHand,
    /** Where things lie, for somebody watching. */
    view: () => ({ items: { ...where }, onCake }),
    setView(v: Record<string, unknown>) {
      if (!state) return;
      const items = (v.items ?? {}) as Record<string, unknown>;
      onCake = v.onCake === true;
      for (const id of IDS) {
        const to = PLACES.find((p) => p === items[id]);
        // Something in another hand by the rules is on its way: let the state decide.
        if (to && to !== where[id] && (to === 'away' ? id === 'candles' && onCake : state.items[id] === role)) put(id, to);
      }
      reach();
    },
    /** There is something in hand that can be held up and read. */
    canRead: () => hand === 'card',
    apply(next: GameState, initial: boolean) {
      const last = initial ? null : state;
      state = next;
      if (next.items.candles !== role) onCake = false;
      for (const id of IDS) {
        const used = { card: false, key: next.opening.panelOpen, deskKey: next.photos.desk, candles: next.ending.won }[id];
        const here = next.items[id as ItemId] === role && !used;
        const onStove = id === 'card' && next.card.onStove && role === 'kitchen';
        if (!last) put(id, !here ? 'away' : onStove ? 'stove' : ORIGIN[id] === role ? 'tin' : 'floor');
        else if (used) {
          slid[id] = 1;
          if (where[id] !== 'away') put(id, 'away');
        } else if (!here && where[id] !== 'away') {
          slid[id] = 0;
          put(id, 'away');
          audio.play(id !== 'card' ? 'switch_off' : 'paper_put', { position: doorAt, rate: id !== 'card' ? 1.6 : 0.8 });
        } else if (here && where[id] === 'away' && !(id === 'candles' && onCake)) {
          slid[id] = 0;
          put(id, 'floor');
          audio.play(id !== 'card' ? 'switch_off' : 'paper_pick', { position: doorAt, gain: 1.3, rate: id !== 'card' ? 1.6 : 0.8 });
        } else if (onStove && where[id] !== 'stove') {
          put(id, 'stove');
          audio.play('paper_put', { position: BURNER });
        } else if (!onStove && where[id] === 'stove') take(id);
      }
      if (last && next.card.fades > last.card.fades) wisp(time.value);
      // Through the wall: the other side has turned a dead knob.
      if (last && role === 'living' && next.breakers.knob.turns > last.breakers.knob.turns && next.breakers.knob.result === 'DEAD')
        audio.play('fuse_reset', { position: vec(1.75, 1.45, -2.4), gain: 0.9, rate: 0.55 });
      if (!last) {
        lines = next.card.revealed ? CARD_WRITING.lines.length : 0;
        warmth = next.card.revealed ? 1 : next.card.flames.length / FLAMES;
        ticks = solved(next).map(Number);
        redraw();
      }
      reach();
    },
    update(dt: number, now: number, busy: boolean) {
      if (!state) return;
      const lift = state.opening.open[role] ? 0.075 : 0;
      const up = (o: THREE.Object3D, x: number, y: number, z: number) => o.position.set(x, THREE.MathUtils.damp(o.position.y, y + lift, 5, dt), z);
      if (where.card === 'tin') up(card, 0.08, 0.087, 0.012);
      if (where.key === 'tin') up(key, 0.08, 0.075, 0.012);
      if (letter) up(letter, 0.08, 0.088, -0.03);
      for (const id of IDS) {
        if (slid[id] >= 1) continue;
        slid[id] = Math.min(1, slid[id] + dt * 1.9);
        const t = 1 - (1 - slid[id]) ** 3;
        const leaving = where[id] === 'away';
        model[id].position.x = THREE.MathUtils.lerp(floorAt[id].x, place.wall + 0.16, leaving ? t : 1 - t);
        floorShadow[id].visible = !leaving && slid[id] > 0.7;
        if (leaving && slid[id] >= 1) model[id].visible = false;
      }
      bunch.burn(state.ending.lit ? 1 : 0);
      // Warm light under the door while there is a cake on the other side of it.
      if (role === 'living') spillLight.opacity = THREE.MathUtils.damp(spillLight.opacity, state.oven.baking ? 0.95 : 0.42, 0.5, dt);
      const narrow = Math.min(1, camera.aspect);
      grip.position.set(0.075 + 0.15 * narrow, THREE.MathUtils.damp(grip.position.y, busy ? -0.5 : -0.17, 9, dt), -0.44);

      const to = state.card.revealed ? 1 : state.card.flames.length / FLAMES;
      warmth = THREE.MathUtils.damp(warmth, to, to < warmth ? 1.6 : 3, dt);
      if (Math.abs(warmth - to) < 0.004) warmth = to;
      lines = state.card.revealed ? Math.min(CARD_WRITING.lines.length, lines + dt * 1.1) : 0;
      const done = solved(state);
      ticks = done.map((is, i) => (is ? Math.min(1, (ticks[i] ?? 0) + dt * 1.6) : 0));
      redraw();

      if (role === 'kitchen') {
        // One burst for each choice, and a pilot light between them so it is clear the burner is on.
        heat = Math.max(0, heat - dt * 0.7);
        const on = state.breakers.solved && state.card.onStove && !state.card.revealed;
        ring.visible = on || heat > 0;
        const burst = Math.min(1, heat * 3);
        const h = 0.014 + burst * [0.012, 0.04, 0.085][size]!;
        for (const flame of ring.children) ((flame as THREE.Mesh).material as THREE.ShaderMaterial).uniforms.size!.value.set(0.02 + h * 0.28, h);
        flameLamp.forEach((m) => (m.emissiveIntensity = THREE.MathUtils.damp(m.emissiveIntensity, on ? 0.1 : 0, 3, dt)));
        buttons.forEach((button, n) => {
          press[n] = Math.max(0, press[n]! - dt * 3.2);
          button.position.y = 0.0035 - 0.0052 * Math.min(1, press[n]! * 1.6);
        });
        // Off points down; it turns to the flame it was set to and springs back.
        heatKnob.rotation.z = THREE.MathUtils.damp(heatKnob.rotation.z, heat > 0.15 ? [1.45, 0, -1.45][size]! : Math.PI, 9, dt);
      }
      for (const w of smoke) {
        const t = (now - w.born) / 2.6;
        w.s.visible = w.born >= 0 && t > 0 && t < 1;
        if (!w.s.visible) continue;
        w.s.position.copy(w.from).addScaledVector(w.drift, t);
        w.s.position.z += Math.sin(t * 5 + w.born * 9) * 0.04 * t;
        w.s.scale.setScalar(0.07 + t * 0.3);
        w.s.material.opacity = 0.3 * Math.sin(Math.PI * t);
      }
      reach();
    },
  };
}
/** How far the foot of the door stands out from the wall. */
const GAP = 0.036;
const HEARTH = 0.06;
