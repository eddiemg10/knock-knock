/**
 * Two real browsers, a real WebRTC connection, and a relay on localhost.
 * Run with `npm run e2e`, or one part alone: `npm run e2e -- tools`, `-- opening` (with voice), `-- breakers`, `-- level`, `-- watch`, `-- relay` or `-- blocked`. Needs Playwright and Chromium installed globally.
 */
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';
import { startRelay } from './relay.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
const root = fileURLToPath(new URL('..', import.meta.url));
const TIMEOUT = 15_000;

const cleanups = [];
let cleaning = null;
/** Undo everything, newest first. Safe to call twice. */
const cleanup = () =>
  (cleaning ??= (async () => {
    for (const undo of cleanups.reverse()) await undo().catch((error) => console.error('cleanup:', error.message));
  })());
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => void cleanup().then(() => process.exit(130)));

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json' };
/** Not `vite preview`: that exits on SIGTERM by itself, before our cleanup is done. */
async function serve(dir) {
  const server = createServer(async (request, response) => {
    const path = normalize(new URL(request.url, 'http://localhost').pathname);
    const file = join(dir, path === '/' ? 'index.html' : path);
    try {
      const body = await readFile(file);
      response.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' }).end(body);
    } catch {
      response.writeHead(404).end();
    }
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  cleanups.push(async () => (server.closeAllConnections(), server.close()));
  return `http://127.0.0.1:${server.address().port}/`;
}

/** How loud the other player's voice is right now, measured from the track itself. */
const loudness = (page) =>
  page.evaluate(async () => {
    const receivers = window.peerConnections.filter((c) => c.connectionState === 'connected').flatMap((c) => c.getReceivers());
    const tracks = receivers.map((r) => r.track).filter((t) => t.kind === 'audio' && t.readyState === 'live');
    if (!tracks.length) return null;
    const ctx = new AudioContext();
    await ctx.resume();
    const meter = ctx.createAnalyser();
    ctx.createMediaStreamSource(new MediaStream(tracks)).connect(meter);
    const data = new Float32Array(meter.fftSize);
    let peak = 0;
    for (let i = 0; i < 60; i++) {
      await new Promise((resolve) => setTimeout(resolve, 50));
      meter.getFloatTimeDomainData(data);
      peak = Math.max(peak, ...data.map(Math.abs));
    }
    await ctx.close();
    return peak;
  });
/** How many voices can really be heard here. Each track by itself, because one that was taken back stays around in silence. */
const voicesHeard = (page) =>
  page.evaluate(async () => {
    const tracks = window.peerConnections.filter((c) => c.connectionState === 'connected').flatMap((c) => c.getReceivers()).map((r) => r.track).filter((t) => t.kind === 'audio' && t.readyState === 'live');
    const ctx = new AudioContext();
    await ctx.resume();
    const meters = tracks.map((track) => {
      const meter = ctx.createAnalyser();
      ctx.createMediaStreamSource(new MediaStream([track])).connect(meter);
      return { meter, data: new Float32Array(meter.fftSize), peak: 0 };
    });
    for (let i = 0; i < 60; i++) {
      await new Promise((resolve) => setTimeout(resolve, 50));
      for (const m of meters) {
        m.meter.getFloatTimeDomainData(m.data);
        m.peak = Math.max(m.peak, ...m.data.map(Math.abs));
      }
    }
    await ctx.close();
    return meters.map((m) => m.peak);
  });
/** How loud this page's own sound is where it leaves for the speakers. The test pages play nothing but the voice this way. */
const spoken = async (page) => Math.max(0, ...(await speakers(page)));
/** The same for each voice by itself. */
const speakers = (page) =>
  page.evaluate(async () => {
    const peaks = window.speakerMeters.map(() => 0);
    for (let i = 0; i < 60; i++) {
      await new Promise((resolve) => setTimeout(resolve, 50));
      window.speakerMeters.forEach((meter, i) => {
        const data = new Float32Array(meter.fftSize);
        meter.getFloatTimeDomainData(data);
        peaks[i] = Math.max(peaks[i] ?? 0, ...data.map(Math.abs));
      });
    }
    return peaks;
  });
const radioEffect = ({ page }) => page.locator('.game[data-voice-effect="true"]').waitFor();
const voiceTracks = (page) =>
  page.evaluate(() => window.peerConnections.flatMap((c) => c.getReceivers()).filter((r) => r.track.kind === 'audio').length);
/** Work out a tin's code the way players do: its pictures, counted in the other room. */
async function codeFor(page, otherPage) {
  const hanging = (await otherPage.getByText('Hanging up:').textContent()).split(/\s+/);
  const wheels = await page.locator('[data-wheel]').allTextContents();
  const code = wheels.map((text) => hanging.filter((picture) => picture === text.split(':')[0]).length);
  assert.ok(code.length === 3 && code.every((n) => n > 0), `the other room holds the answer: ${wheels} in ${hanging}`);
  return code;
}
/** Dial a tin and try it. */
async function openTin(page, code) {
  for (const [i, n] of code.entries()) for (let k = 0; k < n; k++) await page.locator(`[data-wheel="${i}"]`).click();
  await page.locator('button[data-tin]').click();
  await page.locator('.debug-scene[data-tin="true"]').waitFor();
}

/** A real network block takes the browser 20 seconds or so to give up on. */
async function blocked(browser, base) {
  await step('13 a blocked connection says what to try, and trying again works', async () => {
    const a = await newPlayer(browser, 'A3');
    const b = await newPlayer(browser, 'B3');
    // Throw away every address the other side offers, until the test lifts the block.
    for (const { context } of [a, b])
      await context.addInitScript(() => {
        window.blocked = true;
        const strip = (sdp) => sdp.replace(/a=candidate:.*\r\n/g, '');
        window.RTCPeerConnection = class extends RTCPeerConnection {
          addIceCandidate(candidate) {
            return window.blocked ? Promise.resolve() : super.addIceCandidate(candidate);
          }
          setRemoteDescription(d) {
            return super.setRemoteDescription(window.blocked ? { type: d.type, sdp: strip(d.sdp) } : d);
          }
        };
      });
    await openAsTester(a.page, `${base}?text`);
    await a.page.getByRole('button', { name: 'Start in the living room' }).click();
    await says(a.page, 'Waiting for the other player');
    await arrive(b.page, a.page.url());
    await Promise.any([a, b].map(({ page }) => says(page, 'uses a VPN, turn it off', 50_000))).catch((e) => assert.fail(e.errors.join('\n')));
    const start = performance.now();
    const stuck = (await bar(a.page).getByText('uses a VPN').count()) ? a : b;
    assert.match(await bar(stuck.page).locator('details').textContent(), /network (same|unknown); you offered host.*they offered host.*relay not set up/);
    for (const { page } of [a, b]) await page.evaluate(() => (window.blocked = false));
    await stuck.page.getByRole('button', { name: 'Allow microphone and try again' }).click();
    await letIn(a.page);
    await Promise.all([playing(a.page), playing(b.page)]);
    await Promise.all([a.context.close(), b.context.close()]);
    return `connected ${Math.round(performance.now() - start)} ms after the block was lifted`;
  });
}

async function opening(browser, base) {
  const a = await newPlayer(browser, 'A2');
  const b = await newPlayer(browser, 'B2');
  let codes;
  await step('9 the opening: knocks cross the door, and nobody is heard before both tins are open', async () => {
    await openAsTester(a.page, `${base}?text`);
    await a.page.getByRole('button', { name: 'Start in the living room' }).click();
    await says(a.page, 'Waiting for the other player');
    await comeIn(a.page, b.page);
    await Promise.all([playing(a.page), playing(b.page)]);
    for (let i = 0; i < 5; i++) {
      await b.page.locator('[data-knock]').click();
      await b.page.waitForTimeout(120);
    }
    await a.page.locator('[data-heard="5"]').waitFor();
    assert.equal(await b.page.locator('[data-heard]').getAttribute('data-heard'), '0', 'your own knocks are not heard back');
    await a.page.locator('[data-switch="0"]').click();
    assert.ok((await switches(a.page))[0], 'the covered panel does not react');
    const [codeA, codeB] = [await codeFor(a.page, b.page), await codeFor(b.page, a.page)];
    codes = codeB;
    assert.equal(await a.page.locator('.debug-scene ol').textContent(), await b.page.locator('.debug-scene ol').textContent(), 'the same drawing in both rooms');
    await openTin(a.page, codeA);
    await a.page.getByText('Nobody has picked up the other one yet').waitFor();
    await a.page.waitForTimeout(1500);
    assert.equal(await voiceTracks(b.page), 0, 'no voice is sent while one tin is shut');
    return `a random game, tins ${codeA.join('')} and ${codeB.join('')}`;
  });
  await step('10 both tins open: each hears the other, a third person hears nothing', async () => {
    await openTin(b.page, codes);
    await Promise.all([a, b].map(({ page }) => page.locator('.game[data-voice="true"]').waitFor()));
    const [toA, toB] = await Promise.all([loudness(a.page), loudness(b.page)]);
    assert.ok(toA > 0.01 && toB > 0.01, `silent: ${toA}, ${toB}`);
    await Promise.all([a, b].map(radioEffect));
    const effect = await Promise.all([spoken(a.page), spoken(b.page)]);
    assert.ok(effect.every((n) => n > 0.01), `the radio effect is silent: ${effect}`);
    const c = await newPlayer(browser, 'C2');
    await arrive(c.page, a.page.url());
    await says(c.page, 'already has two players');
    await c.page.waitForTimeout(1500);
    assert.equal(await voiceTracks(c.page), 0);
    await c.context.close();
    return `peaks ${toA.toFixed(2)} and ${toB.toFixed(2)}`;
  });
  await step('11 mute is silent, and voice comes back after either one reloads', async () => {
    await a.page.locator('body').press('m');
    await a.page.getByRole('button', { name: 'Microphone off' }).waitFor();
    assert.ok(await a.page.locator('.mic.muted').isVisible(), 'muted shows without words');
    await b.page.waitForTimeout(2000); // what was already on its way still plays, longer on a busy machine
    assert.ok((await loudness(b.page)) < 0.005, 'muted');
    await a.page.getByRole('button', { name: 'Microphone off' }).click();
    for (const { page } of [b, a]) {
      await page.reload();
      await Promise.all([playing(a.page), playing(b.page)]);
      await Promise.all([a, b].map((p) => p.page.locator('.game[data-voice="true"]').waitFor()));
      await Promise.all([a, b].map(radioEffect));
      const heard = await Promise.all([loudness(a.page), loudness(b.page)]);
      assert.ok(heard.every((n) => n > 0.01), `after a reload: ${heard}`);
    }
  });
  await step('12 a player who refuses the microphone can type', async () => {
    await b.context.addInitScript(() => (navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException('no', 'NotAllowedError'))));
    await b.page.reload();
    await Promise.all([playing(a.page), playing(b.page)]);
    await b.page.getByText('The microphone is blocked').waitFor();
    await b.page.locator('h2').click();
    await b.page.keyboard.press('Enter');
    await b.page.locator('.radio-say input').fill('<b>hello</b>');
    await b.page.keyboard.press('Enter');
    await a.page.locator('.radio-captions p', { hasText: 'Radio: <b>hello</b>' }).waitFor();
    // With fingers there is no Enter key to start with, so a button appears.
    await b.page.locator('h2').dispatchEvent('pointerdown', { pointerType: 'touch' });
    await b.page.getByRole('button', { name: 'Type', exact: true }).dispatchEvent('click');
    await b.page.locator('.radio-say input').fill('by touch');
    await b.page.keyboard.press('Enter');
    await a.page.locator('.radio-captions p', { hasText: 'Radio: by touch' }).waitFor();
    // The key starts in the wrong room, and so does the card.
    await a.page.locator('[data-cover]').click();
    await b.page.locator('[data-slide="key"]').click();
    await a.page.locator('.debug-scene[data-key="true"]').waitFor();
    assert.equal(await scene(a.page, 'living').getAttribute('data-panel'), 'false', 'no key, no panel');
    await a.page.locator('[data-slide="card"]').click();
    await b.page.locator('[data-card]').filter({ hasText: 'Blank' }).waitFor();
    assert.ok(await a.page.locator('[data-card]').isHidden(), 'the card has left the living room');
    await a.page.locator('[data-cover]').click();
    await a.page.locator('.debug-scene[data-panel="true"]').waitFor();
    await a.page.locator('[data-switch="0"]').click();
    await a.page.locator('[data-switch="0"][aria-pressed="false"]').waitFor();
  });
  await Promise.all([a.context.close(), b.context.close()]);
}

const phone = { viewport: { width: 390, height: 844 }, isMobile: true };
async function hints(browser, base) {
  const a = await newPlayer(browser, 'A4');
  const b = await newPlayer(browser, 'B4');
  const icon = (page) => page.locator('.hint:visible');
  const card = (page, text) => page.locator('.hint-card:not([hidden])', { hasText: text }); // a closed one is still fading for a moment
  const h = (page) => page.keyboard.press('h');
  const y = (page) => page.keyboard.press('y');
  const n = (page) => page.keyboard.press('n');
  const none = async (page) => assert.equal(await card(page, '').count(), 0, 'no card');
  await step('14 opening hints: alone, only after the wait, behind a yes, and rereadable', async () => {
    await openAsTester(a.page, `${base}?text`);
    await a.page.getByRole('button', { name: 'Start in the living room' }).click();
    await says(a.page, 'Waiting for the other player');
    await comeIn(a.page, b.page);
    await Promise.all([playing(a.page), playing(b.page)]);
    await b.page.locator('[data-knock]').click();
    await h(a.page);
    assert.equal(await icon(a.page).count(), 0, 'nothing yet');
    await Promise.all([icon(a.page).waitFor(), icon(b.page).waitFor()]);
    await y(a.page);
    await none(a.page); // yes means nothing until the question is on screen
    await h(a.page);
    await card(a.page, 'Do you want a hint?').waitFor();
    assert.equal(await card(a.page, 'to be counted').count(), 0, 'not without a yes');
    await n(a.page);
    await none(a.page);
    await h(a.page);
    await y(a.page);
    await card(a.page, 'to be counted').waitFor();
    await none(b.page);
    await h(a.page);
    await none(a.page);
    await h(a.page);
    await card(a.page, 'to be counted').waitFor();
    await h(a.page);
  });
  await step('15 breaker hints: the partner is always asked, can say no, and both get the line', async () => {
    const [codeA, codeB] = [await codeFor(a.page, b.page), await codeFor(b.page, a.page)];
    await openTin(a.page, codeA);
    await openTin(b.page, codeB);
    await a.page.waitForTimeout(300);
    assert.equal(await icon(a.page).count(), 0, 'a new puzzle starts without hints');
    await b.page.locator('[data-slide="key"]').click();
    await a.page.locator('.debug-scene[data-key="true"]').waitFor();
    await a.page.locator('[data-cover]').click();
    await Promise.all([icon(a.page).waitFor(), icon(b.page).waitFor()]);
    await h(a.page);
    await none(b.page); // looking at the question is not asking
    await y(a.page);
    await card(b.page, 'The other player wants a hint').waitFor();
    await card(a.page, 'Waiting for their answer').waitFor();
    await n(b.page);
    await none(b.page);
    await card(a.page, 'would like to keep trying').waitFor();
    await y(a.page);
    await card(b.page, 'The other player wants a hint').waitFor();
    await n(a.page);
    await card(b.page, 'The other player wants a hint').waitFor({ state: 'detached' });
    await h(a.page);
    await y(a.page);
    await card(b.page, 'The other player wants a hint').waitFor();
    await b.page.reload();
    await card(b.page, 'The other player wants a hint').waitFor(); // still asked after a reload
    await b.page.getByRole('button', { name: 'Yes' }).click();
    await Promise.all([a, b].map(({ page }) => card(page, 'never wrote a note without').waitFor()));
  });
  await step('16 the next request shows even while the partner still has the last hint open', async () => {
    await Promise.all([a, b].map(({ page }) => card(page, 'Do you want the next hint?').waitFor()));
    await y(a.page);
    await card(b.page, 'The other player wants a hint').waitFor();
    await y(b.page);
    await Promise.all([a, b].map(({ page }) => card(page, 'Each switch wakes').waitFor()));
  });
  await step('17 the same by touch, on two phones', async () => {
    const touch = { ...phone, hasTouch: true };
    const [c, d] = [await newPlayer(browser, 'C5', touch), await newPlayer(browser, 'D5', touch)];
    await openAsTester(c.page, `${base}?text&skip`);
    await c.page.getByRole('button', { name: 'Start in the living room' }).tap();
    await says(c.page, 'Waiting for the other player');
    await comeIn(c.page, d.page);
    await Promise.all([playing(c.page), playing(d.page)]);
    await c.page.locator('[data-switch="0"]').tap();
    await icon(c.page).tap();
    await c.page.getByRole('button', { name: 'Yes' }).tap();
    await d.page.getByRole('button', { name: 'Yes' }).tap();
    await Promise.all([c, d].map(({ page }) => card(page, 'never wrote a note without').waitFor()));
    await icon(d.page).tap();
    await none(d.page);
    await icon(d.page).tap();
    await card(d.page, 'never wrote a note without').waitFor();
    await Promise.all([c.context.close(), d.context.close()]);
  });
  await Promise.all([a.context.close(), b.context.close()]);
}

/** In the player's own room: once the candles are lit, the kitchen also has the last photo's room ready, out of sight. */
const lvl = (page, key) => page.locator(`.game > :not(.finale) [data-level="${key}"], .game > [data-level="${key}"]`);
/** What a line of the text rooms says after its heading, as rows of words. */
const rows = async (page, key) => (await lvl(page, key).textContent()).replace(/^[^:]*: /, '').split('; ').map((row) => row.split(' '));
const press = async (page, key, times = 1) => {
  for (let i = 0; i < times; i++) await lvl(page, key).click();
};
const orders = (list) => (list.length < 2 ? [list] : list.flatMap((x, i) => orders(list.toSpliced(i, 1)).map((rest) => [x, ...rest])));
const only = (found, what) => (assert.equal(found.length, 1, `${what}: ${found.length} answers`), found[0]);

/** Everything after the breakers, each answer worked out from what the two pages say and nothing else. */
async function level(browser, base) {
  const a = await newPlayer(browser, 'A6');
  const b = await newPlayer(browser, 'B6');
  const [living, kitchen] = [a.page, b.page];
  const slide = async (from, to, item) => {
    await from.locator(`[data-slide="${item}"]`).click();
    await to.locator(`[data-slide="${item}"]:visible`).waitFor();
  };
  await step('20 the card, in a game started at the breakers', async () => {
    await openAsTester(living, `${base}?text&skip&seed=1`);
    await living.getByRole('button', { name: 'Start in the living room' }).click();
    await says(living, 'Waiting for the other player');
    await comeIn(living, kitchen);
    await Promise.all([playing(living), playing(kitchen)]);
    await liftFirstTime(living, kitchen);
    await solve(living, kitchen);
    assert.equal(await lvl(kitchen, 'cupboard').count(), 0, 'the cupboard waits for the card');
    await kitchen.locator('[data-place]').click();
    for (const n of await flamesFor(living, kitchen)) await kitchen.locator(`[data-flame="${n}"]`).click();
    await lvl(kitchen, 'cupboard').waitFor();
  });
  await step('21 the photos open the cupboard, and the rose key the desk', async () => {
    const [photos, marks] = [await rows(living, 'photos'), await rows(kitchen, 'marks')];
    await press(kitchen, 'cupboard');
    await lvl(kitchen, 'cupboard').filter({ hasText: 'still shut' }).waitFor();
    for (let i = 0; i < 4; i++) {
      const wheel = lvl(kitchen, `wheel-${i}`);
      const year = (await wheel.textContent()).split(':')[0];
      const mark = marks.find((m) => m[2] === year);
      const cake = only(photos.filter((x) => x[0] === mark[0] && x[1] === mark[1]), `photo for ${year}`)[2];
      for (let k = 0; k < 6 && !(await wheel.textContent()).endsWith(cake); k++) {
        const before = await wheel.textContent();
        await wheel.click();
        await kitchen.waitForFunction(([key, old]) => document.querySelector(`[data-level="${key}"]`).textContent !== old, [`wheel-${i}`, before]);
      }
    }
    await press(kitchen, 'cupboard');
    await kitchen.locator('[data-slide="deskKey"]:visible').waitFor();
    assert.equal(await lvl(living, 'scales').count(), 0, 'the desk is still shut');
    await slide(kitchen, living, 'deskKey');
    await press(living, 'desk');
    await lvl(living, 'scales').waitFor();
  });
  await step('22 the cups: a wrong go keeps the scoops, they come out one by one, the right one opens the pages', async () => {
    const scales = (await lvl(living, 'scales').textContent()).replace('Scales: ', '').split('; ').map((row) => row.split(' = ').map((side) => side.split(' ')));
    const card = await kitchen.locator('[data-card]').textContent();
    const amounts = Object.fromEntries(['flour', 'sugar', 'milk'].map((dry) => [dry, Number(new RegExp(`${dry} (\\d+)`).exec(card)[1])]));
    const n = [1, 2, 3, 4, 5, 6, 7, 8];
    const worth = (cups, side) => side.reduce((sum, x) => sum + (x === 'rose' ? 1 : cups[x]), 0);
    const cups = only(
      n.flatMap((blue) => n.flatMap((striped) => n.flatMap((gold) => n.map((dotted) => ({ blue, striped, gold, dotted }))))).filter((c) => scales.every(([l, r]) => worth(c, l) === worth(c, r))),
      'cups',
    );
    const names = Object.keys(cups);
    const pairs = names.flatMap((x, i) => names.slice(i).map((y) => [x, y]));
    const scoop = async (into, pair) => {
      for (const cup of pair) await press(kitchen, `scoop-${into}-${cup}`);
    };
    for (const into of Object.keys(amounts)) await scoop(into, ['blue', 'blue']);
    await press(kitchen, 'cups-try');
    await lvl(kitchen, 'cups-try').filter({ hasText: 'puff of flour' }).waitFor();
    await lvl(kitchen, 'bowl-flour').filter({ hasText: 'blue blue' }).waitFor();
    for (const into of Object.keys(amounts)) for (let i = 0; i < 2; i++) await press(kitchen, `back-${into}`);
    for (const into of Object.keys(amounts)) await lvl(kitchen, `bowl-${into}`).filter({ hasText: 'empty' }).waitFor();
    for (const [into, amount] of Object.entries(amounts)) await scoop(into, only(pairs.filter(([x, y]) => cups[x] + cups[y] === amount), into));
    await press(kitchen, 'cups-try');
    await lvl(kitchen, 'mix').waitFor();
  });
  await step('23 the mixing order needs both rooms', async () => {
    const shots = (await lvl(living, 'snapshots').textContent()).split(': ')[1].split('; ').map((s) => s.split(' '));
    const order = [...only(shots.filter((s) => !shots.some((t) => t !== s && t[2] === s[0])), 'the first snapshot')];
    for (let next; (next = shots.find((s) => s[0] === order.at(-1))); ) order.push(...next.slice(1));
    assert.equal(new Set(order).size, 7);
    const put = async (list) => {
      for (const what of list) {
        await press(kitchen, `put-${what}`);
        await lvl(kitchen, `put-${what}`).filter({ hasText: 'Take out' }).waitFor();
      }
    };
    await put([...order].reverse());
    await press(kitchen, 'mix');
    await lvl(kitchen, 'mix').filter({ hasText: 'tries: 1' }).waitFor();
    await press(kitchen, `put-${order[6]}`);
    await lvl(kitchen, 'bowl').filter({ hasText: 'nothing' }).waitFor();
    await put(order);
    await press(kitchen, 'mix');
    await lvl(kitchen, 'pinch').waitFor();
    return order.join(' ');
  });
  await step('24 the secret ingredient: the two who are missing from the party', async () => {
    const jars = await kitchen.locator('[data-level^="jar-"]').allTextContents();
    const party = (await lvl(living, 'party').textContent()).replace('The party: ', '').split('; ');
    const missing = jars.flatMap((jar, i) => (party.includes(jar) ? [] : [i]));
    assert.deepEqual([jars.length, missing.length, party.filter((x) => x === 'empty chair').length], [12, 2, 2]);
    const take = async (i) => {
      await press(kitchen, `jar-${i}`);
      await lvl(kitchen, `jar-${i}`).filter({ hasText: '[down]' }).waitFor();
    };
    await take(missing[0]);
    await take(jars.findIndex((jar) => party.includes(jar)));
    await press(kitchen, 'pinch');
    await lvl(kitchen, 'pinch').filter({ hasText: 'tries: 1' }).waitFor();
    for (const i of missing) await take(i);
    await press(kitchen, 'pinch');
    await lvl(living, 'timer').waitFor();
  });
  await step('25 the oven: a player who reloads while holding has let go, and both together start it', async () => {
    const guide = (await rows(living, 'guide')).map(([name, at]) => [name, at.split(':').reduce((h, m) => h * 60 + Number(m), 0)]);
    const at = (name) => guide.findIndex(([x]) => x === name);
    const minutes = guide[at('play')][1] - guide[at('news') + 1][1];
    const dishes = (await rows(kitchen, 'dishes')).map((words) => [Number(words[2]), Number(words[3])]).sort((x, y) => x[0] - y[0]);
    const perMark = (dishes[1][1] - dishes[0][1]) / (dishes[1][0] - dishes[0][0]);
    const mark = dishes[0][0] + (minutes - dishes[0][1]) / perMark;
    await press(living, 'timer', minutes / 5);
    await lvl(living, 'timer').filter({ hasText: new RegExp(`: ${minutes}$`) }).waitFor();
    for (let i = 1; i <= mark; i++) {
      await press(kitchen, 'dial');
      await lvl(kitchen, 'dial').filter({ hasText: new RegExp(`: ${i}$`) }).waitFor();
    }
    for (const [page, other] of [[kitchen, living], [living, kitchen]]) {
      await press(page, 'hold');
      await lvl(page, 'hold').filter({ hasText: 'Let go' }).waitFor();
      await page.reload();
      await Promise.all([playing(living), playing(kitchen)]);
      await lvl(page, 'hold').filter({ hasText: 'Hold to start' }).waitFor();
      await press(other, 'hold');
      await lvl(other, 'hold').filter({ hasText: 'Let go' }).waitFor();
      assert.equal(await lvl(other, 'cake').count(), 0, 'one player alone cannot start it');
      await press(other, 'hold');
      await lvl(other, 'hold').filter({ hasText: 'Hold to start' }).waitFor();
    }
    await press(living, 'hold');
    await press(kitchen, 'hold');
    await lvl(kitchen, 'cake').waitFor();
    return `${minutes} minutes, mark ${mark}`;
  });
  await step('26 the icing arm: a slip costs only the last bit, a reload costs nothing, and the last line gets the candles out', async () => {
    const goal = lvl(kitchen, 'goal');
    const changed = async (press) => {
      const before = await goal.textContent();
      await press();
      await kitchen.waitForFunction((old) => document.querySelector('[data-level="goal"]').textContent !== old, before);
      return goal.textContent();
    };
    assert.equal(await lvl(living, 'goal').count(), 0, 'only the kitchen has the pattern');
    assert.match(await changed(() => press(living, 'ice')), /Line 1 of 3, flower 1, 0 slips/);
    assert.match(await changed(() => press(living, 'slip')), /Line 1 of 3, flower 1, 1 slips/);
    await living.reload();
    await Promise.all([playing(living), playing(kitchen)]);
    assert.match(await goal.textContent(), /Line 1 of 3, flower 1, 1 slips/);
    assert.equal(await kitchen.locator('[data-slide="candles"]:visible').count(), 0, 'no candles yet');
    let pulls = 1;
    while (!/All iced/.test(await goal.textContent())) {
      await changed(() => press(living, 'ice'));
      assert.ok(++pulls < 100, 'the picture never ends');
    }
    await kitchen.locator('[data-slide="candles"]:visible').waitFor();
    return `${/a (\w+)\./.exec(await goal.textContent())[1]}, ${pulls} flowers`;
  });
  await step('27 the candles go to the fire and back, and both blow them out', async () => {
    await slide(kitchen, living, 'candles');
    await press(living, 'light');
    await slide(living, kitchen, 'candles');
    await press(living, 'blow');
    await lvl(living, 'blow').filter({ hasText: 'Stop' }).waitFor();
    assert.ok(await bar(living).isHidden(), 'not over yet');
    await press(kitchen, 'blow');
    await Promise.all([living, kitchen].map((page) => page.locator('.debug-scene[data-won="true"]').first().waitFor()));
    // The film of the last photo comes first. The kitchen clicks it away, the living room watches it to the end.
    await kitchen.locator('.game.rolling').waitFor();
    await kitchen.waitForTimeout(2000);
    await kitchen.locator('.finale').click();
    await says(kitchen, 'Baked together');
    assert.ok(await living.locator('.game.rolling').isVisible(), 'one skips, the other goes on watching');
    await living.locator('.status:visible', { hasText: 'Baked together' }).waitFor({ timeout: 30_000 });
    for (const page of [living, kitchen]) {
      await page.getByRole('button', { name: 'Stay in the cabin' }).click();
      await playing(page); // the words take a moment to fade
    }
  });
  await Promise.all([a.context.close(), b.context.close()]);
}

/** A third browser that watches, in every order of coming and going. */
async function watch(browser, base) {
  const [a, b, c] = [await newPlayer(browser, 'A7'), await newPlayer(browser, 'B7'), await newPlayer(browser, 'C7')];
  // Times the work done 15 times a second for the spectator.
  for (const { context } of [a, b])
    await context.addInitScript(() => {
      window.reports = [];
      const every = window.setInterval;
      window.setInterval = (run, ms, ...rest) =>
        every(ms > 60 && ms < 70 ? () => {
          const start = performance.now();
          run();
          window.reports.push(performance.now() - start);
        } : run, ms, ...rest);
    });
  /** How long the living room's knock takes to be heard in the kitchen: the middle one of 15. */
  const actionTime = async () => {
    const times = [];
    for (let i = 0; i < 15; i++) {
      const heard = Number(await b.page.locator('[data-heard]').getAttribute('data-heard')) + 1;
      const arrival = b.page.evaluate((n) => new Promise((resolve) => {
        const node = document.querySelector('[data-heard]');
        new MutationObserver((_, self) => node.dataset.heard === String(n) && (self.disconnect(), resolve(performance.timeOrigin + performance.now()))).observe(node, { attributes: true });
      }), heard);
      const start = await a.page.evaluate(() => (document.querySelector('[data-knock]').click(), performance.timeOrigin + performance.now()));
      times.push((await arrival) - start);
      await a.page.waitForTimeout(110);
    }
    return times.sort((x, y) => x - y)[7];
  };
  let alone;
  const voices = (page, n) => page.waitForFunction((want) => document.querySelectorAll('.view[data-voice="true"]').length === want, n);
  const sign = (page) => page.locator('.watched-by:visible');
  const twoVoices = async () => {
    await voices(c.page, 2);
    const [heard, out] = await Promise.all([voicesHeard(c.page), speakers(c.page)]);
    assert.equal(out.filter((peak) => peak > 0.01).length, 2, `out of the spectator's speakers comes ${out}`);
    assert.equal(heard.filter((peak) => peak > 0.01).length, 2, `the spectator hears ${heard}`);
  };
  /** The spectator's copy of one room moves when that player does. */
  const follows = async (player, role, to) => {
    await scene(player.page, role).evaluate((node, y) => (node.scrollTop = y), to);
    await c.page.locator(`.debug-scene[data-role="${role}"][data-pose="${to}"]`).waitFor();
  };
  await step('30 someone who wants to watch gets nothing until the host agrees', async () => {
    await openAsTester(a.page, `${base}?text&seed=1`);
    await a.page.getByRole('button', { name: 'Start in the living room' }).click();
    await says(a.page, 'Waiting for the other player');
    await comeIn(a.page, b.page);
    await Promise.all([playing(a.page), playing(b.page)]);
    const codes = [await codeFor(a.page, b.page), await codeFor(b.page, a.page)];
    await openTin(a.page, codes[0]);
    await openTin(b.page, codes[1]);
    await Promise.all([a, b].map(({ page }) => page.locator('.game[data-voice="true"]').waitFor()));
    alone = await actionTime();
    await arrive(c.page, a.page.url(), { name: '<i>Kim</i>', watch: true });
    await a.page.getByText('<i>Kim</i> wants to watch and listen').waitFor();
    await says(c.page, 'Waiting for them to let you in');
    await c.page.waitForTimeout(1500);
    assert.equal(await voiceTracks(c.page), 0, 'no voice');
    assert.equal(await c.page.locator('.debug-scene').count(), 0, 'no room');
    assert.equal(await sign(b.page).count(), 0, 'not watched yet');
    await a.page.locator('h2').click();
    await a.page.keyboard.press('x');
    await says(c.page, "They'd rather not");
    await c.page.getByRole('button', { name: 'Ask again' }).click();
    await a.page.getByText('<i>Kim</i> wants to watch and listen').waitFor();
  });
  await step('31 let in, they see both rooms, hear both players, and both players know', async () => {
    await a.page.keyboard.press('l');
    await playing(c.page);
    await Promise.all(['living', 'kitchen'].map((role) => scene(c.page, role).waitFor()));
    await Promise.all([a, b].map(({ page }) => sign(page).waitFor()));
    await twoVoices();
    await follows(a, 'living', 40);
    await follows(b, 'kitchen', 55);
    await b.page.locator('[data-slide="key"]').click();
    await c.page.locator('.debug-scene[data-role="living"][data-key="true"]').waitFor();
    await a.page.locator('[aria-label="Label for switch 1"]').pressSequentially('kett');
    await c.page.locator('.debug-scene[data-role="living"][data-sees="kett"]').waitFor();
    await b.page.locator('h2').click();
    await b.page.keyboard.press('Enter');
    await b.page.locator('.radio-say input').fill('hello');
    await b.page.keyboard.press('Enter');
    await c.page.locator('.view[data-role="kitchen"] .radio-captions p', { hasText: 'hello' }).waitFor();
  });
  await step('32 the spectator changes nothing, and there is only one', async () => {
    const before = await scene(a.page, 'living').locator('[data-heard]').textContent();
    await scene(c.page, 'kitchen').locator('[data-knock]').dispatchEvent('click');
    await a.page.waitForTimeout(400);
    assert.equal(await scene(a.page, 'living').locator('[data-heard]').textContent(), before);
    const d = await newPlayer(browser, 'D7');
    await arrive(d.page, a.page.url(), { name: 'Late', watch: true });
    await says(d.page, 'already watching');
    await d.context.close();
    await c.page.locator('.views[data-focus="kitchen"]').waitFor(); // the press on that room made it bigger
    assert.ok(await scene(c.page, 'living').isHidden());
    await c.page.keyboard.press('1');
    await c.page.locator('.views[data-focus="living"]').waitFor();
    await c.page.keyboard.press('1');
    await c.page.locator('.views[data-focus="both"]').waitFor();
  });
  await step('33 anyone can reload, and everyone is back without being asked', async () => {
    let n = 60;
    for (const { page } of [c, b, a]) {
      await page.reload();
      await Promise.all([a, b, c].map((p) => playing(p.page)));
      await Promise.all([a, b].map((p) => sign(p.page).waitFor()));
      await twoVoices();
      await Promise.all([a, b].map((p) => p.page.locator('.game[data-voice="true"]').waitFor()));
      assert.ok((await Promise.all([a, b].map((p) => spoken(p.page)))).every((peak) => peak > 0.01), 'the players hear each other');
      await follows(a, 'living', (n += 5));
      await follows(b, 'kitchen', (n += 5));
      assert.equal(await a.page.locator('.visitor:visible').count(), 0, 'nobody is asked again');
    }
  });
  await step('34 what watching costs one player', async () => {
    const sent = (page) =>
      page.evaluate(async () => {
        const total = { quick: 0, packets: 0, voice: 0 };
        for (const c of window.peerConnections.filter((x) => x.connectionState === 'connected'))
          for (const r of (await c.getStats()).values()) {
            if (r.type === 'data-channel' && r.label === 'quick') (total.quick += r.bytesSent), (total.packets += r.messagesSent);
            if (r.type === 'outbound-rtp' && r.kind === 'audio') total.voice += r.bytesSent + (r.headerBytesSent ?? 0);
          }
        return total;
      });
    const walk = setInterval(() => void scene(b.page, 'kitchen').evaluate((node) => (node.scrollTop = 20 + Math.random() * 60)).catch(() => {}), 40);
    const [before] = [await sent(b.page), await b.page.waitForTimeout(5000)];
    const after = await sent(b.page);
    clearInterval(walk);
    const watched = await actionTime();
    const work = await b.page.evaluate(() => window.reports.reduce((sum, ms) => sum + ms, 0) / window.reports.length);
    const kbps = (bytes) => ((bytes * 8) / 5000).toFixed(1);
    assert.ok(after.packets > before.packets, 'movement is sent');
    return `movement ${kbps(after.quick - before.quick)} kbps in ${((after.packets - before.packets) / 5).toFixed(1)} messages a second before packet overhead, voice ${kbps((after.voice - before.voice) / 2)} kbps per listener; ${work.toFixed(3)} ms of work each time; a knock takes ${watched.toFixed(1)} ms to arrive, ${alone.toFixed(1)} ms with nobody watching`;
  });
  await step('35 when the spectator leaves, the players carry on and nothing more is sent', async () => {
    await c.context.close();
    await Promise.all([a, b].map(({ page }) => sign(page).waitFor({ state: 'detached' }).catch(() => assert.equal(1, 0, 'the sign stays'))));
    assert.ok((await bar(a.page).isHidden()) && (await bar(b.page).isHidden()), 'both still playing');
    assert.ok((await loudness(b.page)) > 0.01, 'and still talking');
  });
  await Promise.all([a.context.close(), b.context.close()]);
}

const results = [];
const pageErrors = [];
/** The second player and the spectator cannot reach each other, though both reach the host. */
async function relayedVoice(browser, base) {
  await step('36 a voice that cannot reach the spectator directly comes through the host', async () => {
    const [a, b, c] = [await newPlayer(browser, 'A9'), await newPlayer(browser, 'B9'), await newPlayer(browser, 'C9')];
    // B and C throw away the addresses in what the other one offers, known by its ICE name.
    const mine = { b: new Set(), c: new Set() };
    for (const [me, other, { context }] of [['b', 'c', b], ['c', 'b', c]]) {
      await context.exposeFunction('wrote', (name) => void mine[me].add(name));
      await context.exposeFunction('fromBlocked', (name) => mine[other].has(name));
      await context.addInitScript(() => {
        const iceName = (sdp) => /a=ice-ufrag:(.*)\r\n/.exec(sdp)?.[1];
        window.RTCPeerConnection = class extends RTCPeerConnection {
          async setLocalDescription(d) {
            await super.setLocalDescription(d);
            await window.wrote(iceName(this.localDescription.sdp));
          }
          async addIceCandidate(candidate) {
            if (!this.blocked) return super.addIceCandidate(candidate);
          }
          async setRemoteDescription(d) {
            this.blocked = await window.fromBlocked(iceName(d.sdp));
            return super.setRemoteDescription(this.blocked ? { type: d.type, sdp: d.sdp.replace(/a=candidate:.*\r\n/g, '') } : d);
          }
        };
      });
    }
    await openAsTester(a.page, `${base}?text&skip&seed=1`);
    await a.page.getByRole('button', { name: 'Start in the living room' }).click();
    await comeIn(a.page, b.page);
    await Promise.all([playing(a.page), playing(b.page)]);
    const hears = async () => {
      const start = performance.now();
      await c.page.waitForFunction(() => document.querySelectorAll('.view[data-voice="true"]').length === 2);
      const [links, out] = [await directLinks(c.page), await speakers(c.page)];
      assert.equal(links, 1, 'the spectator is connected to the host only');
      assert.equal(out.filter((peak) => peak > 0.01).length, 2, `out of the spectator's speakers comes ${out}`);
      return Math.round(performance.now() - start);
    };
    await arrive(c.page, a.page.url(), { name: 'Kim', watch: true });
    await a.page.getByText('Kim wants to watch').waitFor();
    await letIn(a.page);
    await playing(c.page);
    const first = await hears();
    assert.ok((await voicesHeard(b.page)).filter((peak) => peak > 0.01).length === 1, 'the players still hear each other');
    for (const who of [c, b, a]) {
      await who.page.reload();
      await Promise.all([a, b, c].map(({ page }) => playing(page)));
      await c.page.waitForTimeout(1000); // the old voice is gone by now
      await hears();
    }
    await Promise.all([a, b, c].map(({ context }) => context.close()));
    return `both voices heard, checked over 3 s, ${first} ms after coming in`;
  });
}

async function step(name, run) {
  const start = performance.now();
  let note = '';
  let error = null;
  try {
    note = (await run()) ?? '';
  } catch (caught) {
    error = caught;
  }
  results.push({ name, ok: !error });
  console.log(`${error ? 'FAIL' : 'pass'}  ${name}  [${Math.round(performance.now() - start)} ms]${note && `  ${note}`}`);
  if (error) console.log(`      ${String(error.message).split('\n').slice(0, 12).join('\n      ')}`);
}

/** Everything starts on, so the first lift trips after a second. Then clear the panel and lift again. */
async function liftFirstTime(living, kitchen) {
  await living.locator('[data-main]').click();
  await kitchen.locator('[data-appliance][data-on="true"]').first().waitFor();
  await kitchen.getByText('Everything stops').waitFor();
  for (let i = 0; i < 8; i++) await living.locator(`[data-switch="${i}"]`).click();
  await living.locator('[data-main]').click();
}

/** Set the panel to exactly these switches (counting from 1), then turn the stove knob. */
async function solve(living, kitchen) {
  const want = [2, 3, 6, 7, 8]; // the answer for ?seed=1
  const now = await switches(living);
  for (let i = 0; i < 8; i++) if (now[i] !== want.includes(i + 1)) await living.locator(`[data-switch="${i}"]`).click();
  await living.locator('[data-load="8"]').waitFor();
  await kitchen.locator('[data-knob]').click();
  for (const [page, role] of [[living, 'living'], [kitchen, 'kitchen']])
    await page.locator(`.debug-scene[data-role="${role}"][data-solved="true"]`).waitFor();
}

/** Work out the flames the way players do: the letter in one room, the heights of its animals in the other. */
async function flamesFor(living, kitchen) {
  const letter = (await living.locator('[data-letter]').textContent()).split('Drawn below: ')[1].split(' ');
  const chart = (await kitchen.locator('[data-growth]').textContent()).split(': ')[1].split(' ');
  const heights = [...new Set(letter)].sort((x, y) => chart.indexOf(x) - chart.indexOf(y));
  assert.ok(letter.length === 4 && heights.length === 3 && heights.every((animal) => chart.includes(animal)), `${letter} on ${chart}`);
  return letter.map((animal) => heights.indexOf(animal));
}

/** One person: their own browser context, so their own storage. */
async function newPlayer(browser, name, options = {}) {
  const context = await browser.newContext(options);
  // Keep hold of every peer connection, to check that the players really are connected through one.
  await context.addInitScript(() => {
    window.peerConnections = [];
    window.RTCPeerConnection = class extends RTCPeerConnection {
      constructor(...args) {
        super(...args);
        window.peerConnections.push(this);
      }
    };
    // And of everything that is sent to the speakers through Web Audio.
    window.speakerMeters = [];
    const connect = AudioNode.prototype.connect;
    AudioNode.prototype.connect = function (to, ...rest) {
      if (to instanceof AudioDestinationNode) {
        const meter = this.context.createAnalyser();
        connect.call(this, meter);
        window.speakerMeters.push(meter);
      }
      return connect.call(this, to, ...rest);
    };
  });
  const page = await context.newPage();
  page.setDefaultTimeout(TIMEOUT);
  page.on('pageerror', (error) => pageErrors.push(`${name}: ${error.message}`));
  page.on('console', (message) => {
    if (['warning', 'error'].includes(message.type())) console.log(`      [${name} console] ${message.text()}`);
  });
  return { name, page, context };
}

/** What someone who only came to play can and can't reach. */
async function testingTools(browser, base) {
  await step('0 the testing tools stay away until the password is typed, and only in that tab', async () => {
    const { page, context } = await newPlayer(browser, 'T');
    const box = page.getByLabel('Room code or link');
    const links = page.locator('.foot a');
    for (const path of ['', '?skip', '?solo', '?solo&at=oven', '?text&seed=1', 'voices.html']) {
      await page.goto(base + path);
      await box.waitFor();
      assert.equal(await links.count(), 0, `${path || 'the start page'} offers no tools`);
      assert.equal(await page.locator('.solo-page').count(), 0, `${path} does not open`);
    }
    await page.goto(`${base}?skip&seed=1`);
    await page.getByRole('button', { name: 'Start in the living room' }).click();
    await page.waitForFunction(() => Object.keys(sessionStorage).some((key) => key.startsWith('host:')));
    const save = await page.evaluate(() => JSON.parse(sessionStorage.getItem(Object.keys(sessionStorage).find((key) => key.startsWith('host:')))));
    assert.ok(save.state.seed !== 1 && save.state.opening.panelOpen === false, 'an ordinary new game');
    await page.goto(base);
    await box.fill('spy101');
    assert.deepEqual(await links.allTextContents(), ['Start at the breakers', 'Play both rooms alone', 'Radio voices']);
    assert.equal(await box.inputValue(), '');
    await page.getByRole('button', { name: 'Force the relay' }).click();
    await page.getByText('This copy of the game has no relay login.').waitFor();
    await page.reload();
    await page.getByRole('button', { name: 'Stop forcing the relay' }).click(); // kept for the tab
    await page.getByRole('button', { name: 'Force the relay' }).waitFor();
    assert.ok(await page.locator('.verdict').isHidden());
    await links.last().click();
    await page.getByRole('button', { name: 'Record' }).waitFor();
    await page.goto(base);
    await links.first().waitFor(); // still open in this tab
    await context.close();
    const other = await newPlayer(browser, 'T2');
    await other.page.goto(`${base}?solo&text`);
    await other.page.getByLabel('Room code or link').fill('spy101');
    await other.page.locator('.solo-page .debug-scene').nth(1).waitFor(); // straight to where the link was going
    await other.context.close();
  });
}

/** The address switches do nothing until the password is typed on the start page. */
async function openAsTester(page, url) {
  await page.goto(url);
  const box = page.getByLabel('Room code or link');
  const loaded = page.locator('.solo-page').or(box);
  await loaded.waitFor();
  if (await box.count()) await box.fill('Spy101'); // an iPad starts with a capital
}

/** Open the link like an invited friend, up to the moment the host is asked. They type the password too, because it lets `?text` through. */
async function arrive(page, url, { name = 'Sam', watch = false } = {}) {
  await page.goto(url);
  const input = page.getByLabel('Your name');
  const justWatch = page.getByRole('button', { name: 'Just watch' });
  assert.equal(await justWatch.count(), 0, 'watching is not offered');
  await input.fill('Spy101');
  await justWatch.waitFor();
  assert.equal(await input.inputValue(), '', 'the password is not left as the name');
  await input.fill(name);
  await page.getByRole('button', { name: watch ? 'Just watch' : 'Come in and play' }).click();
}
const letIn = (page) => page.getByRole('button', { name: 'Let them in' }).click();
async function comeIn(hostPage, page, options) {
  await arrive(page, hostPage.url(), options);
  await letIn(hostPage);
}

const scene = (page, role) => page.locator(`.debug-scene[data-role="${role}"]`);
const bar = (page) => page.locator('.status');
/** The status bar is hidden only while both players are connected. */
const playing = (page) => bar(page).waitFor({ state: 'hidden' });
const says = (page, text, timeout) => bar(page).filter({ hasText: text, visible: true }).waitFor({ timeout });
const directLinks = (page) => page.evaluate(() => window.peerConnections.filter((c) => c.connectionState === 'connected').length);
const switches = (page) =>
  page.locator('[data-switch]').evaluateAll((all) => all.map((s) => s.getAttribute('aria-pressed') === 'true'));
const appliances = (page) =>
  page.locator('[data-appliance]').evaluateAll((all) => Object.fromEntries(all.map((a) => [a.dataset.appliance, a.dataset.on])));
const changed = (before, after) => Object.keys(after).filter((id) => after[id] !== before[id]);

/** Flip a switch (counting from 1) and wait until an appliance in the kitchen changes. Returns what changed. */
async function flip(living, kitchen, number) {
  const index = number - 1;
  const before = await appliances(kitchen);
  const wasOn = (await switches(living))[index];
  assert.ok(Object.keys(before).length > 0, 'the kitchen shows appliances');
  const start = performance.now();
  await living.locator(`[data-switch="${index}"]`).click();
  await kitchen.waitForFunction(
    (old) => [...document.querySelectorAll('[data-appliance]')].some((a) => a.dataset.on !== old[a.dataset.appliance]),
    before,
    { polling: 'raf' },
  );
  const ms = Math.round(performance.now() - start);
  assert.equal((await switches(living))[index], !wasOn, `switch ${number} flipped in the living room`);
  return { ids: changed(before, await appliances(kitchen)), ms };
}

async function main() {
  const relay = await startRelay();
  cleanups.push(() => relay.close());
  const outDir = await mkdtemp(join(tmpdir(), 'knock-knock-e2e-'));
  cleanups.push(() => rm(outDir, { recursive: true, force: true }));

  process.env.VITE_RELAY_URL = relay.url;
  process.env.VITE_HINT_MINUTE_MS = '500';
  await build({ root, logLevel: 'warn', build: { outDir, emptyOutDir: true } });
  const base = await serve(outDir);

  const browser = await chromium.launch({
    args: ['--disable-features=WebRtcHideLocalIpsWithMdns', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--autoplay-policy=no-user-gesture-required'],
    handleSIGINT: false, // our own handler closes the browser
    handleSIGTERM: false,
  });
  cleanups.push(() => browser.close());
  const only = process.argv[2];
  const noErrors = () => step('8 no uncaught errors in any page', async () => assert.deepEqual(pageErrors, []));
  if (!only || only === 'blocked') await blocked(browser, base);
  if (only === 'blocked') return noErrors();
  if (!only || only === 'tools') await testingTools(browser, base);
  if (only === 'tools') return noErrors();
  if (!only || only === 'level') await level(browser, base);
  if (only === 'level') return noErrors();
  if (!only || only === 'watch') await watch(browser, base);
  if (!only || only === 'watch' || only === 'relay') await relayedVoice(browser, base);
  if (only === 'relay') return noErrors();
  if (only === 'watch') return noErrors();
  if (only !== 'breakers') await opening(browser, base);
  if (only !== 'breakers') await hints(browser, base);
  if (only === 'opening') return noErrors();
  const a = await newPlayer(browser, 'A');
  const b = await newPlayer(browser, 'B');

  await step('1 A makes a room in the living room, B opens the link and lands in the kitchen', async () => {
    await openAsTester(a.page, `${base}?text&skip&seed=1`);
    await a.page.getByRole('button', { name: 'Start in the living room' }).click();
    await says(a.page, 'Waiting for the other player');
    await scene(a.page, 'living').waitFor();
    const link = a.page.url();
    assert.match(link, /#[a-z0-9]{8}$/);

    const start = performance.now();
    await comeIn(a.page, b.page);
    await scene(b.page, 'kitchen').waitFor();
    await Promise.all([playing(a.page), playing(b.page)]);
    const ms = Math.round(performance.now() - start);
    assert.equal(await b.page.locator('.debug-scene').count(), 1);
    assert.equal(await scene(b.page, 'living').count(), 0, 'B sees only the kitchen');
    assert.ok((await directLinks(a.page)) > 0, 'A has a connected RTCPeerConnection');
    assert.ok((await directLinks(b.page)) > 0, 'B has a connected RTCPeerConnection');
    return `connected in ${ms} ms from opening the link`;
  });

  await step('2 A flips switch 3, B sees an appliance change', async () => {
    await liftFirstTime(a.page, b.page);
    const { ids, ms } = await flip(a.page, b.page, 3);
    return `changed: ${ids.join(', ')}, ${ms} ms after the click`;
  });

  await step('3 B reloads and gets the same room and state back', async () => {
    const before = await appliances(b.page);
    assert.ok(Object.values(before).includes('true'), 'something is on, so an empty state cannot pass');
    const start = performance.now();
    await b.page.reload();
    await scene(b.page, 'kitchen').waitFor();
    await Promise.all([playing(a.page), playing(b.page)]);
    const ms = Math.round(performance.now() - start);
    assert.deepEqual(await appliances(b.page), before);
    const { ids } = await flip(a.page, b.page, 5);
    return `back in ${ms} ms, then live again (${ids.join(', ')})`;
  });

  await step('4 A (host) reloads, the state survives, B reconnects without reloading', async () => {
    const before = { switches: await switches(a.page), appliances: await appliances(b.page) };
    assert.ok(before.switches.includes(true), 'a switch is on, so an empty state cannot pass');
    await b.page.evaluate(() => (window.neverReloaded = true));
    const start = performance.now();
    await a.page.reload();
    await scene(a.page, 'living').waitFor();
    assert.deepEqual(await switches(a.page), before.switches);
    await playing(a.page);
    await playing(b.page);
    const ms = Math.round(performance.now() - start);
    assert.deepEqual(await appliances(b.page), before.appliances);
    const { ids } = await flip(a.page, b.page, 5);
    assert.equal(await b.page.evaluate(() => window.neverReloaded), true, 'B did not reload');
    return `reconnected in ${ms} ms, then live again (${ids.join(', ')})`;
  });

  await step('5 a third person is told the room is full, and the game goes on', async () => {
    const c = await newPlayer(browser, 'C');
    const start = performance.now();
    await arrive(c.page, a.page.url());
    await says(c.page, 'already has two players');
    const ms = Math.round(performance.now() - start);
    assert.equal(await c.page.locator('.debug-scene').count(), 0, 'C sees no room');
    await flip(a.page, b.page, 5);
    assert.ok(await bar(a.page).isHidden(), 'A is still playing');
    assert.ok(await bar(b.page).isHidden(), 'B is still playing');
    await c.context.close();
    return `told in ${ms} ms`;
  });

  await step('5b a refused person who stays cannot take the seat while A reloads', async () => {
    const c = await newPlayer(browser, 'C');
    await arrive(c.page, a.page.url());
    await says(c.page, 'already has two players');
    for (let i = 0; i < 6; i++) {
      await a.page.reload();
      await scene(a.page, 'living').waitFor();
      await playing(a.page);
      await flip(a.page, b.page, 5);
      assert.equal(await c.page.locator('.debug-scene').count(), 0, 'C stays out');
    }
    await c.context.close();
  });

  await step('5c they light the stove together and both see it', async () => {
    assert.equal(await b.page.locator('[data-flame]:visible').count(), 0, 'no flame before the stove is lit');
    await solve(a.page, b.page);
  });

  await step('5d they heat the card: a wrong go fades, a reload keeps the place, the right one reveals the recipe', async () => {
    assert.equal(await b.page.locator('[data-letter]').count(), 0, 'the kitchen never sees the letter');
    assert.equal(await a.page.locator('[data-growth]').count(), 0, 'the living room never sees the chart');
    const flames = await flamesFor(a.page, b.page);
    const heat = (order) => order.reduce((before, n) => before.then(() => b.page.locator(`[data-flame="${n}"]`).click()), Promise.resolve());
    const ink = (text) => b.page.locator('[data-card]').filter({ hasText: text }).waitFor();
    await b.page.locator('[data-place]').click();
    await heat(flames.map((n) => (n + 1) % 3));
    await a.page.locator('[data-smoke="1"]').waitFor();
    await ink('Blank');
    await heat(flames.slice(0, 2));
    await ink('darkens (2)');
    await b.page.reload();
    await ink('darkens (2)');
    await a.page.reload();
    await Promise.all([playing(a.page), playing(b.page)]);
    await ink('darkens (2)');
    assert.ok(await bar(a.page).isHidden(), 'not over yet');
    await heat(flames.slice(2));
    await Promise.all([a, b].map(({ page }) => page.locator('.debug-scene[data-revealed="true"]').waitFor()));
    await ink('Measure with my rose cup');
    return `flames ${flames.map((n) => n + 1).join('')}`;
  });

  await step('6 B closes the tab and A is told', async () => {
    assert.ok(await bar(a.page).isHidden(), 'A was playing until now');
    const start = performance.now();
    await b.page.close({ runBeforeUnload: true });
    await says(a.page, 'lost connection');
    return `told in ${Math.round(performance.now() - start)} ms`;
  });

  await step('7 ?solo plays both rooms on one page', async () => {
    const solo = await newPlayer(browser, 'solo');
    await openAsTester(solo.page, `${base}?solo&text&skip&seed=1`);
    await scene(solo.page, 'living').waitFor();
    await scene(solo.page, 'kitchen').waitFor();
    await liftFirstTime(solo.page, solo.page);
    const { ids } = await flip(solo.page, solo.page, 3);
    await solve(solo.page, solo.page);
    // The list of steps goes forwards to the very end and back again.
    const jump = async (name) => {
      await solo.page.keyboard.press('j');
      await solo.page.getByRole('button', { name, exact: true }).click();
      await solo.page.locator('.steps [aria-current]', { hasText: name }).waitFor({ state: 'attached' });
      assert.equal(await solo.page.locator('.debug-scene').count(), 2);
    };
    const inRoom = (role, what) => scene(solo.page, role).locator(what).click();
    await jump('Candles');
    await inRoom('kitchen', '[data-slide="candles"]');
    await inRoom('living', '[data-level="light"]');
    await inRoom('living', '[data-slide="candles"]');
    await inRoom('living', '[data-level="blow"]');
    await inRoom('kitchen', '[data-level="blow"]');
    await solo.page.locator('.debug-scene[data-role="living"][data-won="true"]').waitFor();
    await jump('Breakers');
    await liftFirstTime(solo.page, solo.page);
    await solve(solo.page, solo.page);
    await solo.context.close();
    return `changed: ${ids.join(', ')}`;
  });

  await noErrors();
  console.log(`relay: ${relay.stats.events} events passed on, ${relay.stats.rejected} rejected`);
}

try {
  await main();
} catch (error) {
  console.error(error);
  process.exitCode = 1;
} finally {
  await cleanup();
}
const failed = results.filter((r) => !r.ok).length;
console.log(`${results.length - failed} passed, ${failed} failed`);
if (failed) process.exitCode = 1;
