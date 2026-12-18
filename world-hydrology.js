(function (global) {
  'use strict';

  const NEIGHBORS = [
    [0, -1, 1], [-1, 0, 1], [1, 0, 1], [0, 1, 1],
    [-1, -1, Math.SQRT2], [1, -1, Math.SQRT2], [-1, 1, Math.SQRT2], [1, 1, Math.SQRT2]
  ];

  function floodQueue(level, order) {
    const cells = [];
    const earlier = function (a, b) {
      return level[a] < level[b] || (level[a] === level[b] && order[a] < order[b]);
    };
    return {
      get size() { return cells.length; },
      push(cell) {
        let position = cells.length;
        cells.push(cell);
        while (position > 0) {
          const parent = (position - 1) >> 1;
          if (!earlier(cell, cells[parent])) break;
          cells[position] = cells[parent];
          position = parent;
        }
        cells[position] = cell;
      },
      pop() {
        const first = cells[0];
        const last = cells.pop();
        if (!cells.length) return first;
        let position = 0;
        for (;;) {
          const left = position * 2 + 1;
          if (left >= cells.length) break;
          const right = left + 1;
          const child = right < cells.length && earlier(cells[right], cells[left]) ? right : left;
          if (!earlier(cells[child], last)) break;
          cells[position] = cells[child];
          position = child;
        }
        cells[position] = last;
        return first;
      }
    };
  }

  function visitNeighbors(cell, width, height, visit) {
    const x = cell % width;
    const y = Math.floor(cell / width);
    for (const [dx, dy, distance] of NEIGHBORS) {
      const nx = x + dx;
      const ny = y + dy;
      if (nx >= 0 && nx < width && ny >= 0 && ny < height) visit(ny * width + nx, distance);
    }
  }

  // Priority-Flood 只填平用于排水的计算面。地图本身的高度和湖泊保持原样。
  function routeDrainage(width, height, elevation, moisture, options = {}) {
    const length = width * height;
    const level = new Float32Array(length);
    const downstream = new Int32Array(length).fill(-2);
    const discovered = new Int32Array(length);
    const rank = new Int32Array(length).fill(-1);
    const visited = new Int32Array(length);
    const heap = floodQueue(level, discovered);
    let seen = 0;
    let landCount = 0;

    function openCell(i, parent, fillLevel) {
      downstream[i] = parent;
      level[i] = fillLevel;
      discovered[i] = seen++;
      heap.push(i);
    }

    for (let i = 0; i < length; i++) {
      const e = elevation[i];
      if (e <= 0) {
        downstream[i] = -1;
        continue;
      }
      const x = i % width;
      const y = Math.floor(i / width);
      let outlet = -1;
      visitNeighbors(i, width, height, function (j, distance) {
        if (outlet >= 0 || elevation[j] > 0) return;
        if (options.runoff && (distance !== 1 || (options.isOutlet && !options.isOutlet(j)))) return;
        outlet = j;
      });
      if (outlet >= 0 || x === 0 || x === width - 1 || y === 0 || y === height - 1) openCell(i, outlet, e);
    }

    while (heap.size) {
      const i = heap.pop();
      rank[i] = landCount;
      visited[landCount++] = i;
      visitNeighbors(i, width, height, function (j) {
        if (downstream[j] === -2 && elevation[j] > 0) openCell(j, i, Math.max(elevation[j], level[i]));
      });
    }

    const flow = new Float32Array(length);
    for (let k = 0; k < landCount; k++) {
      const i = visited[k];
      flow[i] = options.runoff ? options.runoff[i] : 0.12 + moisture[i] * moisture[i] * 1.8;
      if (downstream[i] < 0 || elevation[downstream[i]] <= 0) continue;
      // 坡面选最陡的已处理邻格。填平后的平面沿先到达的出流路径排水。
      let bestSlope = 0;
      visitNeighbors(i, width, height, function (j, distance) {
        if (rank[j] < 0 || rank[j] >= k) return;
        const slope = (level[i] - level[j]) / distance;
        if (slope > bestSlope) {
          bestSlope = slope;
          downstream[i] = j;
        }
      });
    }
    for (let k = landCount - 1; k >= 0; k--) {
      const i = visited[k];
      const next = downstream[i];
      if (next >= 0) flow[next] += flow[i];
    }
    return { level, downstream, flow, landCount, ...(options.trace ? { rank, visited } : {}) };
  }

  function riverNetwork(fields, options = {}) {
    const { width, height, elevation, moisture, waterType } = fields;
    const { downstream, flow, landCount } = routeDrainage(width, height, elevation, moisture);
    const threshold = options.threshold ?? Math.max(28, landCount * 0.0022);
    const active = new Uint8Array(downstream.length);
    const incoming = new Uint8Array(downstream.length);
    for (let i = 0; i < active.length; i++) {
      if (elevation[i] > 0 && flow[i] >= threshold) active[i] = 1;
    }
    for (let i = 0; i < active.length; i++) {
      const next = downstream[i];
      if (active[i] && next >= 0 && active[next]) incoming[next]++;
    }

    function point(i) {
      return {
        x: (i % width) / Math.max(1, width - 1) * fields.canvasWidth,
        y: Math.floor(i / width) / Math.max(1, height - 1) * fields.canvasHeight,
        w: Math.min(4, 0.6 + Math.sqrt(flow[i] / threshold) * 0.65)
      };
    }

    const rivers = [];
    for (let start = 0; start < active.length; start++) {
      if (!active[start] || incoming[start] === 1 || downstream[start] < 0) continue;
      const points = [point(start)];
      let current = start;
      let end;
      let outlet;
      for (;;) {
        end = downstream[current];
        const next = point(end);
        if (elevation[end] <= 0) {
          const from = points[points.length - 1];
          const t = elevation[current] / (elevation[current] - elevation[end]);
          const x = from.x + (next.x - from.x) * t;
          const y = from.y + (next.y - from.y) * t;
          if (x !== from.x || y !== from.y) {
            next.x = x;
            next.y = y;
          }
          next.w = from.w;
          outlet = waterType[end] === 2 ? 'lake' : 'ocean';
        } else if (downstream[end] < 0) {
          outlet = 'edge';
        } else if (incoming[end] !== 1) {
          outlet = 'confluence';
        }
        points.push(next);
        if (outlet) break;
        current = end;
      }
      rivers.push({
        id: 'river-' + start + '-' + end, startCell: start, endCell: end, outlet: outlet,
        points: points, scale: 1, derived: true
      });
    }
    return rivers;
  }

  function drainageSignature(elevation, moisture, oceanFlag, lakeEdges) {
    const heights = new Uint32Array(elevation.buffer, elevation.byteOffset, elevation.length);
    const wetness = new Uint32Array(moisture.buffer, moisture.byteOffset, moisture.length);
    let hash = 2166136261;
    for (let i = 0; i < heights.length; i++) {
      hash = Math.imul(hash ^ heights[i], 16777619);
      hash = Math.imul(hash ^ wetness[i], 16777619);
      hash = Math.imul(hash ^ oceanFlag[i], 16777619);
      if (lakeEdges) hash = Math.imul(hash ^ lakeEdges[i], 16777619);
    }
    return (hash >>> 0).toString(16).padStart(8, '0');
  }

  /* ================================================================
   * v7 河网：产流场 → 源头分类 → Priority-Flood → reach / Strahler 河序
   *          → 湖泊吞吐与内流盐湖 → 终点分类。
   * 旧 riverNetwork 原样保留给 v1–v6 配方逐字节复现。
   * ================================================================ */
  function ss(a, b, x) {
    const t = Math.max(0, Math.min(1, (x - a) / Math.max(1e-6, b - a)));
    return t * t * (3 - 2 * t);
  }

  /* 二叉最小堆：用两个 TypedArray，避免 v6 里按对象入堆的分配开销 */
  function makeHeap(capacity) {
    const key = new Float32Array(capacity + 1);
    const val = new Int32Array(capacity + 1);
    let size = 0;
    return {
      get size() { return size; },
      push(k, v) {
        let i = size++;
        key[i] = k; val[i] = v;
        while (i > 0) {
          const p = (i - 1) >> 1;
          if (key[p] <= key[i]) break;
          const tk = key[p], tv = val[p];
          key[p] = key[i]; val[p] = val[i];
          key[i] = tk; val[i] = tv;
          i = p;
        }
      },
      pop() {
        const out = val[0];
        if (--size > 0) {
          key[0] = key[size]; val[0] = val[size];
          let i = 0;
          for (;;) {
            const l = i * 2 + 1;
            if (l >= size) break;
            const r = l + 1;
            const c = r < size && key[r] < key[l] ? r : l;
            if (key[i] <= key[c]) break;
            const tk = key[c], tv = val[c];
            key[c] = key[i]; val[c] = val[i];
            key[i] = tk; val[i] = tv;
            i = c;
          }
        }
        return out;
      }
    };
  }

  /* 四邻域 Priority-Flood：填平洼地后按最先到达者定下游，再逆序累积流量 */
  function routeDrainageV2(width, height, elevation, runoff, waterType) {
    const N = width * height;
    const level = new Float32Array(N);
    const downstream = new Int32Array(N).fill(-1);
    const rank = new Int32Array(N).fill(-1);
    const visited = new Int32Array(N);
    const heap = makeHeap(N);
    let seen = 0;
    for (let y = 0; y < height; y++) {
      const row = y * width;
      for (let x = 0; x < width; x++) {
        const i = row + x;
        if (elevation[i] <= 0) continue;
        /* -3 入海、-4 入湖、-2 出图。边缘衰减已保证图框四周是海，
           所以边界格按入海处理，"出图"应极少出现。 */
        let outlet = 0;
        if (x === 0 || y === 0 || x === width - 1 || y === height - 1) outlet = -3;
        else if (elevation[i - 1] <= 0 || elevation[i + 1] <= 0 ||
          (y > 0 && elevation[i - width] <= 0) ||
          (y < height - 1 && elevation[i + width] <= 0)) {
          outlet = -3;
          if (elevation[i - 1] <= 0 && waterType[i - 1] === 2) outlet = -4;
          else if (elevation[i + 1] <= 0 && waterType[i + 1] === 2) outlet = -4;
          else if (y > 0 && elevation[i - width] <= 0 && waterType[i - width] === 2) outlet = -4;
          else if (y < height - 1 && elevation[i + width] <= 0 && waterType[i + width] === 2) outlet = -4;
        }
        if (outlet) {
          level[i] = elevation[i];
          downstream[i] = outlet;
          heap.push(level[i], i);
        }
      }
    }
    while (heap.size) {
      const i = heap.pop();
      if (rank[i] >= 0) continue;
      rank[i] = seen;
      visited[seen++] = i;
      const x = i % width;
      const y = (i / width) | 0;
      const l = level[i];
      let j;
      if (x > 0) {
        j = i - 1;
        if (elevation[j] > 0 && rank[j] < 0) { level[j] = Math.max(elevation[j], l); downstream[j] = i; heap.push(level[j], j); }
      }
      if (x < width - 1) {
        j = i + 1;
        if (elevation[j] > 0 && rank[j] < 0) { level[j] = Math.max(elevation[j], l); downstream[j] = i; heap.push(level[j], j); }
      }
      if (y > 0) {
        j = i - width;
        if (elevation[j] > 0 && rank[j] < 0) { level[j] = Math.max(elevation[j], l); downstream[j] = i; heap.push(level[j], j); }
      }
      if (y < height - 1) {
        j = i + width;
        if (elevation[j] > 0 && rank[j] < 0) { level[j] = Math.max(elevation[j], l); downstream[j] = i; heap.push(level[j], j); }
      }
    }
    const flow = new Float32Array(N);
    for (let i = 0; i < N; i++) if (elevation[i] > 0) flow[i] = runoff[i];
    for (let k = seen - 1; k >= 0; k--) {
      const i = visited[k];
      const d = downstream[i];
      if (d >= 0) flow[d] += flow[i];
    }
    return { downstream, flow, level, rank, visited, seen };
  }

  const SOURCE_KINDS = ['glacier', 'mountain', 'plateau', 'lakeOutlet', 'wetland', 'rain', 'confluence'];
  const OUTLET_KINDS = ['ocean', 'lake', 'swamp', 'confluence', 'endorheic', 'edge'];

  function classifyLakes(fields) {
    const { width, height, elevation, moisture, waterType, regions, cellKm = 5 } = fields;
    const lakes = [];
    for (const region of regions) {
      if (region.type !== 'lake') continue;
      const rim = new Set();
      for (const cell of region.cells) visitNeighbors(cell, width, height, (neighbor, distance) => {
        if (distance === 1 && waterType[neighbor] === 0) rim.add(neighbor);
      });
      let low = Infinity, sumHeight = 0, sumWet = 0;
      for (const cell of rim) {
        const e = elevation[cell];
        low = Math.min(e, low);
        sumHeight += e;
        let wet = moisture[cell], samples = 1;
        visitNeighbors(cell, width, height, (neighbor, distance) => {
          if (distance !== 1 || waterType[neighbor] !== 0 || rim.has(neighbor)) return;
          wet += moisture[neighbor];
          samples++;
        });
        sumWet += wet / samples;
      }
      const wet = rim.size ? sumWet / rim.size : 0;
      const salt = rim.size > 0 && region.area * cellKm ** 2 >= 1250 &&
        sumHeight / rim.size - low < 0.10 && wet < 0.47;
      region.salt = salt;
      region.rim = Array.from(rim);
      lakes.push({ regionId: region.id, low, wet, salt, area: region.area, cells: region.cells, rim: region.rim });
    }
    return lakes;
  }

  function connectLakeOverflows(fields, lakes, runoff, route, channelThreshold, balanceWater) {
    const { width, height, elevation, moisture, temperature, waterType } = fields;
    const wetLakes = [];
    for (const lake of lakes) {
      if (lake.salt || !lake.rim.length || lake.wet < 0.46) continue;
      let water = 0, warmth = 0;
      for (const cell of lake.cells) {
        water += route.flow[cell];
        if (balanceWater) warmth += temperature?.[cell] ?? 0.5;
      }
      const heat = warmth / lake.area;
      const evaporation = balanceWater ? lake.area * (0.02 + 0.18 * heat ** 2) * (1 - lake.wet) : 0;
      if (water - evaporation >= channelThreshold) wetLakes.push({ lake, evaporation });
    }
    if (!wetLakes.length) return new Map();
    const marine = routeDrainage(width, height, elevation, moisture, {
      runoff, isOutlet: (cell) => waterType[cell] === 1
    });
    const spill = new Map();
    const outletByWater = new Map();
    const evaporationByOutlet = new Map();
    for (const { lake, evaporation } of wetLakes) {
      let outlet = -1;
      for (const cell of lake.rim) {
        if (marine.downstream[cell] === -2 || marine.level[cell] - lake.low > 0.12) continue;
        if (outlet < 0 || marine.level[cell] < marine.level[outlet] ||
            (marine.level[cell] === marine.level[outlet] && elevation[cell] < elevation[outlet])) outlet = cell;
      }
      if (outlet < 0) continue;
      const representative = lake.cells[0];
      for (const cell of lake.cells) outletByWater.set(cell, representative);
      if (!spill.has(outlet)) spill.set(outlet, lake.regionId);
      if (evaporation > 0) evaporationByOutlet.set(representative, evaporation);
      route.downstream[representative] = outlet;
      for (let cell = outlet; cell >= 0 && elevation[cell] > 0; cell = marine.downstream[cell]) {
        route.downstream[cell] = marine.downstream[cell];
      }
    }
    if (!spill.size) return spill;

    const nextFlow = new Int32Array(route.downstream);
    const incoming = new Uint32Array(elevation.length);
    const queue = new Int32Array(elevation.length);
    route.flow.set(runoff);
    for (let i = 0; i < nextFlow.length; i++) {
      const next = nextFlow[i];
      if (next < 0) continue;
      nextFlow[i] = outletByWater.get(next) ?? next;
      incoming[nextFlow[i]]++;
    }
    let tail = 0;
    for (let i = 0; i < nextFlow.length; i++) if (!incoming[i]) queue[tail++] = i;
    for (let head = 0; head < tail; head++) {
      const cell = queue[head];
      const next = nextFlow[cell];
      if (next < 0) continue;
      route.flow[next] += Math.max(0, route.flow[cell] - (evaporationByOutlet.get(cell) || 0));
      if (--incoming[next] === 0) queue[tail++] = next;
    }
    return spill;
  }

  function separateCrowdedTributaries(reaches, fields) {
    const { width, height, elevation, cellKm = 12 } = fields;
    const spacing = Math.max(2, Math.min(4, Math.round(55 / cellKm)));
    const owners = new Int32Array(elevation.length).fill(-1);
    const position = new Int32Array(elevation.length);
    const incoming = new Uint8Array(reaches.length);
    const ranked = reaches.map((_, index) => index).sort((a, b) => reaches[b].discharge - reaches[a].discharge);
    const kept = new Uint8Array(reaches.length);
    for (const reach of reaches) if (reach.outReach >= 0) incoming[reach.outReach]++;
    const tangent = (cells, index) => {
      const a = cells[Math.max(0, index - 2)], b = cells[Math.min(cells.length - 1, index + 2)];
      return [b % width - a % width, Math.floor(b / width) - Math.floor(a / width)];
    };
    for (const index of ranked) {
      const river = reaches[index];
      const cells = river.cells;
      if (!incoming[index] && !river.viaLake && river.outReach >= 0 && cells.length >= 7) {
        let matches = 0, counted = 0;
        for (let j = 1; j < cells.length - 2; j += 2) {
          const cell = cells[j], x = cell % width, y = Math.floor(cell / width);
          if (elevation[cell] < 0.27) continue;
          counted++;
          const [dx, dy] = tangent(cells, j);
          let parallel = false;
          for (let py = Math.max(0, y - spacing); py <= Math.min(height - 1, y + spacing) && !parallel; py++) {
            for (let px = Math.max(0, x - spacing); px <= Math.min(width - 1, x + spacing); px++) {
              const near = py * width + px;
              const other = reaches[owners[near]];
              if (!other || other.discharge < river.discharge * 1.18) continue;
              const [sx, sy] = tangent(other.cells, position[near]);
              const length = Math.hypot(dx, dy) * Math.hypot(sx, sy);
              if (length && dx * sx + dy * sy >= length * 0.92) { parallel = true; break; }
            }
          }
          if (parallel) matches++;
        }
        if (counted >= 3 && matches / counted >= 0.66) continue;
      }
      kept[index] = 1;
      for (let j = 0; j < cells.length; j++) {
        if (owners[cells[j]] >= 0) continue;
        owners[cells[j]] = index;
        position[cells[j]] = j;
      }
    }
    const remap = new Int32Array(reaches.length).fill(-1);
    const visible = reaches.filter((_, index) => kept[index]);
    let index = 0;
    for (let i = 0; i < kept.length; i++) if (kept[i]) remap[i] = index++;
    for (const river of visible) if (river.outReach >= 0) river.outReach = remap[river.outReach];
    return visible;
  }

  function includeIslandMainstems(fields, drainage, active, landCount, reference) {
    const { islandTerritories, moisture, elevation, waterType } = fields;
    if (!islandTerritories) return;
    const { ofCell, list } = islandTerritories;
    const { flow, downstream, rank, visited, landCount: routed } = drainage;
    const visible = new Uint8Array(list.length);
    const length = new Uint16Array(elevation.length);
    const best = new Int32Array(list.length).fill(-1);
    const value = new Float32Array(list.length);
    const wetSum = new Float32Array(list.length);
    for (let i = 0; i < ofCell.length; i++) {
      const land = ofCell[i];
      if (land < 0 || list[land].area < landCount * 0.06) continue;
      wetSum[land] += moisture[i];
      if (active[i] && active[downstream[i]]) visible[land] = 1;
    }
    for (let k = 0; k < routed; k++) {
      const cell = visited[k], next = downstream[cell], land = ofCell[cell];
      if (land < 0 || next < 0 || visible[land] || wetSum[land] < list[land].area * 0.48) continue;
      // Only trace routes which terminate at marine water.
      if (waterType[next] !== 1 && (rank[next] >= rank[cell] || !length[next])) continue;
      length[cell] = length[next] + 1;
      if (length[cell] < 6 || flow[cell] < reference * 0.28) continue;
      const score = Math.sqrt(length[cell]) * flow[cell];
      if (score > value[land]) { value[land] = score; best[land] = cell; }
    }
    for (const start of best) {
      for (let cell = start; cell >= 0 && length[cell]; cell = downstream[cell]) active[cell] = 1;
    }
  }

  function buildConnectedHydrology(fields, options = {}) {
    const { width, height, elevation: elev, moisture, temperature, waterType, regions, cellRegion } = fields;
    const runoff = new Float32Array(elev.length);
    let landCount = 0;
    for (let i = 0; i < elev.length; i++) {
      if (elev[i] <= 0) continue;
      landCount++;
      const wet = Math.max(0, moisture[i] - 0.16);
      const temp = temperature?.[i] ?? 0.5;
      const snow = ss(0.06, 0.30, temp) * (1 - ss(0.36, 0.58, temp));
      runoff[i] = 0.014 + wet ** 2 * 1.85 + wet * snow * ss(0.37, 0.73, elev[i]) * 0.38;
      if (regions[cellRegion[i]]?.type === 'swamp') runoff[i] *= 0.72;
    }
    const route = routeDrainage(width, height, elev, moisture, { runoff, trace: Boolean(fields.islandTerritories) });
    const lakes = classifyLakes(fields);
    const reference = Math.max(36, Math.sqrt(landCount) * 0.19);
    const spills = connectLakeOverflows(fields, lakes, runoff, route, reference, options.balanceWater);
    const { downstream, flow } = route;
    const sortedFlow = [];
    for (let i = 0; i < elev.length; i += 5) if (elev[i] > 0) sortedFlow.push(flow[i]);
    sortedFlow.sort((a, b) => a - b);
    const threshold = Math.max(reference, sortedFlow[Math.floor(sortedFlow.length * 0.974)] || 0);
    const active = new Uint8Array(elev.length);
    const incoming = new Uint8Array(elev.length);
    const startToReach = new Int32Array(elev.length).fill(-1);
    for (let i = 0; i < active.length; i++) if (elev[i] > 0 && flow[i] >= threshold) active[i] = 1;
    includeIslandMainstems(fields, route, active, landCount, reference);
    for (let i = 0; i < active.length; i++) {
      if (active[i] && active[downstream[i]]) incoming[downstream[i]]++;
    }
    const saltLakes = lakes.filter((lake) => lake.salt);
    let reaches = [];
    const cw = fields.canvasWidth || width;
    const ch = fields.canvasHeight || height;
    const headwaterKind = (i) => {
      if (spills.has(i)) return 'lakeOutlet';
      const kind = regions[cellRegion[i]]?.type;
      if ((temperature?.[i] ?? 0.5) < 0.17 && elev[i] > 0.7) return 'glacier';
      return ['mountain', 'plateau', 'swamp'].includes(kind) ? kind === 'swamp' ? 'wetland' : kind : 'rain';
    };
    for (let start = 0; start < active.length; start++) {
      if (!active[start] || (incoming[start] === 1 && !spills.has(start))) continue;
      const cells = [start];
      let end = start;
      let next = downstream[end];
      while (active[next] && incoming[next] === 1 && !spills.has(next)) {
        cells.push(next);
        end = next;
        next = downstream[end];
      }
      if (active[next]) cells.push(next);
      else if (cells.length === 1 && incoming[start] === 0) continue;
      const outletType = active[next] ? 'confluence' : next < 0 ? 'edge'
        : waterType[next] === 2 ? regions[cellRegion[next]]?.salt ? 'endorheic' : 'lake' : 'ocean';
      const discharge = flow[end];
      const stroke = Math.min(4.5, 0.55 + Math.log2(1 + discharge / threshold) * 0.75);
      const points = cells.map((cell, k) => {
        let x = cell % width, y = Math.floor(cell / width);
        if (k && k + 1 < cells.length) {
          const before = cells[k - 1], after = cells[k + 1];
          x = x * 0.54 + (before % width + after % width) * 0.23;
          y = y * 0.54 + (Math.floor(before / width) + Math.floor(after / width)) * 0.23;
        }
        return { x: x * cw / (width - 1), y: y * ch / (height - 1), w: stroke };
      });
      if (next >= 0 && !active[next]) {
        const fraction = elev[end] / Math.max(1e-6, elev[end] - elev[next]);
        points.push({ x: (end % width + (next % width - end % width) * fraction) * cw / (width - 1),
          y: (Math.floor(end / width) + (Math.floor(next / width) - Math.floor(end / width)) * fraction) * ch / (height - 1), w: stroke });
      }
      if (points.length < 2) continue;
      const kind = options.balanceWater && spills.has(start) ? 'lakeOutlet'
        : incoming[start] ? 'confluence' : headwaterKind(start);
      startToReach[start] = reaches.length;
      reaches.push({ id: 'river-' + start + '-' + (active[next] ? next : end),
        start, startCell: start, endCell: cells.length > 1 ? cells.at(-1) : next,
        cells, points, outlet: outletType, outletType, outletCell: active[next] ? next : end,
        downstreamCell: active[next] ? next : -1, outReach: -1, predecessors: [], order: 1,
        sourceKind: SOURCE_KINDS.indexOf(kind), fromRegion: spills.get(start) ?? -1,
        viaLake: kind === 'lakeOutlet', discharge, width: stroke, networkId: -1, mainstem: false, name: '' });
    }
    for (let i = 0; i < reaches.length; i++) {
      const river = reaches[i];
      river.outReach = river.downstreamCell < 0 ? -1 : startToReach[river.downstreamCell];
      if (river.outReach < 0 && river.outletType === 'confluence') river.outlet = river.outletType = 'edge';
      delete river.downstreamCell;
    }
    if (options.spaceTributaries) reaches = separateCrowdedTributaries(reaches, fields);
    const networks = groupConnectedRivers(reaches);
    const visible = new Uint8Array(elev.length);
    let visibleCells = 0;
    for (const river of reaches) for (const cell of river.cells) {
      if (!visible[cell]) { visible[cell] = 1; visibleCells++; }
    }
    return { rivers: reaches, networks, saltLakes, density: visibleCells / Math.max(1, landCount) };
  }

  function groupConnectedRivers(reaches) {
    for (const river of reaches) {
      river.predecessors = [];
      river.mainstem = false;
    }
    for (let i = 0; i < reaches.length; i++) {
      const next = reaches[reaches[i].outReach];
      if (next) next.predecessors.push(i);
    }
    const order = [];
    const incomingReaches = reaches.map((river, i) => {
      if (!river.predecessors.length) order.push(i);
      return river.predecessors.length;
    });
    for (let cursor = 0; cursor < order.length; cursor++) {
      const river = reaches[order[cursor]];
      const orders = river.predecessors.map((id) => reaches[id].order).sort((a, b) => b - a);
      river.order = orders.length ? orders[0] + Number(orders[0] === orders[1]) : 1;
      if (river.outReach >= 0 && --incomingReaches[river.outReach] === 0) order.push(river.outReach);
    }
    if (order.length !== reaches.length) throw new Error('河网包含循环汇流');
    const networks = [];
    for (const i of order.reverse()) {
      const river = reaches[i];
      if (river.outReach < 0) {
        river.networkId = networks.length;
        river.mainstem = true;
        networks.push({ id: river.networkId, mainstem: i, outletCell: river.outletCell, outletType: river.outletType,
          maxOrder: river.order, saltOut: river.outletType === 'endorheic', discharge: river.discharge, name: '',
          reaches: [], nameAnchor: river.points[Math.floor(river.points.length / 2)] });
      } else {
        river.networkId = reaches[river.outReach].networkId;
      }
      networks[river.networkId].reaches.push(i);
    }
    return networks;
  }

  function buildHydrology(fields, options = {}) {
    const width = fields.width;
    const height = fields.height;
    const N = width * height;
    const elev = fields.elevation;
    const moist = fields.moisture;
    const waterType = fields.waterType;
    const temp = fields.temperature || new Float32Array(N).fill(0.5);
    const cellRegion = fields.cellRegion || null;
    const regions = fields.regions || [];
    const density = options.density ?? 0.035;
    const cw = fields.canvasWidth || width;
    const ch = fields.canvasHeight || height;

    /* 1. 产流场：雨 + 雪融 + 山泉；沙漠近于 0，沼泽不增产流 */
    const runoff = new Float32Array(N);
    let moistLandSum = 0;
    let moistLandCount = 0;
    for (let i = 0; i < N; i++) {
      if (elev[i] <= 0) continue;
      moistLandSum += moist[i];
      moistLandCount++;
      const m = moist[i];
      const t = temp[i] || 0.5;
      const e = elev[i];
      let r = 0.10 + m * m * 1.6 +
        Math.max(0, 0.22 - t) * 2.2 * ss(0.35, 0.70, e) +
        ss(0.55, 0.80, e) * 0.30;
      if (cellRegion) {
        const region = regions[cellRegion[i]];
        if (region && region.type === 'swamp') r *= 0.55;
      }
      runoff[i] = r;
    }

    /* 湖岸本身受水体蒸发影响总是偏湿，用全图陆地平均湿度判断气候干旱更合理 */
    const globalMoist = moistLandCount ? moistLandSum / moistLandCount : 0.5;
    const route = routeDrainageV2(width, height, elev, runoff, waterType);
    const downstream = route.downstream;
    const flow = route.flow;

    /* 2. 密度基准：流量分位数只用来定河宽，河格本身由分水岭源头沿下游追踪得出。
       直接按分位数取 3.5% 会让上游格被排除、下游高流量格各自成源，
       实测河序 85% 停在 1 级且无入海口。 */
    const values = [];
    let landCount = 0;
    for (let i = 0; i < N; i++) {
      if (elev[i] > 0) landCount++;
      if (elev[i] > 0 && flow[i] > 0) values.push(flow[i]);
    }
    /* threshold 只用于河宽，采样估算即可；全量排序大图要多花约 40 ms */
    const sampleStep = Math.max(1, Math.floor(values.length / 8000));
    const sampled = values.filter(function (_, i) { return i % sampleStep === 0; })
      .sort(function (a, b) { return a - b; });
    const threshold = sampled.length
      ? sampled[Math.max(0, Math.floor(sampled.length * (1 - density)))] : 1;

    /* 3. 湖泊：找湖岸最低的 pour point；封闭 + 干旱 + 面积 >50 判内流盐湖。
       有出口的湖不画穿湖水线，入湖与出湖各成一条 reach。 */
    const saltLakes = [];
    const lakeOutlets = [];
    for (const region of regions) {
      if (region.type !== 'lake') continue;
      let minShore = Infinity;
      let minCell = -1;
      let sumShore = 0;
      let shoreCount = 0;
      let sumMoist = 0;
      const rim = new Set();
      for (const c of region.cells) {
        const x = c % width;
        const y = (c / width) | 0;
        const neighbors = [
          x > 0 ? c - 1 : -1, x < width - 1 ? c + 1 : -1,
          y > 0 ? c - width : -1, y < height - 1 ? c + width : -1
        ];
        for (const n of neighbors) {
          if (n < 0 || elev[n] <= 0 || waterType[n] !== 0) continue;
          rim.add(n);
          sumShore += elev[n];
          sumMoist += moist[n];
          shoreCount++;
          if (elev[n] < minShore) { minShore = elev[n]; minCell = n; }
        }
      }
      if (!shoreCount) continue;
      const avgShore = sumShore / shoreCount;
      const avgMoist = sumMoist / shoreCount;
      const closed = avgShore - minShore <= 0.08;
      const salt = region.area > 50 && closed && globalMoist < 0.45;
      region.salt = salt;
      region.rim = Array.from(rim);
      if (salt) {
        saltLakes.push({
          regionId: region.id, area: region.area, moist: globalMoist,
          cells: region.cells, rim: region.rim
        });
      } else if (minCell >= 0 && avgShore - minShore > 0.04) {
        lakeOutlets.push({ cell: minCell, regionId: region.id });
      }
    }

    /* 4. 源头：只取分水岭格（没有任何陆地格流入），按地形语义分类；
       低海拔干旱的平原源头直接抑制。再按产流潜力排序，沿下游追踪到 3.5% 陆地格。 */
    const incomingAll = new Uint8Array(N);
    for (let i = 0; i < N; i++) {
      const d = downstream[i];
      if (d >= 0) incomingAll[d]++;
    }
    const candidates = [];
    for (let i = 0; i < N; i++) {
      if (elev[i] <= 0 || incomingAll[i] !== 0) continue;
      const e = elev[i];
      const t = temp[i];
      const m = moist[i];
      const region = cellRegion ? regions[cellRegion[i]] : null;
      const rt = region ? region.type : '';
      let kind;
      if (t < 0.10 && e > 0.75) kind = 'glacier';
      else if (rt === 'mountain' && e > 0.40) kind = 'mountain';
      else if (rt === 'plateau' && e > 0.35) kind = 'plateau';
      else if (rt === 'swamp' && m > 0.70) kind = 'wetland';
      else if (e > 0.35 || m > 0.70) kind = 'rain';
      if (!kind) continue;
      candidates.push({
        cell: i, kind: kind,
        weight: runoff[i] * (1 + e * 2) * (kind === 'rain' ? 0.45 : 1)
      });
    }
    for (const outlet of lakeOutlets) {
      candidates.push({
        cell: outlet.cell, kind: 'lakeOutlet', weight: 1e6, regionId: outlet.regionId
      });
    }
    candidates.sort(function (a, b) { return b.weight - a.weight; });
    const active = new Uint8Array(N);
    const sourceType = new Int8Array(N).fill(-1);
    const sourceRegion = new Int32Array(N).fill(-1);
    let activeCount = 0;
    const cap = Math.round(landCount * density);
    /* 轮转推进：每条支流每轮走一格，而不是让高权重主河先占满配额。
       否则支流没有机会汇入，河序会停在 1–2 级（实测 3 级以上只有 7%）。 */
    /* 分水岭格可能有上万个，若不限源头数，轮转第一轮就会耗尽配额、每条河只剩一格。
       按产流潜力取前若干源头，让每条河平均能走 14 格并形成汇流。 */
    const maxSources = Math.max(10, Math.round(cap / 40));
    let cursor = 0;
    function makeWalkers(list) {
      return list.map(function (cand) { return { cand: cand, cur: cand.cell }; });
    }
    function walkWave(walkerList) {
      for (let step = 0; step < N && activeCount < cap && walkerList.length; step++) {
        const next = [];
        for (const walker of walkerList) {
          if (activeCount >= cap) break;
          const cur = walker.cur;
          if (cur < 0 || active[cur] || elev[cur] <= 0) continue;
          active[cur] = 1;
          activeCount++;
          if (sourceType[cur] < 0) {
            sourceType[cur] = SOURCE_KINDS.indexOf(walker.cand.kind);
            sourceRegion[cur] = walker.cand.regionId === undefined ? -1 : walker.cand.regionId;
          }
          walker.cur = downstream[cur];
          if (walker.cur >= 0 && !active[walker.cur] && elev[walker.cur] > 0) next.push(walker);
        }
        walkerList = next;
      }
      return walkerList;
    }
    cursor = Math.min(candidates.length, maxSources);
    walkWave(makeWalkers(candidates.slice(0, maxSources)));
    /* v9：主轮结束后若仍有河格预算，从剩余分水岭补几轮。
       分水岭汇入已有河道时 walker 会提前终止，主轮实测只覆盖 1.5–2.6%；
       补轮把实际覆盖推向 3.5% 预算，同时保留汇流拓扑。 */
    if (options.refillBudget) {
      for (let wave = 0; wave < 12 && activeCount < cap && cursor < candidates.length; wave++) {
        const before = activeCount;
        const take = Math.min(candidates.length - cursor,
          Math.max(8, Math.round((cap - activeCount) / 18)));
        cursor += take;
        walkWave(makeWalkers(candidates.slice(cursor - take, cursor)));
        if (activeCount === before) break;
      }
    }
    const incoming = new Uint8Array(N);
    for (let i = 0; i < N; i++) {
      if (!active[i]) continue;
      const d = downstream[i];
      if (d >= 0 && active[d]) incoming[d]++;
    }

    /* 5. reach：源头 / 湖口 / 汇流点为节点，沿下游切段 */
    const reachOf = new Int32Array(N).fill(-1);
    const reaches = [];
    function startReach(start, kind, viaLake, fromRegion) {
      const id = reaches.length;
      const cells = [];
      let cur = start;
      let outletType = null;
      let outletCell = -1;
      for (let guard = 0; guard < N; guard++) {
        if (cur < 0 || !active[cur] || reachOf[cur] >= 0) {
          outletType = 'confluence';
          outletCell = cur;
          break;
        }
        reachOf[cur] = id;
        cells.push(cur);
        const d = downstream[cur];
        if (d < 0 || !active[d]) {
          outletType = d === -4 ? 'lake' : d === -3 ? 'ocean' : d === -2 ? 'edge'
            : (waterType[d] === 2 ? 'lake' : 'ocean');
          outletCell = cur;
          break;
        }
        if (incoming[d] >= 2) {
          outletType = 'confluence';
          outletCell = d;
          break;
        }
        if (cellRegion && regions[cellRegion[d]] && regions[cellRegion[d]].type === 'swamp' &&
            flow[d] < threshold * 4) {
          outletType = 'swamp';
          outletCell = cur;
          break;
        }
        cur = d;
      }
      /* 单格河段没有可绘制的线，也不符合存档校验，直接丢弃并释放占位 */
      if (cells.length < 2) {
        for (const cell of cells) reachOf[cell] = -1;
        return -1;
      }
      if (outletType === 'lake' && outletCell >= 0) {
        /* 河段在湖岸终止（downstream 是 -4，不是湖格号），看相邻水域是否盐湖 */
        const x = outletCell % width;
        const y = (outletCell / width) | 0;
        const neighbors = [
          x > 0 ? outletCell - 1 : -1, x < width - 1 ? outletCell + 1 : -1,
          y > 0 ? outletCell - width : -1, y < height - 1 ? outletCell + width : -1
        ];
        if (neighbors.some(function (n) {
          return n >= 0 && waterType[n] === 2 && cellRegion && regions[cellRegion[n]] &&
            regions[cellRegion[n]].salt;
        })) outletType = 'endorheic';
      }
      reaches.push({
        id: id, cells: cells, start: cells[0], sourceKind: kind, viaLake: !!viaLake,
        fromRegion: fromRegion === undefined ? -1 : fromRegion,
        outletType: outletType || 'edge', outletCell: outletCell,
        outReach: -1, order: 1, predecessors: [], discharge: 0, width: 0.6,
        networkId: -1, mainstem: false, name: '', points: []
      });
      return id;
    }

    for (let i = 0; i < N; i++) {
      if (active[i] && incoming[i] === 0 && sourceType[i] >= 0) {
        startReach(i, sourceType[i], false, sourceRegion[i]);
      }
    }
    for (const outlet of lakeOutlets) {
      if (reachOf[outlet.cell] < 0) {
        startReach(outlet.cell, SOURCE_KINDS.indexOf('lakeOutlet'), true, outlet.regionId);
      }
    }
    for (let i = 0; i < N; i++) {
      if (active[i] && incoming[i] >= 2 && reachOf[i] < 0) {
        startReach(i, SOURCE_KINDS.indexOf('confluence'), false);
      }
    }
    for (let i = 0; i < N; i++) {
      if (active[i] && reachOf[i] < 0) startReach(i, SOURCE_KINDS.indexOf('rain'), false);
    }

    /* 6. 河段衔接与 Strahler 河序 */
    for (const r of reaches) {
      if (r.outletType !== 'confluence' || r.outletCell < 0) continue;
      const target = reachOf[r.outletCell];
      if (target >= 0 && target !== r.id) {
        r.outReach = target;
        reaches[target].predecessors.push(r.id);
        continue;
      }
      /* 汇流点因河格配额用尽而未被纳入：沿下游找最近的河段或水域，
         避免留下 outletType=confluence 却没有 outReach 的悬空河段。 */
      let cur = r.outletCell;
      for (let guard = 0; guard < N; guard++) {
        const d = downstream[cur];
        if (d < 0 || !active[d]) {
          r.outletType = d === -4 ? 'lake' : d === -3 ? 'ocean' : d === -2 ? 'edge' : 'ocean';
          r.outletCell = cur;
          break;
        }
        const next = reachOf[d];
        if (next >= 0 && next !== r.id) {
          r.outReach = next;
          reaches[next].predecessors.push(r.id);
          break;
        }
        cur = d;
      }
    }
    const indegree = reaches.map(function (r) { return r.predecessors.length; });
    const orderInputs = reaches.map(function () { return []; });
    const queue = [];
    for (const r of reaches) if (!indegree[r.id]) queue.push(r.id);
    while (queue.length) {
      const id = queue.shift();
      const r = reaches[id];
      if (!r.predecessors.length) r.order = 1;
      const out = r.outReach;
      if (out < 0) continue;
      orderInputs[out].push(r.order);
      if (--indegree[out] === 0) {
        const sorted = orderInputs[out].slice().sort(function (a, b) { return b - a; });
        const max = sorted[0] || 1;
        const ties = sorted.filter(function (o) { return o === max; }).length;
        reaches[out].order = ties >= 2 ? max + 1 : max;
        queue.push(out);
      }
    }

    /* 7. 河网与干流：按出口归网，每一网取一条最长/最大流量路径做干流 */
    const networkOf = new Int32Array(reaches.length).fill(-1);
    const networks = [];
    for (const seed of reaches) {
      if (networkOf[seed.id] >= 0) continue;
      const chain = [];
      let cur = seed.id;
      while (cur >= 0 && cur < reaches.length && networkOf[cur] < 0) {
        chain.push(cur);
        cur = reaches[cur].outReach;
      }
      const nid = networks.length;
      const end = reaches[chain[chain.length - 1]];
      let maxOrder = 1;
      let best = chain[0];
      let bestFlow = -1;
      for (const id of chain) {
        networkOf[id] = nid;
        const r = reaches[id];
        if (r.order > maxOrder) maxOrder = r.order;
        const d = r.outletCell >= 0 ? r.outletCell : r.cells[r.cells.length - 1];
        if (flow[d] > bestFlow) { bestFlow = flow[d]; best = id; }
      }
      reaches[best].mainstem = true;
      const saltOut = end.outletType === 'endorheic' ||
        (end.outletType === 'lake' && regions.some(function (r) {
          return r.salt && end.outletCell >= 0 && r.cells.indexOf(end.outletCell) >= 0;
        }));
      networks.push({
        id: nid, outletCell: end.outletCell, outletType: end.outletType,
        maxOrder: maxOrder, saltOut: !!saltOut, mainstem: best, reaches: chain,
        discharge: bestFlow, name: ''
      });
    }

    /* 8. 输出：河宽按流量对数分级，points 兼容现有渲染 */
    let activeCells = 0;
    for (let i = 0; i < N; i++) if (active[i]) activeCells++;
    for (const r of reaches) {
      const endCell = r.outletCell >= 0 ? r.outletCell : r.cells[r.cells.length - 1];
      r.discharge = flow[endCell] || threshold;
      r.width = Math.max(0.6, Math.min(5.5,
        0.6 + 1.2 * Math.log2(1 + r.discharge / Math.max(1e-6, threshold))));
      r.points = r.cells.map(function (cell) {
        return {
          x: (cell % width) / Math.max(1, width - 1) * cw,
          y: Math.floor(cell / width) / Math.max(1, height - 1) * ch,
          w: r.width
        };
      });
      r.networkId = networkOf[r.id];
    }
    for (const net of networks) {
      const stem = reaches[net.mainstem];
      net.nameAnchor = stem.points.length
        ? stem.points[Math.floor(stem.points.length / 2)] : null;
    }

    /* 内部 reach.id 是数组索引（networkId / outReach 都按它寻址）；
       输出时换成存档可校验的字符串标识，模型仍按数组下标引用干流。 */
    const output = reaches.map(function (r) {
      const copy = Object.assign({}, r);
      copy.id = 'river-' + r.start + '-' +
        (r.outletCell >= 0 ? r.outletCell : r.cells[r.cells.length - 1]);
      return copy;
    });
    return {
      rivers: output, networks: networks, saltLakes: saltLakes,
      threshold: threshold, activeCells: activeCells,
      landCount: landCount, density: activeCells / Math.max(1, landCount),
      budgetCells: cap, sourceCandidates: candidates.length, sourcesUsed: cursor,
      sourceKinds: SOURCE_KINDS, outletKinds: OUTLET_KINDS
    };
  }

  /* v7 签名额外纳入温度：气候带 / 变体重掷会改变产流，必须触发河网重算 */
  function drainageSignatureV2(elevation, moisture, temperature, oceanFlag, lakeEdges) {
    /* drainageSignature 返回 8 位十六进制字符串，位运算前必须解析回数值，
       否则字符串会被转成 0，签名对高程变化完全不敏感。 */
    let hash = parseInt(drainageSignature(elevation, moisture, oceanFlag, lakeEdges), 16) >>> 0;
    const temps = new Uint32Array(temperature.buffer, temperature.byteOffset, temperature.length);
    for (let i = 0; i < temps.length; i++) hash = Math.imul(hash ^ temps[i], 16777619);
    return (hash >>> 0).toString(16).padStart(8, '0');
  }

  global.CartographerHydrology = {
    routeDrainage, riverNetwork, drainageSignature,
    routeDrainageV2, buildHydrology, buildConnectedHydrology, groupConnectedRivers, classifyLakes, drainageSignatureV2,
    SOURCE_KINDS, OUTLET_KINDS
  };
})(typeof window === 'undefined' ? self : window);
