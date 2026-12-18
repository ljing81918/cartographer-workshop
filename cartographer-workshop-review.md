# 制图师工坊（cartographer-workshop）代码审查报告

- **被审对象**：https://github.com/ljing81918/cartographer-workshop
- **审查提交**：`1d8100f` —「制图师工坊 v13 A2 初始版本，含地图编辑器、生成引擎、说明书和验收资料」（仓库仅此 1 个提交）
- **审查性质的边界**：只做审计与方案，**未修改、未提交任何代码，未开 PR**
- **标注规则**：
  - `【事实】`——我实际运行命令或读到并逐项核对过的内容，附可复现命令
  - `【推断】`——依据代码结构与平台规范推导，**未在真实浏览器验证**，不应直接当结论引用

---

## 0. 结论速览

| 维度 | 判断 |
|---|---|
| 代码严谨度 | 高于同类个人项目：无 `innerHTML`/`eval`/网络请求，存档加载有完整类型与值域校验，ZIP 手写实现正确，129 个单元测试真实可跑且全绿 |
| 主要风险 | 不在安全，而在**交付一致性**（发布包与源码脱钩）、**存档体积**（大图单次 13.9MB 全量 base64）、**可维护性**（`app.js` 11,632 行单文件 + 47 处版本兼容分支） |
| 最紧急动作 | 阶段 0 的「单一发布出口 + README 更正」，零风险且立刻消除「用户拿到旧代码」 |
| 最大决策依赖 | 「旧配方逐字节复现」是否继续作为硬承诺——它直接决定版本兼容债能不能真正还掉 |

---

## 1. 审查范围与方法

### 1.1 范围

克隆成功，工作副本位于 `/workspace/cartographer-workshop`。

| 项目 | 实测值 |
|---|---|
| Git 提交数 | 1（`1d8100f`），分支 `main` |
| 受版本控制文件 | 101 个 |
| 源码规模 | 31,231 行（含测试） |
| 应用代码 | `app.js` 11,632 行 / 404 个函数 / 1 个 IIFE；`world-model.js` 3,257 行；`markers.js` 2,424 行；`styles.css` 2,809 行；`index.html` 1,068 行 |
| 其余模块 | `world-hydrology.js` 1,049、`map-ai-pack.js` 794、`map-vector-export.js` 446、`world-building.js` 426、`map-routing.js` 238、`map-diagnostics.js` 237、`world-terrain.js` 209、`map-workbench.js` 137、`project-drafts.js` 131、`name-styles.js` 125、`map-import.js` 73、`world-worker.js` 12 |
| 测试 | `tests/workshop.test.cjs` 3,554 行（内含手写 DOM/Canvas 桩）、3 个 Playwright 脚本、5 个 fixture |
| 文档与产物 | 20 份 `.md`、7 个 `.zip`、37 个 `.png`、1 份 4.3MB 系统说明书 HTML |
| 仓库体积 | `.git` 97MB（pack 95.88MiB / 108 objects），工作区 30MB |

架构形态：**无构建、无第三方运行时依赖、纯静态页 + Canvas 2D**，通过 11 个 `window.Cartographer*` 全局挂载模块（terrain / hydrology / world / building / routing / names / workbench / vector / diagnostics / aiPack / import）。

### 1.2 实际跑过的验证（可复现）

| 验证 | 命令 | 结果 |
|---|---|---|
| 单元测试 | `node --test tests/workshop.test.cjs` | **129/129 通过，211 秒**（Node 22.23.4；README 声明 Node 24，实测 22 亦可） |
| 世界生成耗时 | Node 内加载 `world-terrain/hydrology/name-styles/world-model`，调用 `runOperation('generate')` | 小 677ms / 中 1736ms / 大 2172ms（continents）；小 645 / 中 1497 / 大 2406ms（archipelago） |
| 存档体积 | 对 `elev/temp/moist/glyphDensity/oceanFlag/forced/plateauMask` 做与应用相同的 base64 编码并求和 | 小 3.5MB / 中 7.8MB / **大 13.9MB**；编码耗时 33 / 61 / 98ms |
| 发布包一致性 | 解压 7 个 zip，`cmp` 对比包内 `app.js` 与根目录 | 仅 `v13_A2` 与根目录**完全一致**；`v13` 包内为 452,543B，根目录为 469,242B |
| 静态风险扫描 | `grep` innerHTML / eval / fetch / XHR / `createObjectStore` / `addEventListener` | 见第 5 节 |
| 版本分支密度 | `grep -o "version >= [0-9]*" world-model.js \| sort \| uniq -c` | 47 处（`>=9` 11 处、`>=13` 7 处、`>=11` 6 处…） |

### 1.3 未做的验证

- 未在真实浏览器（Chrome/Edge/Firefox/Safari）中打开应用：本环境无 GUI 浏览器，故**所有渲染、内存峰值、`file://` 具体报错均为推断或据代码推导**。
- 未运行 `tests/browser-*.cjs`：需要 `playwright-core`，而仓库无 `package.json`，无法按文档安装。

---

## 2. 问题清单（按严重度排序）

### P0-1 发布包与源码脱钩，两个「v13」包内容不同

**位置**：仓库根目录 7 个 `.zip`；[README.md L7-L8](README.md#L7-L8)

**【事实】** 逐字节比对结果：

| 发布包 | 包内 `app.js` | 与根目录 `app.js`（469,242B）的关系 |
|---|---|---|
| `制图师工坊_v13_A2_离线验收包.zip` | 469,242 | **完全一致**（内含全部源码副本） |
| `制图师工坊_v13_离线验收包.zip` | 452,543 | **不一致，已过期** |
| `制图师工坊_v12_离线验收包.zip` | 451,294 | 不一致 |
| `制图师工坊_v11_离线验收包.zip` | 451,294 | 不一致 |
| `制图师工坊_v10_离线发布包.zip` | 442,818 | 不一致 |
| `制图师工坊_离线发布包.zip` | 275,203 | 不一致 |
| `制图师工坊_验收样例.zip` | 无源码 | 仅样例数据 |

补充事实：`v13_A2` 包内每个源码文件都与根目录逐字节相同，即**同一份代码在仓库里存了两遍**；而 `v13` 与 `v13_A2` 同名版本、内容不同。

**实际影响**：
1. README 把「Download ZIP」与离线包列为主要获取路径，用户拿到的是与仓库源码不同的代码；
2. 同一个版本号存在两份不同实现，且包内无 commit 哈希或构建时间可供区分；
3. 修复只进根目录、不进包，是最容易复发的缺陷——评审者会复现「已修复的 bug」，用户会报「按包无法复现」。

---

### P0-2 自动草稿：全量 base64、双版本保留、无压缩、无配额处理

**位置**：[app.js L5521](app.js#L5521-L5600) `serializeMap`、[app.js L5143](app.js#L5143-L5162) `encodeBytes/encodeField`、[app.js L5383](app.js#L5383-L5389) 自动保存节流、[app.js L5434](app.js#L5434-L5444) 失败回退、[project-drafts.js L53](project-drafts.js#L53-L68) `stageRevision`

**【事实】**
- 地形场以**未压缩 base64** 落盘，单次序列化地形部分实测：小 3.5MB / 中 7.8MB / **大 13.9MB**；仅编码就耗时 33/61/98ms。
- `stageRevision` 每次保存同时保留 `latest` 与 `previous` 两份，大图单工程约 28MB。
- 自动保存为 1600ms 防抖后**全量重写**，无增量 diff、无压缩。
- 保存失败时回退到内存 `sessionDrafts`，并提示「本页临时稿会随关闭而丢失」。

**【推断】**（依据上述事实与设备常态推导，未在浏览器实测）：
1. 大图每次自动保存要在主线程完成 ~14MB 字符串拼接 + `JSON.stringify` + IndexedDB 写入，表现为可感知的卡顿尖峰；
2. 多工程累积后易触发 `QuotaExceededError`；一旦进入内存回退态，用户继续编辑的全部改动**关页即丢**；
3. 启动时直接 `JSON.parse` 整份草稿（[app.js L11599](app.js#L11599-L11608)），大图首次进入有数百毫秒解析延迟，且以阻塞式 `window.confirm` 询问是否恢复。

---

### P0-3 首屏与 `file://` 路径在主线程同步生成，与 README 推荐用法冲突

**位置**：[app.js L3410](app.js#L3410-L3413)（`location.protocol === 'file:'` 直接走主线程）、[app.js L3448](app.js#L3448-L3449)（15s 超时回落主线程）、[app.js L11555](app.js#L11555-L11570)（首屏同步 `buildWorld`）、[README.md L8](README.md#L8)

**【事实】**
- Worker 已实现（`world-worker.js`，导入 `world-terrain/hydrology/name-styles/world-model`，且这 4 个模块内**无任何 `document`/`window` 引用**，可安全在 worker 内加载）。
- 但 `file:` 协议下**显式绕过 worker**，直接在主线程生成。
- 而 README 的首选启动方式正是「打开根目录的 index.html」（即 `file://`）。
- 实测生成耗时：0.65s（小）～2.4s（大）。

**【推断】**：Chrome/Edge 对 `file:` 源不提供可用的持久化存储与 worker 环境，因此 README 推荐路径会同时失去「后台生成」与「自动草稿」两项能力，默认落在降级态。代码里的降级提示做得完整，但这意味着**主路径 = 降级路径**。

---

### P1-1 `app.js` 单文件巨石，UI 逻辑不可单测

**位置**：[app.js L5](app.js#L5) 单个 IIFE，11,632 行、404 个函数、1,147 处 `el.` 直接取 DOM、1 个 31 字段的 `state` 闭包被全部函数共享

**【事实】** 模块边界只覆盖「生成引擎」部分；**渲染 + 交互 + 存档 + 导出 + 草稿 + 画廊全部在 `app.js` 内**，无内部命名空间、无依赖注入。

**实际影响**：
- 任何 UI 改动的影响面无法静态界定，只能靠通读；
- 「编辑 → 撤销 → 自动存档」这条链路无法单元测试，测试只能整体加载脚本；
- 新人上手成本 = 通读 1.1 万行；这也是后续所有改造的最大摩擦源。

---

### P1-2 测试护栏存在盲区：渲染全桩化，浏览器测试无法安装

**位置**：[tests/workshop.test.cjs L122](tests/workshop.test.cjs#L122-L134)、[tests/browser-release.cjs L9](tests/browser-release.cjs#L9)

**【事实】**
- 测试用 `Proxy` 作为 Canvas 上下文，未知方法一律返回空函数；`measureText` 固定返回「字符数 × 10」；
- 因此 `fillText`/`drawImage`/`measureText` 在测试中都是空操作或假数据，**标签避让、字号、描边、海岸线精度没有任何断言**；
- 三个 `tests/browser-*.cjs` 需要 `playwright-core`，但仓库无 `package.json`，无法按文档安装；README 只记录了两条 Node 命令，未提浏览器测试。

**实际影响**：渲染回归只能靠 `.screenshots/` 中 29 张人工基线图目测。「129 个测试全绿」不能作为渲染正确性的证据。

---

### P1-3 版本兼容矩阵：v1–v13 全量并存，旧路径不可删

**位置**：[world-model.js L47](world-model.js#L47) `GENERATOR_VERSION = 13`；模块内 **47 处** `version >= N` 分支；`app.js` 另有 25 处 `generatorVersion` 判断；`world-hydrology.js` 保留旧 `riverNetwork` 供 v1–v6 逐字节复现

**【事实】** 设计意图是「旧分享链接与旧存档必须逐字节复现」，这是产品承诺而非缺陷。

**实际影响**：
- 每新增一种大陆形态，都要在 47 个分支里确认历史行为未被扰动；
- 任何分支都不能删除，代码只增不减；
- 新读者无法判断「哪条是当前真实路径」，认知成本随版本线性增长。

---

### P1-4 工程化基建缺失

**【事实】** 无 `package.json`、无 lockfile、无 CI 配置（无 `.github`）、无 `LICENSE`、无 `.nvmrc`、无 lint 配置；`.gitignore` 中已写入 `node_modules/`，说明曾经预期存在依赖。

**实际影响**：开发/测试环境无法复现；无自动化门禁，129 个用例（211 秒）只能靠人记得跑；无许可证，二次分发与「离线包」场景存在法务空白。

---

### P1-5 仓库体积 97MB，二进制资产占绝对多数

**【事实】** `.git` 97MB（pack 95.88MiB）。构成：`.screenshots/` 73MB（29 张已跟踪）、根目录 10 张对比图约 18MB、7 个 zip 6.4MB、4.3MB 说明书 HTML（内嵌 65 张 base64 图）。`.gitignore` 已写 `/.screenshots/*`，但这些文件是被强制加入的。

**实际影响**：每次克隆/下载 97MB，而真正源码不足 1MB；弱网与移动端基本不可用；后续任何二进制增删都会永久留在历史中。

---

### P1-6 `markers.js` 五套符号方案重复实现

**位置**：[markers.js L9 / L501 / L1154 / L1563 / L2066](markers.js#L9)

**【事实】** 2,424 行内定义 5 套独立 `THEMES`，`function sword` 出现 3 次，`makeDraw` 被重复实现；五套方案结构高度相似但代码不共享。

**实际影响**：新增一套符号或修一个绘制 bug 需改 5 处；体积与维护成本随方案数线性膨胀。

---

### P2 其余问题

| 编号 | 位置 | 【事实】 | 实际影响 |
|---|---|---|---|
| P2-1 | [app.js L5690](app.js#L5690-L5714) `archiveList` / `archiveName` | 类型与数值范围均校验，但**无长度上限** | 异常或恶意存档塞入百万级城邦、超长名称 → 内存暴涨、列表与布局卡死。校验存在，缺的是上界 |
| P2-2 | [app.js L5176](app.js#L5176-L5193) | `PAYLOAD_STORE` 只被探测，**从未 `createObjectStore`**；DB 以无版本号方式打开 | 「大 payload 与索引分离」的设计未生效，新版用户该分支永不命中，草稿仍为单记录全量 |
| P2-3 | `app.js` 全文 | 无 `window.onerror` / `unhandledrejection` | `init()` 抛错时页面半死，用户只见空白或残缺 UI，只有控制台有信息 |
| P2-4 | [map-vector-export.js L382](map-vector-export.js#L375-L388)、[L416](map-vector-export.js#L416-L420) | GeoJSON 用像素坐标并显式声明 `coordinateSystem: 'map-pixels'`；SVG 底图为内嵌栅格 | 声明是诚实的，但 RFC 7946 消费方（QGIS/Mapbox）会当作经纬度渲染成无效图；SVG 只有文字是矢量 |
| P2-5 | [map-import.js L51](map-import.js#L44-L56) | 每像素在循环内新建 `distance` 闭包 | 采样模式下百万级像素重复分配；已先降采样到网格，影响有限 |
| P2-6 | [app.js L5661](app.js#L5661) 附近 `safeFileName` | 过滤非法字符，但**不截断长度** | 超长世界名（存档导入可绕过 26 字上限）导致文件名超 OS 限制，下载静默失败 |
| P2-7 | 20 份 `.md` + 4.3MB 说明书 | 文档与代码同仓、多份方案并存，无「当前有效」标识 | 读者难以判断哪份是现状、哪份是历史提案 |

---

## 3. 分阶段优化方案

依赖关系：

```
阶段0 止血（发布出口 / 基建）
  ├─→ 阶段1 存档与草稿重构   ── 可与阶段2 并行
  ├─→ 阶段2 app.js 拆分      ── 依赖阶段0 的 CI + 现有129 用例作护栏
  └─→ 阶段3 版本兼容治理      ── 依赖阶段1 的存档升级通道
             └─→ 阶段4 渲染与首屏性能 ── 依赖阶段2 的渲染层解耦
阶段5 交付能力补齐（GeoJSON / 矢量 / 文档收敛）── 独立，建议最后
```

### 阶段 0：止血——单一发布出口与可复现环境

- **优先级**：最高（其余阶段的前置）
- **目标**：消除「源码 / 发布包 / 说明书」三份真相；让测试可被自动执行
- **范围**
  1. 停止把 zip 提交进 git，发布包改由 CI 产出并挂 Release；历史 zip 不追删（成本高），自此冻结
  2. 新增 `package.json`（仅 `scripts` + `devDependencies: playwright-core`）、`.nvmrc`、`LICENSE`、最小 CI：单元测试 + `seed-baseline` 校验
  3. README 改为单一获取路径；补充「推荐用 `python -m http.server` 打开」并说明 `file://` 会失去后台生成与自动草稿
  4. 增加打包脚本 `tools/pack.mjs`，包内写入 `BUILD.json`（commit hash + 构建时间），杜绝同名不同内容
- **验收**：CI 绿；解压产物与根目录 `app.js` 哈希一致；README 只指向一种获取方式
- **回滚**：纯增量文件，删除即回滚
- **依赖**：无
- **风险**：不触碰运行代码，风险接近零

### 阶段 1：存档与草稿重构（对应 P0-2、P2-1、P2-2）

- **优先级**：高
- **目标**：把「每次编辑写 14MB」变成「只写变化量」，并保证配额失败不丢稿
- **范围**
  1. 地形场改用 `CompressionStream('gzip')` 或相对上一版的差分编码，目标大图单次 < 1.5MB
  2. 真正启用 `PAYLOAD_STORE`（提升 DB 版本 + `createObjectStore`），索引与 payload 分离；`previous` 保留改为按大小/时间上限 1 份
  3. 保存前用 `navigator.storage.estimate()` 检查余量，不足时先淘汰最旧草稿；进入内存回退时显式提示「本次改动仅存在本页」
  4. `archiveList` 加上限（建议 5,000 城邦 / 20,000 地标）、`archiveName` 截断至 120 字符、`loadMapFile` 加文件大小上限（建议 64MB）
- **验收**：大图自动保存 payload < 1.5MB；连续 200 次编辑后 IndexedDB 体积线性可控；构造 20 万城邦存档被明确拒绝并给出可读错误；**现有 129 用例零修改通过**（v1–v8 存档必须仍可打开）
- **回滚**：DB 版本升级不可逆，需保留旧记录只读兼容路径；代码层可通过开关退回旧 `serializeMap`
- **依赖**：阶段 0 的 CI 与存档 fixture

### 阶段 2：拆分 `app.js`（对应 P1-1、P1-2）

- **优先级**：高（中长期收益最大）
- **目标**：让 UI 逻辑可测、可定位
- **范围**（严格按「先纯函数、后状态」，禁止一次性重写）
  1. 抽取纯函数到独立文件：标签布局与避让、相机与视口换算、导出分页尺寸、快捷键映射、配方解析
  2. 把 DOM 绑定层拆为 `ui/` 模块（`drafts-ui`、`export-ui`、`editor-ui`），显式接收 `{state, model, el}`，不再共享闭包
  3. 渲染层（`drawMap` 及 20 余个子绘制函数）独立为 `render/`，保持 `ctx + scene` 纯输入输出，便于后续离屏渲染
  4. 测试侧给 DOM 桩补「可配置 `measureText` 宽度」，让标签避让具备真实断言
- **验收**：`app.js` 降至 4,000 行以下且仅剩装配与事件接线；抽出的纯函数有独立单测；**129 个原用例零修改通过**（判据是重构而非改行为）
- **回滚**：每抽一个模块单独提交，出问题只回退对应文件；`index.html` 的 `<script>` 顺序可回退
- **依赖**：阶段 0（否则无法证明「零修改通过」）

### 阶段 3：版本兼容治理（对应 P1-3）

- **优先级**：中（收益依赖产品取舍，见第 6 节）
- **目标**：把「代码里 47 个分支」换成「数据里 13 个快照」
- **范围**
  1. 为 v1–v13 各大陆形态固化为 fixture 哈希（`tests/fixtures/seed-baseline.json` + `multiseed-check.cjs` 已是雏形）
  2. 旧链接/旧存档进入时先「升级到当前配方」，生成路径只保留最近 2–3 个版本分支
  3. 明确弃用策略：低版本存档仍可打开（走升级），「逐字节复现」降级为「视觉等价 + fixture 哈希校验」
- **验收**：`world-model.js` 内 `version >=` 分支从 47 降到 12 以下；fixture 哈希全部命中；v1–v13 存档均可打开
- **回滚**：升级器与旧分支并存一个版本周期，通过开关切换
- **依赖**：阶段 1（需要存档升级通道）
- **注意**：若「逐字节复现」仍为硬承诺，本阶段只能收敛分支、不能删除，收益显著打折

### 阶段 4：渲染与首屏性能（对应 P0-3、P1-5 的体验部分）

- **优先级**：中
- **目标**：首屏不白屏，`file://` 下也能保持可交互
- **范围**
  1. `file://` 下不再静默回落：明确提示「后台生成不可用，建议本地服务器」，并将生成改为分帧执行（`requestIdleCallback` 切分）而非一次性 2.4s
  2. 首屏先画骨架/占位，几何生成交给 worker；草稿恢复从「启动时 `confirm` 阻塞」改为「地图就绪后的顶部提示条」
  3. 标签 `measureText` 结果按 `(font, text)` 缓存，避免每帧重复测量
  4. 大图默认档位改为按 `navigator.deviceMemory` 提示降档
- **验收**：小图首屏可交互 < 300ms；切换档位无 > 1s 白屏；`.screenshots` 基线目视无回退
- **回滚**：各项独立，可单独关闭
- **依赖**：阶段 2（渲染层已解耦）

### 阶段 5：交付能力补齐（对应 P2-4、P2-7）

- **优先级**：低（取决于是否有外部 GIS / 生图管线对接需求）
- **范围**
  1. GeoJSON 增加可选真实投影：由 `widthKm` 换算经纬度，输出 `bbox` 与投影开关
  2. SVG 增加「纯矢量底图」模式
  3. 文档收敛为「1 份现状说明 + 1 份方案目录」，历史提案归档至 `docs/archive/`
- **验收**：导出的 GeoJSON 可被 QGIS 正确加载；文档目录可一眼看出哪份是现状
- **回滚**：均为新增可选能力，默认行为不变
- **依赖**：阶段 0

---

## 4. 已核实无问题的项

以下是我**实际检查过并确认没有问题**的部分，列出以避免误报：

| 项 | 核实内容 |
|---|---|
| 注入面 | 全部 JS **无 `innerHTML` / `outerHTML` / `insertAdjacentHTML` / `eval` / `new Function` / `document.write`**；DOM 全部 `createElement` + `textContent` |
| SVG 输出 | 标题、标签文本均经 [esc()](map-vector-export.js#L13-L19) 转义（`& < > "`），不存在 SVG 注入 |
| 网络与隐私 | **零网络请求**：无 `fetch`/`XMLHttpRequest`/`WebSocket`/`sendBeacon`，无 CDN 外链，纯本地应用 |
| 存档校验 | 版本白名单、字段类型、数值值域、base64 长度、海洋标记值域均有检查（[app.js L5949](app.js#L5949-L6005)），并非「无校验」 |
| 分享链接解析 | 所有参数经 `clamp` 收敛到合法区间，版本号越界直接拒绝（`parseGenerationRecipe`） |
| ZIP 生成 | 手写 store-only 实现正确设置 UTF-8 标志位 `0x0800`（[map-ai-pack.js L60](map-ai-pack.js#L60)），Windows 解压中文文件名不乱码；中央目录字段偏移正确 |
| Worker 可行性 | `world-worker.js` 导入的 4 个模块内无 `document`/`window` 引用，可在 worker 中运行 |
| 内存自限 | 可见画布有 32MB 上限推导（[app.js L3620](app.js#L3620-L3629)），并按 `devicePixelRatio` 上限 2 收敛 |
| 撤销栈 | 上限 40 步（[app.js L6820](app.js#L6820-L6828)），无无界增长 |
| 动态列表 | 对象列表做了行级 diff 与「显示更多」分页，且只重建变化时（`renderObjectList`） |
| 单元测试 | 129 个用例真实执行、全部通过，不是占位断言 |
| 事件监听 | 183 处 `addEventListener` 全部绑定在常驻元素或随节点销毁的动态节点上，未发现重复注册造成的泄漏 |

---

## 5. 未核实项与信息缺口

**不要把这些当作结论使用：**

1. **真实浏览器表现**：渲染正确性、动画流畅度、内存峰值均未验证（本环境无 GUI 浏览器）。
2. **`file://` 下的具体行为**：IndexedDB 是否抛 `SecurityError`、worker 是否创建失败、提示文案是否如预期——据规范推断，未实测。
3. **跨浏览器差异**：Firefox / Safari 的 IndexedDB 配额策略、`CompressionStream` 支持度（阶段 1 方案依赖此项）未验证。
4. **生成耗时**：0.65–2.4s 为 Node 22 实测值；浏览器通常同量级但不保证，低端机可能更慢。
5. **演进历史**：仓库只有 1 个提交，无法判断这些债是「一次性生成」还是长期累积，因此方案按「存量代码、渐进改造」设计。
6. **`.screenshots/` 基线图的有效性**：未逐张比对它们是否仍能代表当前渲染结果。

---

## 6. 需要你拍板的取舍点

| # | 决策点 | 选项 A | 选项 B | 影响 |
|---|---|---|---|---|
| 1 | **「旧配方逐字节复现」是否继续作为硬承诺** | 保留：阶段 3 只能收敛分支、不能删除，47 处分支长期存在 | 降级为「视觉等价 + fixture 哈希」：可真正删除旧路径 | 决定版本兼容债能否还清，是阶段 3 能否成立的前提 |
| 2 | **`file://` 是否继续作为推荐启动方式** | 保留：需投入分帧生成 + 更明显的降级提示（阶段 4 范围扩大） | 改推本地服务器：`file://` 仅保证「能看」 | 决定阶段 4 是「优化」还是「补课」 |
| 3 | **是否接受「零依赖」被打破** | 引入 `package.json` + `playwright-core`，换来可自动化的渲染回归 | 维持零依赖，渲染继续靠人工基线图 | 决定阶段 0/2 的收益上限 |
| 4 | **发布包是否移出 git** | 移出（推荐）：仓库从 97MB 降到 ~20MB，单一出口 | 保留：不破坏既有下载链接，但双真相持续 | 决定阶段 0 的收益大小 |
| 5 | **大图自动草稿的策略** | 投入压缩/差分重构（阶段 1，工作量最大） | 降级为「大图仅手动保存 + 明确提示」 | 决定阶段 1 的范围与工期 |
| 6 | **五套符号方案是否保留** | 全部保留：`markers.js` 做参数化重构 | 收敛到 1–2 套：直接删 1,500+ 行 | 决定 P1-6 是「重构」还是「删减」 |

**我的建议顺序**：先拍 #4 与 #3（阶段 0 立刻可做、零风险），再拍 #1 与 #5（决定阶段 1、3 的范围），最后 #2 与 #6。

---

## 附录：关键数据与复现命令

```sh
# 1. 克隆与体量
git clone https://github.com/ljing81918/cartographer-workshop.git
cd cartographer-workshop && git log --oneline && git count-objects -vH

# 2. 单元测试
node --test tests/workshop.test.cjs          # 129 pass / 0 fail / 211s

# 3. 发布包一致性
unzip -o -q 制图师工坊_v13_离线验收包.zip -d /tmp/zx_v13
cmp app.js /tmp/zx_v13/app.js; echo $?       # 1（不一致）
unzip -o -q 制图师工坊_v13_A2_离线验收包.zip -d /tmp/zx_a2
cmp app.js /tmp/zx_a2/app.js; echo $?        # 0（一致）

# 4. 版本分支密度
grep -o "version >= [0-9]*" world-model.js | sort | uniq -c | sort -rn   # 合计 47

# 5. 静态风险扫描
grep -c "innerHTML\|eval(\|new Function" app.js *.js   # 0
grep -n "fetch(\|XMLHttpRequest\|WebSocket" *.js       # 无输出
```

**画布与存档对照**

| 画布 | 尺寸 | 网格 | 单次存档地形 base64 | 生成耗时（continents） |
|---|---|---|---|---|
| 小 | 1600×1000 | 480×300 | 3.5 MB | 677 ms |
| 中 | 2400×1500 | 720×450 | 7.8 MB | 1,736 ms |
| 大 | 3200×2000 | 960×600 | 13.9 MB | 2,172 ms |
