import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import type { BreakersPuzzle } from '../core/types';
import { DIAL_MAX } from '../puzzles/breakers';

const HAND = '600 48px Caveat, "Segoe Print", cursive';
const PRINT = '"Copperplate", "Copperplate Gothic Light", Georgia, serif';

function canvas(w: number, h: number, draw: (c: CanvasRenderingContext2D) => void): THREE.CanvasTexture {
  const el = document.createElement('canvas');
  el.width = w;
  el.height = h;
  draw(el.getContext('2d')!);
  const texture = new THREE.CanvasTexture(el);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

function wrap(c: CanvasRenderingContext2D, text: string, width: number): string[] {
  const lines: string[] = [];
  let line = '';
  for (const word of text.split(' ')) {
    const next = line ? `${line} ${word}` : word;
    if (line && c.measureText(next).width > width) {
      lines.push(line);
      line = word;
    } else line = next;
  }
  return line ? [...lines, line] : lines;
}

/** A little self-light keeps writing legible by lantern without looking lit up. */
const flat = (map: THREE.Texture, glow = 0.12, roughness = 0.85, metalness = 0) =>
  new THREE.MeshStandardMaterial({ map, roughness, metalness, emissiveMap: map, emissive: 0xffd9a8, emissiveIntensity: glow });

function sheet(name: string, w: number, h: number, material: THREE.Material, thickness = 0.002): THREE.Mesh {
  const edge = new THREE.MeshStandardMaterial({ color: 0xcdbf9d, roughness: 0.9 });
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, thickness), [edge, edge, edge, edge, material, edge]);
  mesh.name = name;
  return mesh;
}

function paper(paragraphs: readonly string[], w: number, h: number, colour: string): THREE.CanvasTexture {
  return canvas(w, h, (c) => {
    c.fillStyle = colour;
    c.fillRect(0, 0, w, h);
    for (let i = 0; i < 900; i++) {
      c.fillStyle = `rgba(${i % 2 ? '90,60,20' : '255,250,230'},${Math.random() * 0.05})`;
      c.fillRect(Math.random() * w, Math.random() * h, 1 + Math.random() * 7, 1 + Math.random() * 3);
    }
    c.fillStyle = '#2b2f45';
    c.font = HAND;
    const lines = paragraphs.flatMap((p, i) => [...(i ? [''] : []), ...wrap(c, p, w * 0.84)]);
    const step = 50;
    let y = (h - lines.reduce((sum, l) => sum + (l ? step : step * 0.5), 0)) / 2 + step * 0.75;
    for (const l of lines) {
      c.fillText(l, w * 0.08, y);
      y += l ? step : step * 0.5;
    }
  });
}

/** The three pieces of writing and the knob: what the kitchen player searches and touches. */
export function kitchenProps(writing: BreakersPuzzle['writing']) {
  const group = new THREE.Group();
  const stoveCard = sheet('writing.stove', 0.23, 0.17, flat(paper(writing.stove, 640, 473, '#f1e7cf')));
  stoveCard.position.set(-0.02, 1.0, -1.9);
  stoveCard.rotation.x = -0.22;

  const fridgeNote = sheet('writing.fridge', 0.21, 0.16, flat(paper(writing.fridge, 600, 457, '#f3d977')), 0.0015);
  fridgeNote.position.set(2.06, 1.0, -1.335);
  fridgeNote.rotation.z = -0.05;
  const magnet = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.016, 0.01, 24), new THREE.MeshStandardMaterial({ color: 0xa4502f, roughness: 0.35 }));
  magnet.rotation.x = Math.PI / 2;
  magnet.position.set(2.063, 1.066, -1.329);

  // Small and tucked under the hood: found by walking up to the stove, not from the doorway.
  const hoodNote = sheet('writing.hood', 0.095, 0.095, flat(paper(writing.hood, 270, 270, '#ecd9a0')), 0.001);
  hoodNote.position.set(-0.33, 1.17, -1.978);
  hoodNote.rotation.set(-0.05, 0, 0.07);

  // A raised panel in the hood's own green. It also covers where an earlier note was baked into the hood.
  const moulding = new THREE.Mesh(
    new RoundedBoxGeometry(0.46, 0.112, 0.012, 4, 0.005),
    new THREE.MeshStandardMaterial({ color: 0x2f4a44, roughness: 0.5, emissive: 0x2f4a44, emissiveIntensity: 0.035 }),
  );
  moulding.position.set(0, 1.779, -1.469);
  group.add(moulding);

  const hoodLamp = new THREE.Mesh(
    new THREE.SphereGeometry(0.011, 16, 12),
    new THREE.MeshStandardMaterial({ color: 0x4a0d08, emissive: 0xff2a10, emissiveIntensity: 0, roughness: 0.3 }),
  );
  hoodLamp.position.set(0.27, 1.775, -1.465);

  // The one knob that turns: larger than its neighbours, in the room's rust accent.
  const knob = new THREE.Group();
  knob.name = 'stove.knob';
  const red = new THREE.MeshPhysicalMaterial({ color: 0x9c3f22, roughness: 0.35, clearcoat: 0.5, emissive: 0x9c3f22, emissiveIntensity: 0.12 });
  const cream = new THREE.MeshStandardMaterial({ color: 0xf6ecd8, roughness: 0.5, emissive: 0xf6ecd8, emissiveIntensity: 0.15 });
  const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.029, 0.033, 0.042, 40), red);
  disc.rotation.x = Math.PI / 2;
  disc.position.z = 0.021;
  const grip = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.056, 0.014), red);
  grip.position.z = 0.047;
  const pointer = new THREE.Mesh(new THREE.BoxGeometry(0.004, 0.02, 0.001), cream);
  pointer.position.set(0, 0.016, 0.0545);
  knob.add(disc, grip, pointer);
  knob.position.set(0.175, 0.826, -1.374);

  group.add(stoveCard, fridgeNote, magnet, hoodNote, hoodLamp, knob);
  return { group, stoveCard, fridgeNote, hoodNote, hoodLamp, knob };
}

const SWEEP = Math.PI * 1.4;
/** Needle rotation for a load. A little past the end is allowed: that is what an overload looks like. */
export const needleAngle = (load: number) => SWEEP / 2 - (Math.min(load, DIAL_MAX + 0.7) / DIAL_MAX) * SWEEP;

/** The gauge, its two lamps, the brass plate, the burn mark and the paper labels. */
export function panelProps(switchX: readonly number[], { green, writing }: BreakersPuzzle) {
  const group = new THREE.Group();
  const brass = new THREE.MeshStandardMaterial({ color: 0xb08d57, metalness: 0.85, roughness: 0.35, emissive: 0x3a2a12, emissiveIntensity: 0.25 });
  const S = 1024;
  const face = canvas(S, S, (c) => {
    c.translate(S / 2, S / 2);
    c.fillStyle = '#f1e7cf';
    c.beginPath();
    c.arc(0, 0, S / 2, 0, 7);
    c.fill();
    const at = (v: number) => -Math.PI / 2 - needleAngle(v);
    const arc = (from: number, to: number, colour: string) => {
      c.strokeStyle = colour;
      c.lineWidth = 62;
      c.beginPath();
      c.arc(0, 0, 400, at(from), at(to));
      c.stroke();
    };
    arc(green - 0.5, green + 0.5, '#2f8a4c');
    arc(green + 0.5, DIAL_MAX, '#b23320');
    c.strokeStyle = c.fillStyle = '#1d1c1a';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    for (let v = 0; v <= DIAL_MAX; v++) {
      const major = v % 5 === 0;
      const a = at(v);
      c.lineWidth = major ? 14 : 7;
      c.beginPath();
      c.moveTo(Math.cos(a) * 432, Math.sin(a) * 432);
      c.lineTo(Math.cos(a) * (major ? 350 : 380), Math.sin(a) * (major ? 350 : 380));
      c.stroke();
      if (major) {
        c.font = `bold 92px ${PRINT}`;
        c.fillText(String(v), Math.cos(a) * 278, Math.sin(a) * 278);
      }
    }
  });
  const R = 0.165;
  const dial = new THREE.Group();
  dial.name = 'dial';
  const back = new THREE.Mesh(new THREE.CylinderGeometry(R + 0.012, R + 0.018, 0.04, 64), brass);
  back.rotation.x = Math.PI / 2;
  const rim = new THREE.Mesh(new THREE.TorusGeometry(R + 0.006, 0.011, 16, 72), brass);
  rim.position.z = 0.024;
  const disc = new THREE.Mesh(new THREE.CircleGeometry(R, 72), flat(face, 0.22, 0.6));
  disc.position.z = 0.0205;
  const needle = new THREE.Group();
  const black = new THREE.MeshStandardMaterial({ color: 0x16120f, roughness: 0.5 });
  const blade = new THREE.Mesh(new THREE.ConeGeometry(0.0055, R * 0.86, 4), black);
  blade.scale.z = 0.3;
  blade.position.y = R * 0.36;
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.016, 0.01, 32), brass);
  hub.rotation.x = Math.PI / 2;
  needle.add(blade, hub);
  needle.position.z = 0.03;
  dial.add(back, rim, disc, needle);
  dial.position.set(0.94, 1.56, -2.478);
  group.add(dial);

  const lamp = (text: string, x: number, colour: number) => {
    const material = new THREE.MeshStandardMaterial({ color: new THREE.Color(colour).multiplyScalar(0.25), emissive: colour, emissiveIntensity: 0, roughness: 0.25 });
    const lens = new THREE.Mesh(new THREE.SphereGeometry(0.017, 24, 16), material);
    lens.scale.z = 0.6;
    lens.position.set(x, 1.325, -2.472);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.019, 0.005, 12, 32), brass);
    ring.position.copy(lens.position);
    const tag = sheet(`tag.${text}`, 0.07, 0.024, flat(
      canvas(280, 96, (c) => {
        c.fillStyle = '#1f2a29';
        c.fillRect(0, 0, 280, 96);
        c.fillStyle = '#efe4d2';
        c.font = `bold 60px ${PRINT}`;
        c.textAlign = 'center';
        c.textBaseline = 'middle';
        c.fillText(text, 140, 51);
      }), 0.3), 0.003);
    tag.position.set(x + (x < 0.94 ? -0.066 : 0.066), 1.325, -2.482);
    group.add(lens, ring, tag);
    return material;
  };
  const low = lamp('LOW', 0.875, 0xffb347);
  const high = lamp('HIGH', 1.005, 0xff3a1c);

  const plate = sheet('writing.plate', 0.46, 0.19, flat(
    canvas(1240, 512, (c) => {
      c.fillStyle = '#b8955c';
      c.fillRect(0, 0, 1240, 512);
      for (let i = 0; i < 500; i++) {
        c.fillStyle = `rgba(${i % 2 ? '255,230,170' : '70,45,15'},.05)`;
        c.fillRect(0, Math.random() * 512, 1240, 1);
      }
      c.fillStyle = '#2a1d0c';
      c.textAlign = 'center';
      c.font = `bold 84px ${PRINT}`;
      c.fillText(writing.plate[0]!, 620, 104);
      c.font = `bold 62px ${PRINT}`;
      let y = 196;
      for (const text of writing.plate.slice(1)) for (const l of wrap(c, text, 1160)) (c.fillText(l, 620, y), (y += 74));
    }), 0.2, 0.45, 0.2), 0.004);
  plate.position.set(0.94, 1.18, -2.488);
  group.add(plate);

  const scorch = (() => {
    const mark = new THREE.Mesh(
      new THREE.PlaneGeometry(0.105, 0.17),
      new THREE.MeshStandardMaterial({
        map: canvas(256, 416, (c) => {
          for (let k = 0; k < 46; k++) {
            const a = Math.random() * 7;
            const d = Math.random() ** 0.7;
            const x = 128 + Math.cos(a) * d * 52;
            const y = 190 + Math.sin(a) * d * 105 - d * 26;
            const r = 26 + Math.random() * 34;
            const g = c.createRadialGradient(x, y, 0, x, y, r);
            g.addColorStop(0, k % 5 ? 'rgba(8,5,3,.42)' : 'rgba(96,48,16,.38)');
            g.addColorStop(1, 'rgba(8,5,3,0)');
            c.fillStyle = g;
            c.fillRect(0, 0, 256, 416);
          }
        }),
        transparent: true,
        roughness: 1,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -4,
      }),
    );
    mark.position.set(0, 1.465, -2.4585);
    group.add(mark);
    return mark;
  })();
  /** Puts the burn mark behind this switch. */
  const burn = (index: number) => {
    scorch.visible = index >= 0;
    scorch.position.x = switchX[index] ?? 0;
  };

  // Round tags in a plain face, so a switch's number is never taken for a reading on the dial.
  switchX.forEach((x, i) => {
    const map = canvas(128, 128, (c) => {
      c.fillStyle = '#e9e0cc';
      c.beginPath();
      c.arc(64, 64, 60, 0, 7);
      c.fill();
      c.fillStyle = '#1f2a29';
      c.font = '700 88px system-ui, "Helvetica Neue", Arial, sans-serif';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText(String(i + 1), 64, 70);
    });
    const tag = new THREE.Mesh(new THREE.CircleGeometry(0.0135, 32), flat(map, 0.3, 0.5));
    tag.position.set(x, 1.586, -2.459);
    group.add(tag);
  });

  const labels = switchX.map((x, i) => {
    const el = document.createElement('canvas');
    el.width = 320;
    el.height = 288;
    const map = new THREE.CanvasTexture(el);
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = 8;
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(0.0565, 0.0505), flat(map, 0.18));
    // Large enough to write on, and over the small strips that came with the panel.
    mesh.position.set(x, 1.3455, -2.4545);
    const frame = new THREE.Mesh(new THREE.BoxGeometry(0.0605, 0.0545, 0.004), new THREE.MeshStandardMaterial({ color: 0x3a2415, emissive: 0x3a2415, emissiveIntensity: 0.12, roughness: 0.7 }));
    frame.position.set(x, 1.3455, -2.457);
    group.add(frame);
    mesh.name = `label.${i}`;
    group.add(mesh);
    const write = (text: string) => {
      const c = el.getContext('2d')!;
      c.fillStyle = '#efe4c8';
      c.fillRect(0, 0, 320, 288);
      c.strokeStyle = 'rgba(60,70,110,.28)';
      c.lineWidth = 3;
      c.beginPath();
      c.moveTo(24, 206);
      c.lineTo(296, 206);
      c.stroke();
      c.fillStyle = '#26304f';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.font = '700 112px Caveat, "Segoe Print", cursive';
      c.fillText(text, 160, 152, 300);
      map.needsUpdate = true;
    };
    write('');
    return { mesh, write };
  });
  return { group, needle, low, high, plate, labels, burn };
}

/** Handwriting has to be loaded before it is drawn on a canvas. Never rejects. */
export const loadHandwriting = () =>
  Promise.all([document.fonts.load('600 48px Caveat', 'Grandma'), document.fonts.load('700 48px Caveat', 'Grandma')]).catch(() => undefined);
