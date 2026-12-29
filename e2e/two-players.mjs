/**
 * Two real browsers, a real WebRTC connection, and a relay on localhost.
 * Run with `npm run e2e`. Needs Playwright and Chromium installed globally.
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
const TIMEOUT = 30_000;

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

const results = [];
const pageErrors = [];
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
  const want = [2, 5, 6, 7, 8];
  const now = await switches(living);
  for (let i = 0; i < 8; i++) if (now[i] !== want.includes(i + 1)) await living.locator(`[data-switch="${i}"]`).click();
  await living.locator('[data-load="7"]').waitFor();
  await kitchen.locator('[data-knob]').click();
  for (const [page, role] of [[living, 'living'], [kitchen, 'kitchen']])
    await page.locator(`.debug-scene[data-role="${role}"][data-solved="true"]`).waitFor();
}

/** One person: their own browser context, so their own storage. */
async function newPlayer(browser, name) {
  const context = await browser.newContext();
  // Keep hold of every peer connection, to check that the players really are connected through one.
  await context.addInitScript(() => {
    window.peerConnections = [];
    window.RTCPeerConnection = class extends RTCPeerConnection {
      constructor(...args) {
        super(...args);
        window.peerConnections.push(this);
      }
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

const scene = (page, role) => page.locator(`.debug-scene[data-role="${role}"]`);
const bar = (page) => page.locator('.status');
/** The status bar is hidden only while both players are connected. */
const playing = (page) => bar(page).waitFor({ state: 'hidden' });
const says = (page, text) => bar(page).filter({ hasText: text, visible: true }).waitFor();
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
  await build({ root, logLevel: 'warn', build: { outDir, emptyOutDir: true } });
  const base = await serve(outDir);

  const browser = await chromium.launch({
    args: ['--disable-features=WebRtcHideLocalIpsWithMdns'],
    handleSIGINT: false, // our own handler closes the browser
    handleSIGTERM: false,
  });
  cleanups.push(() => browser.close());
  const a = await newPlayer(browser, 'A');
  const b = await newPlayer(browser, 'B');

  await step('1 A makes a room in the living room, B opens the link and lands in the kitchen', async () => {
    await a.page.goto(`${base}?text`);
    await a.page.getByRole('button', { name: 'Start in the living room' }).click();
    await says(a.page, 'Waiting for the other player');
    await scene(a.page, 'living').waitFor();
    const link = a.page.url();
    assert.match(link, /#[a-z0-9]{8}$/);

    const start = performance.now();
    await b.page.goto(link);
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
    await c.page.goto(a.page.url());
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
    await c.page.goto(a.page.url());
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

  await step('5c they solve it together and both see it', async () => {
    await solve(a.page, b.page);
    await says(a.page, 'Solved in');
  });

  await step('6 B closes the tab and A is told', async () => {
    await a.page.getByRole('button', { name: 'Close' }).click();
    assert.ok(await bar(a.page).isHidden(), 'A was playing until now');
    const start = performance.now();
    await b.page.close({ runBeforeUnload: true });
    await says(a.page, 'lost connection');
    return `told in ${Math.round(performance.now() - start)} ms`;
  });

  await step('7 ?solo plays both rooms on one page', async () => {
    const solo = await newPlayer(browser, 'solo');
    await solo.page.goto(`${base}?solo&text`);
    await scene(solo.page, 'living').waitFor();
    await scene(solo.page, 'kitchen').waitFor();
    await liftFirstTime(solo.page, solo.page);
    const { ids } = await flip(solo.page, solo.page, 3);
    // Needle in the green, then the knob: the kitchen is offered the hint, by key as well as by mouse.
    await solo.page.locator('[data-switch="2"]').click();
    for (const i of [0, 2, 3, 4]) await solo.page.locator(`[data-switch="${i}"]`).click();
    await solo.page.locator('[data-load="16"]').waitFor();
    assert.equal(await solo.page.locator('.hint:visible').count(), 0, 'no hint yet');
    await solo.page.locator('[data-knob]').click();
    await solo.page.locator('.hint:visible').waitFor();
    await solo.page.keyboard.press('h');
    await solo.page.locator('.hint:visible', { hasText: 'Grandma wrote down how much' }).waitFor();
    await solve(solo.page, solo.page);
    assert.equal(await solo.page.locator('.hint:visible').count(), 0, 'the hint goes away after the win');
    await solo.context.close();
    return `changed: ${ids.join(', ')}`;
  });

  await step('8 no uncaught errors in any page', async () => assert.deepEqual(pageErrors, []));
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
