'use strict';

const assert = require('node:assert/strict');
const { execFile } = require('node:child_process');
const fs = require('node:fs/promises');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { promisify } = require('node:util');
const { chromium, firefox } = require(process.env.CARTOGRAPHER_PLAYWRIGHT || 'playwright-core');

const root = path.resolve(process.env.CARTOGRAPHER_RELEASE_DIR || path.join(__dirname, '..'));
const output = path.resolve(process.env.CARTOGRAPHER_TEST_OUTPUT || path.join(root, '.screenshots', '.tmp'));
const second = process.argv.includes('--second');
const full = !process.argv.includes('--quick');
const edition = second ? 'firefox' : 'edge';
const rounds = full ? ['small', 'medium', 'large'] : ['large'];
const execute = promisify(execFile);

async function browserWorkingSet(browser) {
  if (second || process.platform !== 'win32') return null;
  const cdp = await browser.newBrowserCDPSession();
  try {
    const { processInfo } = await cdp.send('SystemInfo.getProcessInfo');
    const ids = processInfo.map(({ id }) => id).filter(Number.isSafeInteger);
    const { stdout } = await execute('powershell.exe', ['-NoProfile', '-Command',
      '(Get-Process -Id ' + ids.join(',') + ' -ErrorAction SilentlyContinue | Measure-Object WorkingSet64 -Sum).Sum']);
    return Number(stdout.trim()) || null;
  } catch {
    return null;
  } finally {
    await cdp.detach();
  }
}

function mapUrl(size, baseline = root) {
  const url = pathToFileURL(path.join(baseline, 'index.html'));
  url.search = new URLSearchParams({ v: 13, seed: 42, name: '放大验收地图', canvas: size,
    terrain: size === 'medium' ? 'archipelago' : 'pangaea', land: 48, var: 50, temp: 50, rain: 55,
    rivers: 1, biome: 'climate' });
  return url.href;
}

function probe() {
  window.zoomProbe = { writes: 0, labels: 0, previews: {}, lastInput: 0, exactAt: 0, exacts: 0 };
  const stats = window.zoomProbe;
  const proto = CanvasRenderingContext2D.prototype;
  for (const method of ['putImageData', 'fillText', 'drawImage']) {
    const original = proto[method];
    proto[method] = function (...args) {
      if (method === 'putImageData' && this.canvas.width <= 258 && this.canvas.height <= 258) stats.writes++;
      if (method === 'fillText' && this.canvas.id === 'map') stats.labels++;
      if (method === 'drawImage' && ['studioPreview', 'exportPreview'].includes(this.canvas.id)) {
        stats.previews[this.canvas.id] = [args[0].id, args[0].width, args[0].height];
      }
      return original.apply(this, args);
    };
  }
  document.addEventListener('DOMContentLoaded', () => {
    const map = document.getElementById('map');
    new MutationObserver(() => {
      if (map.dataset.renderQuality === 'exact') {
        stats.exactAt = performance.now();
        stats.exacts++;
      }
    }).observe(map, { attributeFilter: ['data-render-quality'] });
  });
}

async function load(page, size, baseline) {
  await page.goto(mapUrl(size, baseline));
  await page.waitForFunction(() => document.querySelector('#canvasTitle').textContent === '放大验收地图');
  if (await page.locator('#onboard:not([hidden])').count()) await page.locator('#onboardStart').click();
}

async function zoom(page, ratio, origin = [0.56, 0.48], legacy = false) {
  const before = await page.evaluate(({ ratio, origin }) => {
    const map = document.getElementById('map');
    const box = map.getBoundingClientRect();
    const clientX = Math.round(box.left + box.width * origin[0]);
    const clientY = Math.round(box.top + box.height * origin[1]);
    const x = clientX - box.left, y = clientY - box.top;
    const inverse = map.getContext('2d').getTransform().inverse();
    const point = new DOMPoint(x * map.width / box.width, y * map.height / box.height).matrixTransform(inverse);
    const current = parseInt(document.getElementById('zoomResetBtn').textContent, 10) / 100;
    const { exacts, writes, labels } = window.zoomProbe;
    window.zoomProbe.lastInput = performance.now();
    const oldTransform = map.getContext('2d').getTransform().a;
    map.dispatchEvent(new WheelEvent('wheel', { bubbles: true, cancelable: true,
      clientX, clientY, deltaY: -Math.log(ratio / current) / 0.0015 }));
    return { exacts, writes, labels, worldX: point.x, worldY: point.y, oldTransform, current,
      width: map.width, height: map.height, x: x / box.width, y: y / box.height };
  }, { ratio, origin });
  if (legacy) {
    await page.waitForFunction((z) => parseInt(document.getElementById('zoomResetBtn').textContent, 10) === z * 100, ratio);
    return;
  }
  await page.waitForFunction((frames) => window.zoomProbe.exacts > frames, before.exacts);
  const final = await page.evaluate((before) => {
    const map = document.getElementById('map'), overlay = document.getElementById('overlay');
    const m = map.getContext('2d').getTransform();
    const p = new DOMPoint(map.width * before.x, map.height * before.y).matrixTransform(m.inverse());
    const center = map.getContext('2d').getImageData(Math.floor(map.width / 2), Math.floor(map.height / 2), 1, 1).data;
    return { ms: Math.round(window.zoomProbe.exactAt - window.zoomProbe.lastInput), width: map.width, height: map.height,
      css: Math.round(map.getBoundingClientRect().width), a: m.a,
      worldDelta: Math.hypot(before.worldX - p.x, before.worldY - p.y),
      labels: window.zoomProbe.labels - before.labels, tiles: window.zoomProbe.writes - before.writes,
      bytes: Number(map.dataset.renderBytes), alpha: center[3],
      overlay: m.toString() === overlay.getContext('2d').getTransform().toString() };
  }, before);
  assert.equal(final.width, before.width);
  assert.equal(final.height, before.height);
  assert.ok(Math.abs(final.a / before.oldTransform - ratio / before.current) < 0.01);
  if (ratio > before.current) assert.ok(final.worldDelta < 0.5, JSON.stringify(final));
  assert.equal(final.overlay, true);
  assert.equal(final.alpha, 255);
  assert.ok(final.bytes > 0 && final.bytes < 80_000_000);
  return { ratio, ...final };
}

async function download(page, id) {
  const [file] = await Promise.all([
    page.waitForEvent('download', { timeout: 45000 }),
    page.locator(id).click()
  ]);
  return fs.readFile(await file.path());
}

async function exportSample(page) {
  const png = await download(page, '#exportBtn');
  assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [3508, 2480]);
  const svg = await download(page, '#exportSvgBtn');
  assert.match(svg.toString(), /<text[ >]/);
  const sidebar = await page.locator('#exportPreview').evaluate((c) => c.toDataURL());
  await page.locator('#openStudioBtn').click();
  const studio = await page.locator('#studioPreview').evaluate((c) => c.toDataURL());
  await page.locator('#studioClose').click();
  const sources = await page.evaluate(() => window.zoomProbe.previews);
  assert.deepEqual(sources, { studioPreview: ['', 1200, 750], exportPreview: ['', 1200, 750] });
  return { png, svg, sidebar, studio };
}

async function verifyOutputs(page) {
  await page.locator('#zoomResetBtn').click();
  await page.waitForFunction(() => document.getElementById('map').dataset.renderQuality === 'exact');
  await page.locator('#tabArchive').click();
  await page.locator('#exportPaper').selectOption('a4');
  const before = await exportSample(page);
  const gallery = await saveGalleryThumbnail(page, '整图 100%');
  await zoom(page, 4);
  const zoomed = await exportSample(page);
  assert.equal(await saveGalleryThumbnail(page, '整图 400%'), gallery);
  await page.setViewportSize({ width: 1330, height: 900 });
  await page.waitForFunction(() => document.getElementById('map').dataset.renderQuality === 'exact');
  const resized = await exportSample(page);
  for (const [name, result] of [['zoomed', zoomed], ['resized', resized]]) {
    if (!result.png.equals(before.png)) {
      await fs.writeFile(path.join(output, `a2-${edition}-png-before.png`), before.png);
      await fs.writeFile(path.join(output, `a2-${edition}-png-${name}.png`), result.png);
    }
    assert.ok(result.png.equals(before.png), name + ' PNG differs');
    assert.ok(result.svg.equals(before.svg));
    assert.equal(result.sidebar, before.sidebar);
    assert.equal(result.studio, before.studio);
  }
  return { pngBytes: before.png.length, svgBytes: before.svg.length, gallery: true };
}

async function saveGalleryThumbnail(page, name) {
  await page.locator('#libraryName').fill(name);
  await page.locator('#saveLibraryBtn').click();
  await page.locator('#openGalleryBtn').click();
  const card = page.locator('.gallery-card').filter({ hasText: name });
  const image = await card.locator('.gallery-thumb').evaluate((node) => node.style.backgroundImage);
  assert.match(image, /data:image\/jpeg/);
  await page.locator('#galleryClose').click();
  return image;
}

async function verifyZoomedEditing(page) {
  await page.locator('#tabEdit').click();
  const tool = (name) => page.locator('#viewEdit [data-tool="' + name + '"]');
  const map = page.locator('#map');
  const box = await map.boundingBox();
  const x = Math.round(box.width * 0.53), y = Math.round(box.height * 0.45);
  const anchor = await map.evaluate((canvas, { x, y }) => {
    const box = canvas.getBoundingClientRect();
    const point = new DOMPoint(x * canvas.width / box.width, y * canvas.height / box.height);
    const p = point.matrixTransform(canvas.getContext('2d').getTransform().inverse());
    return { x: p.x, y: p.y };
  }, { x, y });
  await tool('marker').click();
  await page.mouse.click(box.x + x, box.y + y);
  const markerName = await page.locator('#selName').inputValue();
  assert.ok(markerName);
  await page.locator('#tabArchive').click();
  const mapFile = JSON.parse(await download(page, '#saveMapBtn'));
  const marker = mapFile.world.markers.find((m) => m.name === markerName);
  assert.ok(Math.hypot(marker.x - anchor.x, marker.y - anchor.y) < 1.1);
  await page.locator('#tabEdit').click();
  await tool('select').click();
  await page.waitForFunction(() => document.getElementById('map').dataset.renderQuality === 'exact');
  const target = await map.evaluate((canvas, marker) => {
    const matrix = canvas.getContext('2d').getTransform();
    const pixel = new DOMPoint(marker.x, marker.y).matrixTransform(matrix);
    const box = canvas.getBoundingClientRect();
    return { x: box.left + pixel.x * box.width / canvas.width, y: box.top + pixel.y * box.height / canvas.height };
  }, marker);
  await page.mouse.click(target.x, target.y);
  assert.equal(await page.locator('#selName').inputValue(), markerName,
    JSON.stringify({ marker, target, selected: await page.locator('#selType').textContent() }));
  await page.locator('#undoBtn').click();
  await page.locator('#tabEdit').click();
  for (const [name, result, pattern] of [
    ['profile', '#profileStats', /距离/], ['submap', '#mapRegionStatus', /东 .*宽/]
  ]) {
    await tool(name).click();
    await page.mouse.move(box.x + x - 55, box.y + y - 45);
    await page.mouse.down();
    await page.mouse.move(box.x + x + 75, box.y + y + 42, { steps: 5 });
    await page.mouse.up();
    await page.waitForFunction(({ result, pattern }) => new RegExp(pattern).test(document.querySelector(result)?.textContent),
      { result, pattern: pattern.source });
    if (name === 'profile') await page.locator('#profileClose').click();
    else {
      if (!(await page.locator('#regionalMaps').evaluate((details) => details.open))) {
        await page.locator('#regionalMaps summary').click();
      }
      const crop = await download(page, '#exportMapRegion');
      assert.equal(crop.toString('ascii', 1, 4), 'PNG');
      await page.locator('#clearMapRegion').click();
    }
  }
  await tool('select').click();
  return { markerDelta: Math.hypot(marker.x - anchor.x, marker.y - anchor.y), profile: true, regionPng: true };
}

async function verifyAnalysis(page) {
  await page.locator('#tabDisplay').click();
  const stats = [];
  for (const layer of ['elevation', 'moisture', 'none']) {
    await page.locator('#analysisSeg [data-layer="' + layer + '"]').click();
    const frame = await zoom(page, 4);
    stats.push({ layer, bytes: frame.bytes, ms: frame.ms });
  }
  return stats;
}

async function verifyWideViewport(page) {
  await page.setViewportSize({ width: 2560, height: 1440 });
  await page.waitForFunction(() => {
    const map = document.getElementById('map');
    return map.dataset.renderQuality === 'exact' && map.clientWidth > 1900;
  });
  const frame = await zoom(page, 4);
  const dpr = frame.width / frame.css;
  assert.ok(dpr > 1 && dpr < 2);
  assert.ok(frame.width * frame.height * 8 < 34_000_000);
  return { ...frame, dpr: Number(dpr.toFixed(3)) };
}

async function verifyGesture(page) {
  await page.locator('#zoomResetBtn').click();
  await page.waitForFunction(() => document.getElementById('map').dataset.renderQuality === 'exact');
  const start = await page.evaluate(() => {
    const map = document.getElementById('map');
    const box = map.getBoundingClientRect(), x = box.left + box.width * 0.5, y = box.top + box.height * 0.47;
    function send(type, id, clientX, clientY) {
      const target = type === 'pointerup' ? window : map;
      target.dispatchEvent(new PointerEvent(type, {
        bubbles: true, pointerType: 'touch', pointerId: id, button: 0, clientX, clientY
      }));
    }
    send('pointerdown', 11, x - 60, y);
    send('pointerdown', 12, x + 60, y);
    send('pointermove', 11, x - 135, y);
    send('pointermove', 12, x + 135, y);
    send('pointerup', 11, x - 135, y);
    send('pointerup', 12, x + 135, y);
    return window.zoomProbe.exacts;
  });
  await page.waitForFunction((n) => window.zoomProbe.exacts > n, start);
  assert.equal(await page.locator('#zoomResetBtn').textContent(), '225%');
  const world = await page.locator('#map').evaluate((map) => map.getContext('2d').getTransform().e);
  const box = await page.locator('#map').boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.keyboard.down('Space');
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 90, box.y + box.height / 2 + 40, { steps: 6 });
  await page.mouse.up();
  await page.keyboard.up('Space');
  await page.waitForFunction((x) => {
    const map = document.getElementById('map');
    return map.dataset.renderQuality === 'exact' && Math.abs(map.getContext('2d').getTransform().e - x) > 20;
  }, world);
}

(async () => {
  await fs.mkdir(output, { recursive: true });
  const browser = second ? await firefox.launch() : await chromium.launch({ channel: 'msedge' });
  const report = { version: browser.version(), runs: [], outputs: null };
  try {
    for (const dpr of [1, 2]) {
      const context = await browser.newContext({ viewport: { width: 1512, height: 950 }, deviceScaleFactor: dpr });
      const page = await context.newPage();
      const errors = [];
      page.on('pageerror', (error) => errors.push(error.message));
      await page.addInitScript(probe);
      for (const size of rounds) {
        await load(page, size);
        await page.waitForSelector('#map[data-render-quality=exact]');
        const frames = [];
        for (const ratio of [1.4, 2, 4, 1, 4, 4]) frames.push(await zoom(page, ratio));
        assert.ok(frames[2].labels > 0);
        assert.ok(frames[2].tiles > 0);
        assert.equal(frames[5].tiles, 0, JSON.stringify(frames[5]));
        assert.ok(Math.abs(frames[2].width - frames[2].css * dpr) <= 2);
        report.runs.push({ dpr, size, frames });
        console.log(edition, dpr, size, frames.map(({ ms, tiles }) => `${ms} ms/${tiles}`).join(', '));
        if (size === 'large') {
          await page.locator('#map').screenshot({ path: path.join(output, `a2-${edition}-dpr${dpr}.png`) });
          if (dpr === 2 && full) report.analysis = await verifyAnalysis(page);
          if (dpr === 1 && full) report.editing = await verifyZoomedEditing(page);
          await verifyGesture(page);
          if (dpr === 1 && full) report.outputs = await verifyOutputs(page);
          if (process.env.CARTOGRAPHER_BASELINE_DIR && dpr === 2 && !second) {
            await page.locator('#tabArchive').click();
            await page.locator('#exportPaper').selectOption('a4');
            const current = await download(page, '#exportBtn');
            await load(page, size, process.env.CARTOGRAPHER_BASELINE_DIR);
            await page.locator('#tabArchive').click();
            await page.locator('#exportPaper').selectOption('a4');
            const baseline = await download(page, '#exportBtn');
            report.v13A4SameBytes = current.equals(baseline);
            await fs.writeFile(path.join(output, 'a2-current-a4.png'), current);
            await fs.writeFile(path.join(output, 'a2-baseline-a4.png'), baseline);
            await zoom(page, 4, [0.56, 0.48], true);
            const map = page.locator('#canvasShell');
            await map.screenshot({ path: path.join(output, 'a2-v13-reference.png') });
          }
          if (dpr === 2 && full) {
            await load(page, size);
            await page.waitForSelector('#map[data-render-quality=exact]');
            report.wide = await verifyWideViewport(page);
            report.browserWorkingSetBytes = await browserWorkingSet(browser);
          }
        }
      }
      assert.deepEqual(errors, []);
      await context.close();
    }
    await fs.writeFile(path.join(output, `a2-${edition}.json`), JSON.stringify(report, null, 2));
  } finally {
    await browser.close();
  }
})().catch((error) => { console.error(error); process.exitCode = 1; });
