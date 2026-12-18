(function (global) {
  'use strict';

  /* ================================================================
   * 自动道路网：地形成本面 + A* + 城邦最小生成树
   * 只读世界模型，返回路径（格点索引）与统计。
   * ================================================================ */

  function cellOf(x, y, CW, CH, GW, GH) {
    const gx = Math.max(0, Math.min(GW - 1, Math.round((x / CW) * (GW - 1))));
    const gy = Math.max(0, Math.min(GH - 1, Math.round((y / CH) * (GH - 1))));
    return gy * GW + gx;
  }

  function costGrid(model, GW, GH) {
    const elev = model.elev;
    const classes = model.landClasses;
    const cost = new Float32Array(GW * GH);
    for (let gy = 0; gy < GH; gy++) {
      for (let gx = 0; gx < GW; gx++) {
        const i = gy * GW + gx;
        if (elev[i] <= 0) {
          cost[i] = 24;
          continue;
        }
        let value = 1;
        const code = classes ? classes[i] : 0;
        if (code === 1) value += 3.4;        // 山地
        else if (code === 2) value += 2.2;   // 沼泽
        else if (code === 3) value += 0.9;   // 荒漠
        else if (code === 4) value += 0.85;  // 森林
        else if (code === 6) value += 0.55;  // 丘陵
        else if (code === 7) value += 0.45;  // 高原
        let slope = 0;
        if (gx > 0) slope = Math.max(slope, Math.abs(elev[i] - elev[i - 1]));
        if (gx < GW - 1) slope = Math.max(slope, Math.abs(elev[i] - elev[i + 1]));
        if (gy > 0) slope = Math.max(slope, Math.abs(elev[i] - elev[i - GW]));
        if (gy < GH - 1) slope = Math.max(slope, Math.abs(elev[i] - elev[i + GW]));
        cost[i] = value + slope * 30;
      }
    }
    return cost;
  }

  function createHeap() {
    const values = [];
    const priorities = [];
    const swap = function (a, b) {
      const value = values[a];
      values[a] = values[b];
      values[b] = value;
      const priority = priorities[a];
      priorities[a] = priorities[b];
      priorities[b] = priority;
    };
    return {
      get size() { return values.length; },
      push: function (value, priority) {
        values.push(value);
        priorities.push(priority);
        let i = values.length - 1;
        while (i > 0) {
          const parent = (i - 1) >> 1;
          if (priorities[parent] <= priorities[i]) break;
          swap(i, parent);
          i = parent;
        }
      },
      pop: function () {
        const top = values[0];
        const lastValue = values.pop();
        const lastPriority = priorities.pop();
        if (values.length) {
          values[0] = lastValue;
          priorities[0] = lastPriority;
          let i = 0;
          for (;;) {
            const left = i * 2 + 1;
            const right = left + 1;
            let smallest = i;
            if (left < values.length && priorities[left] < priorities[smallest]) smallest = left;
            if (right < values.length && priorities[right] < priorities[smallest]) smallest = right;
            if (smallest === i) break;
            swap(i, smallest);
            i = smallest;
          }
        }
        return top;
      }
    };
  }

  function findPath(cost, start, goal, GW, GH) {
    const total = GW * GH;
    if (start === goal) return [start];
    const gScore = new Float32Array(total).fill(Infinity);
    const cameFrom = new Int32Array(total).fill(-1);
    const closed = new Uint8Array(total);
    const heap = createHeap();
    const goalX = goal % GW;
    const goalY = (goal / GW) | 0;
    const heuristic = function (index) {
      const dx = (index % GW) - goalX;
      const dy = ((index / GW) | 0) - goalY;
      return Math.sqrt(dx * dx + dy * dy);
    };
    gScore[start] = 0;
    heap.push(start, heuristic(start));
    while (heap.size) {
      const current = heap.pop();
      if (current === goal) break;
      if (closed[current]) continue;
      closed[current] = 1;
      const cx = current % GW;
      const cy = (current / GW) | 0;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (!dx && !dy) continue;
          const nx = cx + dx;
          const ny = cy + dy;
          if (nx < 0 || ny < 0 || nx >= GW || ny >= GH) continue;
          const next = ny * GW + nx;
          if (closed[next]) continue;
          const step = dx && dy ? Math.SQRT2 : 1;
          const stepCost = ((cost[current] + cost[next]) * 0.5) * step;
          const tentative = gScore[current] + stepCost;
          if (tentative >= gScore[next]) continue;
          gScore[next] = tentative;
          cameFrom[next] = current;
          heap.push(next, tentative + heuristic(next) * 1.02);
        }
      }
    }
    if (goal !== start && cameFrom[goal] < 0) return null;
    const path = [];
    let cursor = goal;
    let guard = 0;
    while (cursor >= 0 && guard++ < total) {
      path.push(cursor);
      if (cursor === start) break;
      cursor = cameFrom[cursor];
    }
    if (path[path.length - 1] !== start) return null;
    path.reverse();
    return path;
  }

  function pathStats(path, cost, elev, GW, CW, CH) {
    let px = 0;
    let water = 0;
    let weighted = 0;
    for (let i = 1; i < path.length; i++) {
      const a = path[i - 1];
      const b = path[i];
      const ax = a % GW;
      const ay = (a / GW) | 0;
      const bx = b % GW;
      const by = (b / GW) | 0;
      const length = Math.hypot(bx - ax, by - ay) * (CW / (GW - 1));
      px += length;
      weighted += ((cost[a] + cost[b]) * 0.5) * Math.hypot(bx - ax, by - ay);
      if (elev[b] <= 0) water++;
    }
    return { px: px, water: water, weighted: weighted };
  }

  /* 城邦最小生成树：先按直线距离排序，再逐条寻路；已连通则跳过 */
  function network(options) {
    const model = options.model;
    const GW = options.GW;
    const GH = options.GH;
    const CW = options.CW;
    const CH = options.CH;
    const cities = options.cities || [];
    if (cities.length < 2) return { legs: [], totalPx: 0, waterLegs: 0 };
    const cost = costGrid(model, GW, GH);
    const nodes = cities.map(function (city) { return cellOf(city.x, city.y, CW, CH, GW, GH); });
    const parent = cities.map(function (_, i) { return i; });
    const find = function (i) {
      let root = i;
      while (parent[root] !== root) root = parent[root];
      while (parent[i] !== root) {
        const next = parent[i];
        parent[i] = root;
        i = next;
      }
      return root;
    };
    const union = function (a, b) {
      const ra = find(a);
      const rb = find(b);
      if (ra === rb) return false;
      parent[rb] = ra;
      return true;
    };

    const pairs = [];
    for (let i = 0; i < cities.length; i++) {
      for (let j = i + 1; j < cities.length; j++) {
        pairs.push({ i: i, j: j, distance: Math.hypot(cities[i].x - cities[j].x, cities[i].y - cities[j].y) });
      }
    }
    pairs.sort(function (a, b) { return a.distance - b.distance; });

    const legs = [];
    let totalPx = 0;
    let waterLegs = 0;
    for (const pair of pairs) {
      if (legs.length >= cities.length - 1) break;
      if (find(pair.i) === find(pair.j)) continue;
      const path = findPath(cost, nodes[pair.i], nodes[pair.j], GW, GH);
      if (!path) continue;
      union(pair.i, pair.j);
      const stats = pathStats(path, cost, model.elev, GW, CW, CH);
      totalPx += stats.px;
      if (stats.water > 0) waterLegs++;
      legs.push({
        from: pair.i,
        to: pair.j,
        fromName: cities[pair.i].name,
        toName: cities[pair.j].name,
        cells: path,
        px: stats.px,
        water: stats.water,
        weighted: stats.weighted
      });
    }
    return { legs: legs, totalPx: totalPx, waterLegs: waterLegs, cost: cost };
  }

  function travelDays(px, widthKm, CW, speedKmDay) {
    const kmPerPx = widthKm ? widthKm / CW : 1.5;
    const speed = speedKmDay || 30;
    return (px * kmPerPx) / speed;
  }

  global.CartographerRouting = { costGrid, findPath, network, travelDays, cellOf };
})(typeof window === 'undefined' ? self : window);
