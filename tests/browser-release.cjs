'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const { createServer } = require('node:http');
const path = require('node:path');
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');
const { pathToFileURL } = require('node:url');
const { chromium, firefox } = require(process.env.CARTOGRAPHER_PLAYWRIGHT || 'playwright-core');

const root = path.resolve(__dirname, '..');
const results = path.resolve(process.env.CARTOGRAPHER_TEST_OUTPUT || path.join(root, '.screenshots', '.tmp'));
const sources = { 12: path.resolve(process.env.CARTOGRAPHER_BASELINE_DIR || path.join(results, 'v12-offline')), 13: path.resolve(process.env.CARTOGRAPHER_RELEASE_DIR || root) };
const out = path.join(results, 'v13-browser-output');
const mime = { '.html': 'text/html', '.js': 'application/javascript', '.css': 'text/css', '.png': 'image/png' };
const quick = process.argv.includes('--second');
const onlyTemplates = process.argv.includes('--templates');
const onlyReview = process.argv.includes('--review');
const measurePerformance = !quick && !process.argv.includes('--skip-perf');

const server = createServer(async (req, res) => {
  const [, edition, asset] = new URL(req.url, 'http://127.0.0.1').pathname.match(/^\/(12|13)\/(.+)$/) || [];
  const relative = asset && decodeURIComponent(asset);
  if (!relative || !/^[\w./-]+$/.test(relative) || relative.includes('..')) { res.writeHead(404).end(); return; }
  try {
    res.setHeader('Content-Type', mime[path.extname(relative)] || 'application/octet-stream');
    res.end(await fs.readFile(path.join(sources[edition], relative)));
  } catch { res.writeHead(404).end(); }
});

function recipe(base, version, seed, canvas, terrain, land, name) {
  const u = new URL(base);
  u.search = new URLSearchParams({ v: version, seed, name, canvas, terrain, land,
    var: 50, temp: 50, rain: 55, rivers: 1, biome: 'climate' });
  return u.href;
}

async function readMap(page, url, title) {
  const started = performance.now();
  await page.goto(url, { waitUntil: 'load' });
  await page.waitForFunction((name) => document.querySelector('#canvasTitle')?.textContent === name, title);
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
  return Math.round(performance.now() - started);
}

async function savePng(page, name) {
  const [, data] = (await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 640;
    canvas.height = 400;
    canvas.getContext('2d').drawImage(document.getElementById('map'), 0, 0, 640, 400);
    return canvas.toDataURL();
  })).split(',');
  await fs.writeFile(path.join(out, name + '.png'), Buffer.from(data, 'base64'));
}

async function clickDownload(page, button) {
  const started = performance.now();
  const event = page.waitForEvent('download', { timeout: 25000 });
  await page.locator(button).click();
  const file = await event;
  const local = await file.path();
  return { local, size: (await fs.stat(local)).size, ms: Math.round(performance.now() - started) };
}

async function openTool(page, id) {
  await page.locator('#tabEdit').click();
  await page.locator('[data-tool="' + id + '"]').first().click();
}

async function exercise(page, base, protocol) {
  const title = 'V13 ' + protocol + ' workflow';
  const firstFrame = await readMap(page, recipe(base, 13, 42, 'small', 'pangaea', 48, title), title);
  const thumbnails = await page.locator('.template-thumb').evaluateAll((nodes) =>
    Promise.all(nodes.map(async (node) => {
      const image = new Image();
      const url = getComputedStyle(node).backgroundImage.match(/^url\("?(.*?)"?\)$/)?.[1];
      if (!url) return 0;
      image.src = url;
      await image.decode();
      return image.naturalWidth;
    })));
  assert.equal(thumbnails.length, 6);
  assert.ok(thumbnails.every((width) => width > 0));
  if (await page.locator('#onboard:not([hidden])').count()) await page.locator('#onboardStart').click();
  await page.locator('#worldName').fill(title + ' redraw');
  await page.locator('#varSlider').evaluate((input) => {
    input.value = '57';
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await page.locator('#generateBtn').click();
  await page.waitForFunction((name) => document.getElementById('canvasTitle')?.textContent === name &&
    !document.getElementById('generateBtn')?.disabled, title + ' redraw');
  const workers = await page.evaluate(() => window.acceptedTestWorkers);
  assert.equal(workers > 0, protocol === 'http');
  await page.locator('#tabArchive').click();
  const baseFile = await clickDownload(page, '#saveMapBtn');
  const original = JSON.parse(await fs.readFile(baseFile.local, 'utf8'));
  assert.equal(original.version, 8);
  assert.equal(new URLSearchParams(original.world.recipe).get('v'), '13');
  await openTool(page, 'patch');
  const box = await page.locator('#map').boundingBox();
  assert.ok(box?.width > 150);
  await page.mouse.move(box.x + box.width * 0.44, box.y + box.height * 0.42);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.54, box.y + box.height * 0.53, { steps: 7 });
  await page.mouse.up();
  await page.waitForFunction(() => !document.getElementById('undoBtn')?.disabled);
  await page.locator('#tabArchive').click();
  const changed = JSON.parse(await fs.readFile((await clickDownload(page, '#saveMapBtn')).local, 'utf8'));
  assert.notEqual(changed.world.elev, original.world.elev);
  await page.locator('#undoBtn').click();
  const restored = JSON.parse(await fs.readFile((await clickDownload(page, '#saveMapBtn')).local, 'utf8'));
  assert.equal(restored.world.elev, original.world.elev);

  await page.locator('#mapFileInput').setInputFiles(baseFile.local);
  await page.waitForFunction(() => document.querySelector('#actionStatus')?.textContent.includes('已载入地图存档'));
  const png = await clickDownload(page, '#exportBtn');
  const svg = await clickDownload(page, '#exportSvgBtn');
  const geojson = await clickDownload(page, '#exportGeoJsonBtn');
  assert.ok((await fs.readFile(png.local)).subarray(1, 4).equals(Buffer.from('PNG')));
  assert.match(await fs.readFile(svg.local, 'utf8'), /<svg[\s\S]*<text[\s>]/);
  const data = JSON.parse(await fs.readFile(geojson.local, 'utf8'));
  assert.equal(data.type, 'FeatureCollection');
  assert.ok(data.features.some((feature) => feature.properties.kind === 'river'));
  return { name: title, protocol, workers, firstFrame, exports: { png: png.size, svg: svg.size, geojson: geojson.size },
    features: data.features.length, patchUndo: true, archiveReload: true };
}

async function main() {
  await fs.mkdir(out, { recursive: true });
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  const site = 'http://127.0.0.1:' + server.address().port + '/';
  const http = site + '13/index.html';
  const local = pathToFileURL(path.join(sources[13], 'index.html')).href;
  const browser = quick ? await firefox.launch({headless:true}) : await chromium.launch({ channel: 'msedge', headless: true });
  try {
    const context = await browser.newContext({ viewport: { width: 1460, height: 940 }, acceptDownloads: true });
    await context.addInitScript(() => {
      window.confirm = () => true;
      try { localStorage.setItem('cartographer-onboarded', '1'); } catch {}
      window.acceptedTestWorkers = 0;
      const NativeWorker = window.Worker;
      window.Worker = class extends NativeWorker {
        constructor(...args) {
          super(...args);
          this.addEventListener('message', (event) => {
            if (event.data?.result) window.acceptedTestWorkers++;
          });
        }
      };
    });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    if (onlyReview) {
      for (const [file, sourceVersion, seed, canvas, terrain, land, rainfall] of [
        ['isles-v13', 13, 42, 'small', 'archipelago', 75, 55],
        ['review-987654321', 13, 987654321, 'large', 'continents', 48, 55],
        ['review-123456789', 13, 123456789, 'large', 'continents', 48, 55],
        ['rivers-v12', 12, 42, 'medium', 'pangaea', 62, 55],
        ['rivers-v13-dry', 13, 42, 'medium', 'pangaea', 62, 0],
        ['rivers-v13-wet', 13, 42, 'medium', 'pangaea', 62, 100],
        ['fjords-v13', 13, 42, 'medium', 'fjords', 44, 55]
      ]) {
        const target = new URL(recipe(site + sourceVersion + '/index.html', sourceVersion, seed, canvas, terrain, land, file));
        target.searchParams.set('rain', rainfall);
        await readMap(page, target.href, file);
        await savePng(page, file);
      }
      assert.deepEqual(errors, []);
      return;
    }
    if (onlyTemplates) {
      await readMap(page, recipe(http, 13, 20261202, 'small', 'continents', 48, '模板预览'), '模板预览');
      const templates = [
        ['novel', '小说大陆'], ['campaign', '跑团区域'], ['isles', '群岛战役'],
        ['classroom', '教学沙盘'], ['citystate', '城邦政区'], ['blank', '空白画布']
      ];
      for (const [id, name] of templates) {
        await page.locator('#templateNewSeed').evaluate((input) => { input.checked = false; });
        await page.locator('[data-template="' + id + '"]').click();
        await page.waitForFunction((label) => document.getElementById('templateHint')?.textContent.startsWith(label) &&
          !document.getElementById('generateBtn')?.disabled, name);
        assert.equal(await page.locator('#seedInput').inputValue(), '20261202');
        await savePng(page, 'template-' + id);
        console.log(await page.locator('#templateHint').textContent());
      }
      assert.deepEqual(errors, []);
      return;
    }
    const flows = [];
    for (const [url, protocol] of [[local, 'file'], [http, 'http']]) {
      flows.push(await exercise(page, url, protocol));
      console.error('verified', protocol, browser.version());
    }
    const timings = [];
    const memoryPeaks = {};
    if (measurePerformance) {
      const session = await context.newCDPSession(page);
      const browserSession = await browser.newBrowserCDPSession();
      await session.send('Performance.enable');
      async function memory(revision) {
        const { metrics } = await session.send('Performance.getMetrics');
        const { processInfo } = await browserSession.send('SystemInfo.getProcessInfo');
        const ids = processInfo.map((p) => Number(p.id)).filter((id) => Number.isSafeInteger(id) && id > 0);
        const { stdout = '' } = process.platform === 'win32' ? await promisify(execFile)('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command',
          '(Get-Process -Id ' + ids.join(',') + ' -ErrorAction SilentlyContinue | Measure-Object WorkingSet64 -Sum).Sum'],
          { windowsHide: true }) : {};
        const peak = memoryPeaks[revision] ??= { jsHeap: 0, browserWorkingSet: 0 };
        peak.jsHeap = Math.max(peak.jsHeap, metrics.find((m) => m.name === 'JSHeapUsedSize')?.value || 0);
        peak.browserWorkingSet = Math.max(peak.browserWorkingSet, Number(stdout.trim()) || 0);
      }
      for (const [i, seed] of [42, 73, 251, 859, 1024, 314159, 20261202, 60617].entries()) {
        for (const revision of i % 2 ? [13, 12] : [12, 13]) {
          const title = 'V' + revision + '-' + seed;
          const frameMs = await readMap(page, recipe(site + revision + '/index.html', revision, seed, 'large', 'continents', 48, title), title);
          await memory(revision);
          await page.locator('#tabArchive').click();
          const png = await clickDownload(page, '#exportBtn');
          await memory(revision);
          timings.push({ revision, seed, frameMs, pngMs: png.ms });
        }
      }
      for (const [filename, revision, seed, canvas, terrain, land] of [
        ['coast-v12', 12, 20261202, 'large', 'continents', 60], ['coast-v13', 13, 20261202, 'large', 'continents', 60],
        ['isles-v12', 12, 42, 'small', 'archipelago', 75], ['isles-v13', 13, 42, 'small', 'archipelago', 75],
        ['rift-v12', 12, 2, 'medium', 'continents', 48], ['rift-v13', 13, 2, 'medium', 'continents', 48],
        ['rivers-v13', 13, 42, 'medium', 'pangaea', 62],
        ['shattered-v13', 13, 20261202, 'large', 'shattered', 48]
      ]) {
        await readMap(page, recipe(site + revision + '/index.html', revision, seed, canvas, terrain, land, filename), filename);
        await savePng(page, filename);
        if (filename === 'rivers-v13') {
          await page.locator('#tabDisplay').click();
          for (const layer of ['elevation', 'moisture']) {
            await page.locator('#analysisSeg [data-layer="' + layer + '"]').click();
            await savePng(page, filename + '-' + layer);
          }
        }
      }
    }
    assert.deepEqual(errors, []);
    await fs.writeFile(path.join(results, quick ? 'v13-browser-firefox.json' : 'v13-browser-edge.json'),
      JSON.stringify({ browser: browser.version(), flows, timings, memoryPeaks, errors }, null, 2));
  } finally {
    await browser.close();
  }
}
main().catch((error) => { console.error(error.stack); process.exitCode = 1; }).finally(() => server.close());
