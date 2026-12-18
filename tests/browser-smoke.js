'use strict';

const frame = document.getElementById('testMap');
const runButton = document.getElementById('run');
const result = document.getElementById('result');
const print = (line) => { result.textContent += line + '\n'; };
const element = (id) => frame.contentDocument.getElementById(id);
const find = (selector) => frame.contentDocument.querySelector(selector);
const title = () => element('canvasTitle').textContent;
const nextFrame = () => new Promise((resolve) => requestAnimationFrame(resolve));

function frameStats(times) {
  const sorted = [...times].sort((a, b) => a - b);
  const at = (p) => sorted[Math.ceil(sorted.length * p) - 1].toFixed(1);
  return `p50 ${at(0.5)} ms / p95 ${at(0.95)} ms`;
}

function expect(condition, message) {
  if (!condition) throw new Error(message);
}

async function waitFor(predicate, message) {
  const end = performance.now() + 20000;
  while (performance.now() < end) {
    const value = predicate();
    if (value) return value;
    await nextFrame();
  }
  throw new Error(message);
}

function setControl(id, value, type = 'change') {
  const input = element(id);
  if (input.type === 'checkbox') input.checked = value;
  else input.value = String(value);
  input.dispatchEvent(new frame.contentWindow.Event(type, { bubbles: true }));
}

async function openMap(name) {
  const loaded = new Promise((resolve) => frame.addEventListener('load', resolve, { once: true }));
  const recipe = new URLSearchParams({ v: 3, seed: 20261123, name, terrain: 'continents', sea: 52, var: 50,
    temp: 50, rain: 55, cities: 14, rivers: 1, biome: 'climate' });
  frame.src = '../index.html?' + recipe;
  await loaded;
  await waitFor(() => title() === name, '固定种子地图未打开');
  const view = frame.contentWindow;
  view.confirm = () => true;
  if (element('onboard').hidden) element('helpBtn').click();
  element('onboardStart').click();
  return view;
}

function pointer(type, x, y, pointerId = 1, pointerType = 'mouse') {
  const canvas = element('map');
  const rect = canvas.getBoundingClientRect();
  canvas.dispatchEvent(new frame.contentWindow.PointerEvent(type, {
    bubbles: true, cancelable: true, pointerId, pointerType, button: 0, buttons: type === 'pointerup' ? 0 : 1,
    clientX: rect.left + x * rect.width, clientY: rect.top + y * rect.height
  }));
}

function selectPoint(x, y) {
  pointer('pointerdown', x, y);
  pointer('pointerup', x, y);
}

function selectLandmark(name) {
  element('tabEdit').click();
  element('objectBrowser').open = true;
  setControl('objectQuery', name, 'input');
  const row = [...element('objectList').querySelectorAll('button')].find((item) => item.textContent.includes(name));
  expect(row, '找不到测试地标「' + name + '」');
  row.click();
}

function captureDownloads(view) {
  const original = view.HTMLAnchorElement.prototype.click;
  const files = [];
  view.HTMLAnchorElement.prototype.click = function () {
    if (this.download && this.protocol === 'blob:') {
      files.push({ name: this.download, blob: view.fetch(this.href).then((response) => response.blob()) });
    } else original.call(this);
  };
  return files;
}

async function inspectPng(files, button, width, height, name) {
  const index = files.length;
  const start = performance.now();
  element(button).click();
  await waitFor(() => files.length > index, 'PNG 未产生');
  const { blob, name: fileName } = files[index];
  const data = await blob;
  const header = new DataView(await data.slice(0, 24).arrayBuffer());
  expect(data.type === 'image/png' && header.getUint32(0) === 0x89504e47 && header.getUint32(12) === 0x49484452,
    'PNG 文件头错误');
  expect(header.getUint32(16) === width && header.getUint32(20) === height && fileName === name, 'PNG 尺寸或文件名错误');
  print(`${width} × ${height} PNG · ${fileName} · ${Math.round(performance.now() - start)} ms · ${data.size} 字节`);
}

async function checkLayouts(view) {
  for (const [width, height] of [[390, 844], [820, 900], [821, 900], [1440, 900]]) {
    frame.width = width;
    frame.height = height;
    await nextFrame();
    await nextFrame();
    const shell = element('canvasShell').getBoundingClientRect();
    const bounds = element('canvasFrame').getBoundingClientRect();
    const toggle = element('panelToggle');
    const narrow = width <= 820;
    expect(view.innerWidth === width && shell.width > 0 && shell.width <= bounds.width && shell.height <= bounds.height &&
      frame.contentDocument.documentElement.scrollWidth <= width && Boolean(toggle.getClientRects().length) === narrow,
    '视口或画布布局超出范围 ' + width);
    if (narrow) {
      toggle.click();
      await nextFrame();
      expect(toggle.getAttribute('aria-expanded') === 'false' && !element('workbenchPanel').getClientRects().length, '面板未折叠');
      toggle.click();
      await nextFrame();
      expect(toggle.getAttribute('aria-expanded') === 'true' && element('workbenchPanel').getClientRects().length, '面板未展开');
    }
    print(`${width} × ${height} CSS px · 画布 ${Math.round(shell.width)} × ${Math.round(shell.height)} · 通过`);
  }
}

async function checkInput() {
  element('tabEdit').click();
  find('#toolGrid [data-tool="raise"]').click();
  pointer('pointerdown', 0.4, 0.5, 21, 'touch');
  pointer('pointerdown', 0.55, 0.5, 22, 'touch');
  pointer('pointermove', 0.72, 0.5, 22, 'touch');
  pointer('pointerup', 0.72, 0.5, 22, 'touch');
  pointer('pointerup', 0.4, 0.5, 21, 'touch');
  expect(parseInt(element('zoomResetBtn').textContent, 10) > 100 && element('undoBtn').disabled, '双指手势未正确取消笔画');
  element('zoomResetBtn').click();
  const idle = [];
  let previous = await nextFrame();
  for (let i = 0; i < 24; i++) {
    const time = await nextFrame();
    idle.push(time - previous);
    previous = time;
  }
  const times = [];
  const dispatch = [];
  pointer('pointerdown', 0.28, 0.42);
  const overlay = element('overlay');
  for (let i = 1; i <= 36; i++) {
    const start = performance.now();
    pointer('pointermove', 0.28 + i * 0.012, 0.42);
    dispatch.push(performance.now() - start);
    await nextFrame();
    times.push(performance.now() - start);
  }
  expect(overlay.getContext('2d').getImageData(0.7 * overlay.width, 0.42 * overlay.height, 1, 1).data[3] > 0, '笔刷预览未写入画布');
  const commit = performance.now();
  pointer('pointerup', 0.72, 0.42);
  await nextFrame();
  expect(!element('undoBtn').disabled, '笔刷修改未提交');
  const commitTime = performance.now() - commit;
  element('undoBtn').click();
  expect(element('undoBtn').disabled, '无法撤销笔刷');
  print('合成双指缩放取消笔画 · 通过');
  print(`空闲帧间隔 24 次 · ${frameStats(idle)} · 页面 ${document.visibilityState}`);
  print(`连续涂刷 36 次 · 至下一帧 ${frameStats(times)} · 事件处理 ${frameStats(dispatch)} · 松开提交 ${commitTime.toFixed(1)} ms`);
}

async function checkDisplayAndWorker(view, name) {
  element('tabDisplay').click();
  for (const [control, button] of [['高程', '#analysisSeg [data-layer="elevation"]'], ['湿度', '#analysisSeg [data-layer="moisture"]'],
    ['关闭分析', '#analysisSeg [data-layer="none"]'], ['墨线', '#styleSeg [data-style="ink"]'],
    ['暗夜', '#styleSeg [data-style="night"]'], ['羊皮纸', '#styleSeg [data-style="parchment"]']]) {
    const start = performance.now();
    const target = find(button);
    target.click();
    await nextFrame();
    expect(target.classList.contains('active'), control + '切换未生效');
    print(`${control} · ${Math.round(performance.now() - start)} ms`);
  }
  let workerCompleted = false;
  class ObservedWorker extends view.Worker {
    constructor(...args) {
      super(...args);
      this.addEventListener('message', (event) => { workerCompleted ||= Boolean(event.data?.result); });
    }
  }
  view.Worker = ObservedWorker;
  element('tabGenerate').click();
  setControl('worldName', name, 'input');
  setControl('varSlider', 77, 'input');
  const start = performance.now();
  element('generateBtn').click();
  await waitFor(() => title() === name && !element('generateBtn').disabled, '应用参数重绘未完成');
  expect(workerCompleted, 'HTTP 重绘没有收到 Worker 结果');
  print(`应用参数后 Worker 重绘 · ${Math.round(performance.now() - start)} ms`);
}

async function checkProjects(view, name, files) {
  const landmark = '观雾塔';
  const note = '子图验收笔记';
  element('tabEdit').click();
  find('#toolGrid [data-tool="marker"]').click();
  selectPoint(0.48, 0.51);
  setControl('selName', landmark);
  element('regionalMaps').open = true;
  element('chooseMapRegion').click();
  pointer('pointerdown', 0.30, 0.32);
  pointer('pointermove', 0.64, 0.66);
  pointer('pointerup', 0.64, 0.66);
  expect(!element('createChildMap').disabled, '未生成区域选区');
  element('createChildMap').click();
  await waitFor(() => title().endsWith('区域图') && !element('parentFields').hidden, '子图未打开');
  selectLandmark(landmark);
  setControl('placeNote', note);
  setControl('placeTags', '观测,北境');
  element('savePlaceNote').click();
  element('previewParentSync').click();
  const pending = await waitFor(() => find('#syncChanges input[type="checkbox"]:enabled'), '子图改动未列入同步预览');
  expect(!pending.checked && element('commitParentSync').disabled, '同步预览有默认勾选');
  pending.click();
  element('commitParentSync').click();
  await waitFor(() => element('actionStatus').textContent.startsWith('已同步 1 个'), '母子图同步未提交');
  element('openParentMap').click();
  await waitFor(() => title() === name && element('actionStatus').textContent.includes('母图中的子图范围'), '未返回母图的选区');
  selectLandmark(landmark);
  expect(element('placeNote').value === note, '母图未收到笔记');
  print('子图裁切、按对象同步和返回母图 · 通过');

  element('tabArchive').click();
  const index = files.length;
  element('saveMapBtn').click();
  expect(files.length > index, '未生成工程文件');
  const file = files[index];
  const data = await file.blob;
  const payload = JSON.parse(await data.text());
  expect(file.name === name + '.fantasymap.json' && payload.version === 8 && payload.world.markers[0].notes === note,
    '工程文件未正确记录名称、版本或地点笔记');
  const transfer = new view.DataTransfer();
  transfer.items.add(new view.File([data], file.name, { type: 'application/json' }));
  const input = element('mapFileInput');
  input.files = transfer.files;
  input.dispatchEvent(new view.Event('change', { bubbles: true }));
  await waitFor(() => element('actionStatus').textContent.includes('已载入地图存档'), '工程文件未恢复');
  await waitFor(() => element('saveStatus').dataset.state === 'saved', '本地草稿未保存');

  await openMap('验收备用图');
  element('tabArchive').click();
  const select = element('draftSelect');
  const head = await waitFor(() => [...select.options].find((option) => option.value === 'draft:' + payload.projectId), '刷新后未找到测试草稿');
  setControl('draftSelect', head.value);
  element('restoreDraftBtn').click();
  await waitFor(() => title() === name, '刷新后未恢复测试草稿');
  selectLandmark(landmark);
  expect(element('placeNote').value === note, '跨刷新恢复后笔记丢失');
  print('v8 文件往返与 IndexedDB 跨刷新恢复 · 通过');
}

runButton.addEventListener('click', async function () {
  runButton.disabled = true;
  result.dataset.state = 'running';
  result.textContent = '';
  try {
    const name = '星灯海验收' + String(Date.now()).slice(-5);
    const regenerated = name + '重绘';
    const view = await openMap(name);
    print(navigator.userAgent + '\nCanvas DPR ' + view.devicePixelRatio);
    await checkLayouts(view);
    await checkInput();
    await checkDisplayAndWorker(view, regenerated);
    const files = captureDownloads(view);
    element('tabArchive').click();
    setControl('exportScale', 2);
    setControl('exportTitle', false);
    await inspectPng(files, 'exportBtn', 3200, 2000, regenerated + '-2x-map.png');
    setControl('exportTitle', true);
    await inspectPng(files, 'exportBtn', 3200, 2296, regenerated + '-2x-map.png');
    await checkProjects(view, regenerated, files);
    result.dataset.state = 'passed';
    print('浏览器验收通过');
  } catch (error) {
    result.dataset.state = 'failed';
    print('失败 · ' + error.message);
    console.error(error);
  } finally {
    runButton.disabled = false;
  }
});
