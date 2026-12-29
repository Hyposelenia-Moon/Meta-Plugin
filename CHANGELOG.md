# Changelog

本项目遵循[语义化版本](https://semver.org/lang/zh-CN/)。版本号**只进不退**：平时只动后两位（`0.2.1` 修 bug、`0.3.0` 加能力），只有大方向的重构才动首位。

当前版本以 `package.json` 的 `version` 为准——状态页的「版本信息」卡片与页脚 `versionText` 都在运行时从这里读，不要在别处手写。

约定：**中等及以上的代码改动**（新增或改变用户可见行为、接口、数据结构、套件数）必须在同一轮升 `package.json` 的 `version`，并在本文件顶部加一节；只改注释、错别字或纯文档时不动版本号。

## 0.6.1

- 修复旧写法提示误拦榜单查询的问题。标签以 DPS 结尾时仍按原条件查询，引用中的 DPS 也不会单独触发用法或关闭提示。
- 更新攻略显示自检与旧版 Atlas 对照，保留面板属性、备注内容和顺序检查。

## 0.6.0

- **旧写法 `#XXdps` / `#XX DPS` 改为回复用法与示例**（2026-12-27 用户定）：
  - 新增 `RULES.rankLegacy`：任意非空 XX、`dps`/`DPS` 大小写均可、中间空格可有可无、支持带参数（如 `#胡桃dps 12金`、`#胡桃 DPS 总榜`）；
  - `MetaRank` 增加 `handleRankUsage`：命中后只回复 `#DPS` 用法与示例，不执行查询；仍受 `rank` 模块开关约束；`#DPS` / `#DPS帮助` / `#DPS 总榜` 等现行命令不受影响；
  - 同步 `COMMANDS` 规则归属与 `dsc`、`matchCommand` 判定顺序、`docs/功能与命令.md`、`AGENTS.md`、`README.md` 与路由/handler 回归测试；
  - `lib/` 产物重建。
- **DPS / 危战拉取失败文案精简**（2026-12-30）：DPS 查询失败只回复 `[Meta] 实时拉取榜单数据失败`，危战查询失败只回复 `[Meta] 实时拉取危战数据失败`（底层原因只写日志）；同步单测、e2e 与文档。

## 0.5.0

- **DPS / 危战榜单数据改为完全实时云端**（2026-12-20 用户定，移除本地缓存）：
  - `TeamStore` 不再读写 `out/teams.json` / `out/teams2.json` / `out/meta.json`，没有 TTL 缓存；每次查询都实时向 mhydps.cn 拉取，
    只拉当前需要的接口（DPS → `/api/teams`，危战 → `/api/teams2`）；同一接口的并发请求共享 inflight（不是缓存，下一次查询仍重新请求）；
  - 拉取失败（含 `networkEnabled` 关闭）直接返回错误：`实时拉取榜单数据失败：…` / `实时拉取危战数据失败：…`，不回退旧数据；
  - `ensureFresh({ need })` 为新查询入口；`dataInfo()` 取代 `cacheInfo()`，结果 `stale` 恒 false、`refreshed` 恒 true；
  - 移除 `dpsCacheTtlMinutes` 配置键（`MetaConfig` / 默认值 / `defSet` / `example` / 锅巴表单 / `getDpsCacheTtlMinutes`）；
  - 移除 `CACHE_FILE` 常量与 `startup` 的榜单磁盘载入（`initStore` 只检查攻略数据，日志提示实时云端模式）；
  - `#榜单刷新` 保留（仅主人）：同时实时拉两份并回报条数与耗时（手动拉取 / 测速 / 排障）；
  - 状态页不再「无本地数据早退」；文案改为数据概览 / 上次拉取 / 数据模式（实时（不缓存））；`QUERY_NETWORK_OFF_HINT` 改为
    `当前未开启联网查询，无法获取最新数据（请联系机器人主人）`。
- 测试：`TeamStore.setFetcher(fn)` 注入夹具模拟云端；`team-store` / `model-parity` / `char-dps` / `raid-tiers` / `mhydps-parity` /
  `dps-query` 改写为实时取数路径；`startup-lifecycle` 改为实时模式断言；`constants-parity` 记录 `CACHE_FILE` 移除；
  `mhydps-parity` 新增偏差 B24（忽略时间/刷新标记）；`dps-query` 改为「联网关闭 → 实时拉取失败，ok:false」；
  `config-limits` / `guoba-config` 去掉 TTL 键；e2e `status` 改为断言状态页（不再早退）、`permission` 清理文案改为「拉取」。
- 新增测速脚本 `scripts/measure-dps-latency.mjs`（mock / `--live` 两种模式，测 handler + 实时查询 + 文本回退，不含出图）：
  - 真实规模 mock（1492 条/584KB + 621 条/236KB）：`#DPS 胡桃 12金` ≈ 3ms、`#DPS 胡桃` ≈ 3.4ms、`#DPS` ≈ 6.9ms、`#危战 7.1 n7` ≈ 3.3ms（纯脚本处理耗时，不含网络与出图）；
  - 模拟 200ms 云端延迟时各命令 ≈ 205–210ms（= 200ms + 脚本处理）；
  - `--live` 真实云端在当前环境不可用（直连 RST、本机代理 127.0.0.1:7890 未监听，返回 `connect ECONNREFUSED 127.0.0.1:7890`）；代理就绪后可复测。
- 文档同步：`README.md`、`AGENTS.md`、`docs/功能与命令.md`（新增「榜单数据：实时云端」）、`docs/架构.md`、`docs/测试.md`、`NOTICE.md`。

## 0.4.0

- **别名实现全面改为接入 Atlas**（2026-12-20 用户定：旧实现已过时，全部移除并按其接入文档接）：
  - 移除本地别名表：`resources/data/characters.json` 的 `alias[]` 字段（349 条）、`CharacterRecord.alias` 类型与 `CharacterIndex` 的别名打分分支；
  - 移除自解析 miao 别名：`MiaoRes.aliases()` / `resolveName()` / `parseAliasModule()`（Atlas 的别名表已合并 miao 的别名）；
  - 移除旧门面封装 `AtlasRes.resolveAlias()`（按 `aliasApi.js` 的 mtime+size 做缓存、拿对侧候选的那套）；
  - 新增 **`src/model/AliasRes.ts`**：动态 import Atlas 的 `modules/aliasApi.js`（模块顶层 await 完成加载，之后同步查询），
    调 `resolveCanonical(name, 'gi', { type })` 拿规范名，结果按 `getAliasVersion()` 缓存并随版本号失效；不挂自己的 watcher；
    **Atlas 不可用 / 抛错时降级为只认标准名**（返回空结构，不抛错、不影响主功能）；
  - `CharacterIndex`（`candidates / findCharacterExact / memberIs`）、`teamView.exactCharacter`、`characterResolver` 全部改走 `AliasRes`；
  - `characterResolver.matchCharacter()` 的注入源简化为 `{ names, canonical }`（原 `atlas` + `miaoAliases` 两条通道去掉）；
  - 删除 `parseRankArgs.ambiguous` 与 `apps/rank.ts` 的「匹配到多个角色」分支（Atlas 的 `resolveCanonical` 只给单一规范名；
    Atlas 不认的词走 `unknown` → 现有「没有找到角色…可能是…」相近候选提示）；`#DPS 桃` / `#DPS 神里` 现在按 Atlas 别名表正常解析。
- 测试：`_helper.mjs` 自动探测 Atlas（`META_ATLAS_DIR` → 同级 `Atlas-Plugin` → 常见 bot 路径，需 `yaml` 可解析）并在 import 前设置环境变量；
  Atlas 不在场时仅别名断言跳过（`⏭`）。`atlas-entity` 1b 段改写为 `AliasRes` 契约测试（`resolveCanonical` 透传、版本号缓存失效、缺失/抛错降级）；
  `character-resolver` / `miao-res` 去掉旧别名断言；`query-args` / `dps-apps` / `mhydps-parity` 按 Atlas 语义更新并修掉 B23；
  其余涉及别名的套件加 `hasAtlasAlias` 守卫；`weapon-gold` / `grade-entry` 补显式 `process.exit`（Atlas 热更新 watcher 会保持事件循环）。
- 文档同步：`AGENTS.md`、`README.md`、`NOTICE.md`、`docs/功能与命令.md`、`docs/架构.md`、`docs/测试.md`、
  `docs/待办与规划.md`、`docs/数据-角色字段.md`；`resources/data/characters.json` 去掉 `alias[]`。
- ⚠ 行为变化：本地别名表里 Atlas 没有的别名（旧 `characters.json` 的 `ht` / `登` / `班` 等）不再命中；`空` / `荧` 按 Atlas 规范名为独立词。

## 0.3.3

- 多角色筛选时**第一位默认就是主C**（2026-12-17 用户定）：`#DPS 胡桃 行秋` = 胡桃在阵容第一位 且 行秋也在队里，**不需要**写 `主C`。
  - `filterTeams()`：多角色（2 个及以上）时第一位强制按主C判定；单角色仍用 `主C` 后缀表示"必须第一位"。
  - `parseRankArgs()` 新增 `mainOnlyExplicit`：多角色却仍写了 `主C` 时，副标题提示「首位主C，无需加「主C」」（结果不受影响，不多发消息）。
- 帮助页 `#DPS 胡桃 行秋` 的说明补「（首位即主C）」；`COMMANDS.rank.dsc` 同步写出「首位即主C」。
- 测试：`query-args` +3（mainOnlyExplicit）、`rank-filter` +3（多角色默认首位主C / 显式后缀不影响 / 单角色不受影响）、`dps-query` +2（副标题两种形态）；`mhydps-parity` 比对摘掉新增 `mainOnlyExplicit`（偏差 B23）。

## 0.3.2

- `#DPS` 角色名改为**严格匹配**（2026-12-17 用户定，对齐角色攻略 `matchCharacter()` 的口径）：只认**标准名或别名全等**，不再按前缀/子串猜。
  - 修掉三类问题：① `#DPS 神里` 曾静默取绫华（候选其实有绫华/绫人）；② `#DPS 胡桃 夜` 把「夜」当夜兰；③ `#DPS 钟离 岩` 里「岩」既不算角色也不算标签、直接消失。
  - 精确别名照常可用（`胡桃` / `火神` / `爷` / `龟` / `ht` / `链`）；`#DPS 桃`、`#DPS 胡` 这类子串不再命中。
  - 认不出但能给出相近候选时回提示（`没有找到角色「神里」` + `可能是：神里绫华 / 神里绫人`）；跨角色共用别名（`奇偶` / `manekina` → 奇偶男/奇偶女）回「匹配到多个角色」+ 候选，不静默取一个。
  - 新增 `CharacterIndex.findCharacterExact()`（标准名/别名全等 + 歧义候选）；`parseRankArgs` 新增 `ambiguous` 字段，`apps/rank.ts` 在分发前提示。
- 测试：`query-args` 加 6 条严格匹配断言；`dps-apps` 加 3 条提示断言与 3 条解析断言；`mhydps-parity` 排除受严格化影响的用例（偏差 B23）并新增一条钉住新口径。
- 帮助页与文档：`docs/功能与命令.md`、`AGENTS.md` 记录严格匹配口径。

## 0.3.1

- `#DPS` 支持**多角色同时筛选**（2026-12-17 用户定：**全部命中**）：`#DPS 胡桃 行秋` = 队伍里同时含这两人。
  - 三种写法等价：空格分隔（`胡桃 行秋`）、顿号/逗号（`胡桃、行秋`）、显式键值（`角色:胡桃,行秋` 或 `角色:胡桃 角色:行秋`）；同一角色的不同写法（胡桃 / ht）只算一个。
  - 多角色时**强制走平铺榜单**（角色各金档视图只对单角色有意义），可继续叠加金数 / 标签 / 绿玩 / 页码。
  - `主C` 只约束**第一个**角色：`#DPS 胡桃 行秋 主C` = 胡桃当主C 且行秋在队里。
  - `queryArgs.parseRankArgs()` 新增 `chars`（全部角色，保序去重），`char` 仍为第一个（兼容旧调用）；`rankQuery.filterTeams()` 新增 `characters`（AND 筛选）。
- 测试：`query-args` 加 9 条解析断言、`rank-filter` 加 8 条筛选断言（含 AND / 主C 只约束首位 / 与金数叠加）、`dps-query` 加 3 条查询层断言、`dps-apps` 加 3 条分发断言；`mhydps-parity` 的比对摘掉新增 `chars` 字段（偏差 B23）。
- 帮助页 `#DPS帮助` 的「配队排行」加 `#DPS 胡桃 行秋` 一条。

## 0.3.0

- 新增 `#队伍伤害` 命令：**只回队伍伤害计算站链接** `https://cs.gensri.wiki/`，不在群内计算。`2026-11-29` 移除了旧整队伤害模拟（`#队伍伤害<N> 胡桃 行秋 夜兰 钟离 [暴击+20 …]`），这次以**跳板**形式回归。
- **只认裸命令**（`RULES.teamDamage = /^#队伍伤害$/`）：带参数的旧写法（`#队伍伤害2 胡桃 …`）仍不认领，避免让人以为"算了其实没算"。
- 新增模块开关 `modules.teamDamage`（「队伍伤害」，默认开启，锅巴面板可单独关；关闭时回「暂未开启」）；`MODULE_KEYS` 由 8 个恢复为 9 个。
- 帮助页：`#meta` 的「伤害与排行」组与 `#DPS帮助` 新增「队伍伤害」分组，只写裸命令写法。
- 测试同步：「已移除」类断言改为「只认裸命令」口径（`command-routing` / `constants-parity` / `modules-switch` / `dps-apps` / `dps-help-config` / `config` / `guoba-config`），`dps-apps` 新增 5 条 `teamDamage` 行为断言（回链接常量、直接 `e.reply`、接闸门、不引计算内核、只认裸命令）。

## 0.2.11

- 修复 CI 红：`test/guide-presets.test.mjs` 的全库审计报「叶洛亚/默认/weapons: 辅助」。`dd54b21` 把该角色预设的 `role` 从 `dps` 改成 `support` 之后，武器行残留的 `label: "辅助"` 就成了与 `role` 同义的方向标签（违反 `docs/数据-文档结构.md` 的「独立预设不重复方向标签」）。改为 `label: null`，与安娜丝塔夏/瓦列里等 support 预设的裸武器行同一种写法。
- 该行显示由「辅助：匣里灭辰」变为裸行「匣里灭辰」；武器目标归属不变（仍进推荐桶）。

## 0.2.10

- 编辑器「毕业面板参考」与「天赋加点」的段末备注行新增「删除备注」按钮：点击后原位放 `{__deleted:true}` 墓碑（与「删除行」同一套协议），保存时服务端丢弃；删除后「＋ 备注（注：）」按钮重新出现。清空文本删不掉残留的旧空备注行，现在有入口能删了。
- `resources/editor/style.css` 增加 `.field.note-row` 样式：备注输入框与「删除备注」按钮同一行（`.field` 默认纵向堆叠会把按钮挤到下一行）。
- `scripts/editor-selftest.mjs` 增加 6 条断言（按钮存在、删除后原位墓碑、输入框消失、＋备注回来、落盘提交墓碑、天赋段同样有按钮），已用反例确认去掉按钮或去掉动作都会红。

## 0.2.9

- 修复编辑器「毕业面板参考」模块：点「＋ 备注（注：）」后，备注行会被当成普通面板行再渲染一次，多出一行填不进东西的空白面板行（属性下拉 + 数值框）。`renderPanels` 的 `rowList` 回调现在跳过 `kind: 'note'` 行——备注本来就由 `pNoteHtml` 单独渲染。
- 修复面板段备注行排序：段末备注行（`kind: 'note'`）现在固定排在段末、单独成行，不再按数据顺序插进面板格中间，也不再被 `splitStatCell` 拆成「注 ｜ 正文」两格。`v2-sections.mjs` 的 `v2PanelRows`、`build-html.mjs` 的面板行构建与 `guide-display.mjs` 的 `normalizePanelRows` 统一处理；攻略页 `codex.html` 增加备注行分支与 `.codex-stat-note` 样式。
- `scripts/display-selftest.mjs` 增加 3 条面板备注断言（排到最后、带 `kind: note`、只写备注也能渲染）。
- `scripts/editor-selftest.mjs` 增加 6 条面板备注断言（不重复画面板行、不影响属性下拉与备注输入框数量、行标题不错位），已用反例确认去掉修复会红。

## 0.2.8

- 补齐专武数据：`data/gi/_signature.json` 增加 `安娜丝塔夏 → 银昼`、`达妮卡 → 春潮`，攻略页武器段会把这两把标红。
- 修正米提亚的专武名：`_signature.json` 里写的是 `秘典星谕`，而攻略数据与索引里都是 `秘星典谕`，名称不一致导致该武器从未标红；已统一为 `秘星典谕`。
- 多预设且未指定预设时，提示改为只列可直接发送的命令（角色名 + `#<角色>攻略 <预设名>`），去掉内部预设 id 与 `<预设>` 占位符。
- `test/character-resolver.test.mjs` 的断言同步为完整文案判等，并确认不含 `dps` / `support` / `preset-` / `<预设>` 等内部信息。

## 0.2.7

- 修复 CI 仍失败的两处（`0.2.6` 未解决）：
  - `guide-date.test.mjs` 的探测判据错了：用 `git rev-parse --is-inside-work-tree` 只能证明「在某个 git 仓库里」，而 CI 中插件被复制进 TRSS 框架目录，会**向上命中框架的 `.git`** 返回 true，但框架历史里没有本插件的数据文件。改为直接判 `git log -1 -- data/gi/胡桃.json` 是否有输出。
  - `e2e` 场景的 `expectGroupReply` 未给 `match` 时会领走队列里的旧消息；`match` 用 `/\[Meta\]/` 又会被 `#榜单刷新` 的提示命中。改为按精确文案匹配，并让 `#榜单刷新` 场景把自己引发的「更新失败」消息一并消费掉。
- `#meta状态` 场景改为断言 CI 里的**实际路径**：无榜单缓存时 `handleStatus` 早退，回 `[Meta] 暂时没有榜单数据，请稍后再查。`，不会渲染状态页。
- `权限：#榜单刷新` 场景改为正面等 TRSS 的「暂无权限」提示，不再靠等 5 秒超时判断，避免把主人的回复留在队列里污染后续场景。
- `插件加载` 场景改为解析 `bot.log` 的 `[Meta] 载入: <app>` 行，逐个核对 7 个 app，不再依赖发命令看回复。
- `docs/测试.md` 补充 e2e 断言的三个坑（必须给 `match`、`match` 要精确、场景要自清消息）与 `#meta状态` 早退路径的说明。

## 0.2.6

- 修复 CI 失败：`test/guide-date.test.mjs` 在 Yunzai-Plugin-CI 的安装副本里恒红。harness 的 `copyPlugin` 会排除 `.git`，而该套件断言「已提交的数据文件返回 YYYY.MM.DD」，没有版本历史时必然取不到日期。改为先探测 git 历史：有才验日期，没有则验证「降级为空串、不猜日期」这一实际行为并记为可见跳过。
- 修正 e2e 场景的上下文用法：`identity` 在 `peer` 上而非 `ctx` 上（`ctx` 只暴露 `peer` / `framework` / `redis` / `http` / `fixtures` / `log` / `env` / `cleanup`），三个场景都已按真实结构改正。
- `replyText()` 改为只取文本段：出图成功时回复只有图片段，原先返回 `[image]` 占位会把文案断言误导成失败。
- `#meta状态` 场景的断言改为匹配真实文案（首行是 `#meta状态｜原神DPS数据库`，不含 "Meta" 字样），并同时接受图片与文本两种形态。
- 权限场景的超时判定收紧为 `^等待.*超时（\d+ms）`，避免把「真的收到了不该有的回复」误当成超时放过。

## 0.2.5

- CI 全面改用 `AxiuCN/Yunzai-Plugin-CI` 的 reusable workflow：真实 TRSS 框架、真实 OneBot v11 协议，默认四组合（Ubuntu / Windows × Node 24/26），替代原来的自建「CI v7」三步门禁。
- 新增 `ci/profile.mjs`：miao-plugin 与 Atlas-Plugin 作为 companion 一起安装（Atlas 带 `submodules: true`，因为 Hesperides 是 git 子模块），目录通过 `META_MIAO_DIR` / `META_ATLAS_DIR` 注入。
- 新增 3 个 e2e 场景：插件加载冒烟、`#meta状态`、`#榜单刷新` 的主人与普通群员权限边界。
- 所有跳过行统一加 `⏭` 前缀（`_helper.mjs` 的 `skip()` / `recordSkip()` 及 11 处套件内直写），使跳过在 CI 的 `unit.skipped` 与 Step Summary 中可见可统计。

## 0.2.4

- 练度查询缺少本地面板时，分别提示联网已关闭、面板更新失败或查询后未找到角色。只有刷新服务明确返回查询结果时才建议检查角色展示设置。

## 0.2.3

- 普通用户查询攻略、练度和状态时显示简短的操作提示，维护信息按权限展示。
- 修正 miao 返回数字 UID 时的账号读取。帮助页说明练度查询使用已绑定的米游社账号，无需输入 UID。未绑定时提示发送 `#扫码登录`。
- 修复练度查询刷新成功后仍被标记为「本地数据」的问题。文字回复只保留最终结果，后续刷新成功时会移除之前的失败提示。
- 修复测试失败时退出码仍为成功的问题。旧版攻略对照按角色的每份预设分别核验，并检查构建产物与源码是否一致。

## 0.2.2

- Atlas 运行时资产退役旧后端：`src/model/AtlasRes.ts` 改读 Hesperides 产物（`tool/Hesperides/Hesperides/data` 的 `index.json` 索引、`records/gi/<源>/{character,weapon,artifact}/` 记录、`images/gi/` 图片），不再触碰 `nanoka-atlas-backend` 的 `data/items` 与 `gallery/gi`；图标按主图 → `_Card` → 立绘回退，圣遗物套装按 `set[].name.zh` 建索引。攻略页的图标 / 实体兜底恢复可用。
- `scripts/audit-2pc-table.mjs` 改从 Hesperides 的圣遗物记录读 2 件套描述（`set[].desc.zh`）。
- `test/atlas-entity.test.mjs` 的真实图鉴探测改判 `tool/Hesperides/Hesperides/data/index.json`。
- 与 Atlas 的协作边界按作者建议收敛：`data/index.json`（13 MB）只解析一次、抽成名字表后不常驻；实体详情只在需要星级 / 元素 / 武器类型时读；`icon()` 走索引里的图片路径、不读记录；圣遗物套装索引仍是惰性构建；别名结果改为**按 `aliasApi.js` 版本（mtime+size）缓存**，榜单同屏几十个角色时同名只真正调 Atlas 一次。`icon()` 结果按「kind:名字」缓存，避免重复 `stat`。

## 0.2.1

- 修复「索引重建失败：找不到图鉴后端（缺 data/map.json）」：Atlas 已把采集引擎从 `nanoka-atlas-backend` 换成 Hesperides（旧后端归档后 `data/map.json` 不再存在）。`scripts/build-index.mjs` 现在按两档来源自动探测：
  - Hesperides 产物：`data/index.json` 取武器 / 角色名，`data/records/gi/<源>/artifact/*.json` 取圣遗物套装名；
  - 索引快照：Hesperides 不在时沿用现有 `data/_index.json` 的 `authoritative`，离线也能重建（日志写明「数据来源：snapshot」，并提示去 Atlas 执行「#图鉴初始化」刷新）。
  - 旧后端 `nanoka-atlas-backend`（`data/map.json` + `data/items`）的读取路径已移除，不再兼容。
- 编辑器「从图鉴添加新角色」在没有图鉴数据时改用 `resources/data/characters.json` 兜底，不再整体报错。
- 新增套件 `test/build-index-source.test.mjs`（Hesperides / 旧后端目录被拒 / 快照兜底 / 全缺时报错）；测试 66 套。

## 0.2.0

- DPS 榜单页每行金数下新增一行 `角N/武N`（平铺榜、金档榜、文本回退同源）：五星武器精炼按「总金数 − 角色金数」反推，精 1…精 5 记 1…5 金；拆不准一律写 `?`（有成员查不到角色、差值越界；`48 金` 是上限而非标记，仍照常拆）；低金队伍遇到「站点还没计金的新角色」时按角色 id 从新到旧剔除该成员再算（`角N/武N` 统一用 `/` 分隔）。练度页「参考 DPS」的起点金档改成同一口径（角色 1 金 + 命座数 + 五星武器精炼等级，四星与旅行者 0 金）。
- `resources/data/characters.json` 补 4 个角色：米提亚、瓦列里、达妮卡、安娜丝塔夏（含英文别名）；头像走「站点缓存 → miao face → Atlas → 文字」四级回落。
- 配置读取改为按文件内容哈希缓存（路径 + mtime + 大小会撞 mtime），修掉模块开关偶发读到上一份配置的问题。
- 工程：`parse-docx` 认「无标签」的武器行（`A > B`）与配队行（`A + B + C`），`mark-docx` 同步补 `[[w:]]` / `[[c:]]`；标记名册改从 `presets[].v2` 收集，修复标记版 `w/a/c` 标记恒为 0；文档往返全量深度相等。测试 65 套。

## 0.1.0

- 初始版本（此前历史无逐版记录）。状态页「版本信息」卡片与页脚显示「本插件版本 + 框架版本」。
