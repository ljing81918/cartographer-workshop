(function (global) {
  'use strict';

  /* ================================================================
   * 命名风格包：按风格生成世界名、城邦名与地标名
   * 纯函数，传入确定性 rng 与已用集合，保证同种子同结果
   * ================================================================ */

  const PACKS = {
    classic: {
      label: '中式古典',
      worldA: ['苍', '玄', '九', '太', '长', '云', '碧', '幽', '白', '青', '洛', '淮'],
      worldB: ['澜', '霄', '荒', '溟', '穹', '州', '野', '泽', '离', '原', '川', '陵'],
      cityA: ['青', '白', '临', '安', '永', '清', '石', '赤', '洛', '淮', '嘉', '宁'],
      cityB: ['水', '河', '山', '原', '川', '谷', '林', '沙', '陵', '浦', '关', '阳'],
      cityC: ['城', '镇', '关', '堡', '驿', '邑', '州', '渡', '口', '集'],
      river: ['江', '河', '川', '水', '溪', '涧'],
      landmark: ['古渡', '断碑', '望楼', '旧祠', '石门', '孤塔', '野庙', '枯井', '残桥', '荒台']
    },
    xianxia: {
      label: '仙侠',
      worldA: ['玄', '太', '紫', '青', '灵', '幽', '昊', '瑶', '琼', '清'],
      worldB: ['霄', '冥', '渊', '华', '虚', '岚', '泉', '霞', '穹', '阙'],
      cityA: ['玄', '云', '紫', '青', '灵', '幽', '碧', '丹', '素', '玉'],
      cityB: ['霄', '岚', '泉', '霞', '溪', '崖', '林', '潭', '峰', '谷'],
      cityC: ['宗', '峰', '台', '阁', '墟', '洞', '观', '院', '城', '镇'],
      river: ['溪', '川', '河', '渊', '灵渠'],
      landmark: ['飞升台', '剑冢', '灵泉', '古洞', '断崖', '问心石', '云海', '丹炉', '残阵', '碑林']
    },
    western: {
      label: '西幻',
      worldA: ['Ael', 'Bran', 'Dorn', 'Eld', 'Fen', 'Gal', 'Mor', 'Thal', 'Vale', 'Wyn', 'Kar', 'Lor'],
      worldB: ['aria', 'mere', 'wood', 'hold', 'gard', 'wyn', 'march', 'fell', 'reach', 'vale'],
      cityA: ['Ael', 'Bran', 'Dorn', 'Eld', 'Fen', 'Gal', 'Mor', 'Thal', 'Vale', 'Wyn', 'Kar', 'Lor', 'Sel', 'Tor'],
      cityB: ['ric', 'mere', 'hold', 'ford', 'gard', 'wyn', 'thorpe', 'burg', 'stead', 'wick'],
      cityC: ['', '', '', '', ' Keep', ' Gate'],
      river: ['water', ' River', 'run', ' Brook'],
      landmark: ['Old Ford', 'Broken Spire', 'Watchtower', 'Grey Shrine', 'Stone Gate', 'Lone Tower', 'Ruined Keep', 'Salt Well']
    },
    norse: {
      label: '北欧',
      worldA: ['Bjorn', 'Eir', 'Fjord', 'Gard', 'Hald', 'Nor', 'Sig', 'Ulf', 'Val', 'Ygg', 'Skag', 'Hrim'],
      worldB: ['heim', 'vik', 'stad', 'fjell', 'gard', 'ness', 'holm', 'dal', 'mark', 'fell'],
      cityA: ['Bjorn', 'Eir', 'Fjord', 'Gard', 'Hald', 'Nor', 'Sig', 'Ulf', 'Val', 'Ygg', 'Skag', 'Hrim'],
      cityB: ['vik', 'stad', 'heim', 'fjell', 'ness', 'holm', 'dal', 'gard'],
      cityC: ['', '', '', 'hus', 'borg'],
      river: ['elv', 'foss', 'bekk'],
      landmark: ['Gamla Vad', 'Runsten', 'Vaktorn', 'Askhov', 'Grind', 'Enslig Torn', 'Odehall', 'Saltbrunn']
    },
    japanese: {
      label: '日式',
      worldA: ['朝', '霞', '霧', '霜', '藤', '桐', '桜', '月', '風', '雪', '白', '黒'],
      worldB: ['ヶ原', 'ヶ丘', 'の里', '川', '橋', '森', '浜', '崎', '野', '山'],
      cityA: ['朝', '霞', '霧', '霜', '藤', '桐', '桜', '月', '風', '雪'],
      cityB: ['川', '橋', '森', '浜', '崎', '野', '山', '原', '谷', '浦'],
      cityC: ['町', '村', '宿', '城', '関', '湊'],
      river: ['川', '瀬', '沢', '淵'],
      landmark: ['古い渡し', '石碑', '物見櫓', '朽ちた祠', '石门', '孤塔', '野社', '枯井戸']
    },
    eldritch: {
      label: '克苏鲁',
      worldA: ['R\'lyeh', 'Yog', 'Cth', 'Nyarl', 'Az', 'Dagon', 'Tsath', 'Hast', 'Zoth', 'Itha'],
      worldB: ['oth', 'eth', 'agg', 'ua', 'eph', 'qua', 'otha', 'ygg'],
      cityA: ['R\'lyeh', 'Yog', 'Cth', 'Nyarl', 'Az', 'Dagon', 'Tsath', 'Hast', 'Zoth', 'Itha'],
      cityB: ['oth', 'eth', 'agg', 'ua', 'eph', 'qua'],
      cityC: ['', '', '', ' Deep', ' Reach'],
      river: [' Slough', ' Deep', ' Tide'],
      landmark: ['The Drowned Arch', 'Black Monolith', 'Whispering Well', 'Sunken Shrine', 'Nameless Gate', 'Fungal Spire']
    }
  };

  const STYLES = Object.keys(PACKS).map(function (id) {
    return { id: id, label: PACKS[id].label };
  });

  function pick(list, rng) {
    return list[Math.min(list.length - 1, Math.floor(rng() * list.length))];
  }

  function tidy(name, styleId) {
    let text = String(name || '').replace(/\s+/g, ' ').trim();
    if (!text) return '';
    if (styleId === 'western' || styleId === 'norse') {
      text = text.replace(/^(\w)(\w+)/, function (_, first, rest) { return first.toUpperCase() + rest; });
    }
    if (styleId === 'eldritch') {
      text = text.replace(/^(\w)/, function (first) { return first.toUpperCase(); });
    }
    return text;
  }

  function make(styleId, kind, rng, used) {
    const pack = PACKS[styleId] || PACKS.classic;
    const taken = used || new Set();
    const build = function () {
      if (kind === 'world') return tidy(pick(pack.worldA, rng) + pick(pack.worldB, rng), styleId);
      if (kind === 'river') return tidy(pick(pack.cityA, rng) + pick(pack.river, rng), styleId);
      if (kind === 'landmark') return tidy(pick(pack.landmark, rng), styleId);
      const mid = rng() < 0.58 ? pick(pack.cityB, rng) : '';
      return tidy(pick(pack.cityA, rng) + mid + pick(pack.cityC, rng), styleId);
    };
    for (let attempt = 0; attempt < 80; attempt++) {
      const candidate = build();
      if (candidate && !taken.has(candidate)) {
        taken.add(candidate);
        return candidate;
      }
    }
    const base = build() || pack.label + '地';
    let suffix = 2;
    let candidate = base + ' ' + suffix;
    while (taken.has(candidate)) {
      suffix++;
      candidate = base + ' ' + suffix;
    }
    taken.add(candidate);
    return candidate;
  }

  function label(styleId) {
    return (PACKS[styleId] || PACKS.classic).label;
  }

  global.CartographerNames = { STYLES, PACKS, make, label };
})(typeof window === 'undefined' ? self : window);
