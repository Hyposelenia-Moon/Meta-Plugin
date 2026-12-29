# Meta-Plugin

TRSS-Yunzai v3 插件：**原神角色攻略 · 强度榜单 · 练度查询**。

仓库里维护一份角色攻略 JSON，同时产出 bot 内的攻略页、网页版与文档版；榜单与幽境危战读取 [mhydps.cn](https://www.mhydps.cn/) 的队伍成绩；练度查询复用 [miao-plugin](https://github.com/yoimiya-kokomi/miao-plugin) 的面板数据，按攻略预设的权重评分。

> 本仓库由 `Character-Codex-Data`（数据）与 `Mhydps-Plugin`（榜单 / 危战 / 练度）合并而来，两者均已停止维护。

## 环境要求

| 依赖 | 必需 | 用途 |
|---|---|---|
| [TRSS-Yunzai v3](https://github.com/TimeRainStarSky/Yunzai) | ✅ | 插件运行环境 |
| [miao-plugin](https://github.com/yoimiya-kokomi/miao-plugin) | ✅ | 图鉴版式、字体、图标、面板取数 |
| [Atlas-Plugin](https://github.com/AxiuCN/Atlas-Plugin) | 可选 | 图鉴资源补充 + 别名门面（`modules/aliasApi.js`）；缺失或异常只降级（只认标准名）、不报错 |
| 本地代理 | 可选 | 榜单 / 危战 / 练度联网时需要（国内直连 `www.mhydps.cn` 会在 TLS 握手阶段失败） |

## 安装

在 Yunzai 根目录执行：

```bash
git clone --depth=1 https://github.com/Hyposelenia-Moon/Meta-Plugin.git ./plugins/Meta-Plugin
pnpm install --filter=meta-plugin
```

装好后在 bot 内发 `#更新Meta` 拉取后续更新。若部署目录有本地改动导致普通更新被 git 拒绝，可用 `#强制更新Meta` —— 它会 `git reset --hard`，执行前先备份。

## 使用

帮助入口：`#meta`（总）· `#攻略帮助` · `#DPS帮助`。所有命令都必须以 `#` 开头。

| 命令 | 说明 |
|---|---|
| `#胡桃攻略` / `#芙宁娜攻略 辅助` | 角色攻略页；多预设时先列出可选预设，追加预设名查看 |
| `#攻略列表` / `#攻略状态` | 已收录角色 / 数据版本与数据情况 |
| `#DPS` / `#DPS 12金` / `#DPS 胡桃` | 全库各金档 / 指定金数 / 指定角色的最高伤害队伍；每行金数下另标 `角N/武N`（角色金 / 五星武器精炼合计，反推不出时写 `?`） |
| `#DPS 胡桃 行秋` | 队伍**同时含**这两人的配队（多角色全部命中，可写多个） |
| `#危战 矮灵 n7` | 幽境危战分档成绩：n7 速通（≤70s）、n6 险胜（>70s），档位必填 |
| `#队伍伤害` | 回复队伍伤害计算站链接 `https://cs.gensri.wiki/`（不在群内计算；只认裸命令） |
| `#练度查询 胡桃` | 按攻略预设给当前配装评分。使用已绑定的米游社账号，无需输入 UID。未绑定时先发送 `#扫码登录` |
| `#DPS 刻晴 48金视频1` | 取当前筛选第 N 名的 B 站视频（后缀式） |
| `#meta状态` | 数据、资源、联网与模块状态 |
| `#榜单刷新` | 仅主人：立即**实时拉取** DPS 榜与危战榜并回报耗时（查询本身已实时，此命令用于手动拉取 / 测速 / 排障） |

> 旧写法 `#胡桃dps` / `#胡桃 DPS` 只回复用法与示例。以 `#DPS` 或 `#dps` 开头的查询可以照常使用 `标签:DPS` 等筛选条件。

后缀、金数与筛选口径的完整写法见 [docs/功能与命令.md](./docs/功能与命令.md)。

## 配置

配置在 `config/config.yaml`（首次启动自动从 `.example` 生成，不入库），多数项可在**锅巴面板**修改：

- `modules.*`：9 个功能模块，默认全开；关闭后对应命令不响应。
- `networkEnabled`：默认关闭，只管辖 DPS / 危战 / 练度 / 榜单头像等查询联网；关闭时页面头像自动回落到 miao 立绘脸图 → Atlas 图标 → 文字；**DPS / 危战的实时查询会直接报错**（未开启联网查询）。
- `proxy`：供 `mhydps.cn` 使用。本插件不保存任何凭据（米游社 ck 由 miao 管理）。
- **DPS / 危战榜单数据为实时云端**（2026-12-20 起）：每次查询只拉当前需要的接口（`/api/teams` 或 `/api/teams2`），不读写本地缓存、没有 TTL；拉取失败直接报错；立绘仍缓存在 `out/avatar/`。

全部键位与默认值见 `config/config.yaml.example`。

## 数据

- `data/gi/*.json` 是角色攻略数据；由 `scripts/` 下的流水线构建出 bot 页与 `guide.html` / `guide.md`，目录与脚本分工见 [docs/架构.md](./docs/架构.md)。
- 运行时**只写** `out/` 与 `config/`。

## 开发与贡献

```bash
pnpm build     # src/ → lib/（lib 随源码一同入库）
pnpm test      # 66 套，需安装开发依赖。缺少可选环境时部分检查会跳过
pnpm check     # 仅类型检查
node scripts/measure-dps-latency.mjs                           # 测速（本地 mock；可 --teams/--teams2/--delay）
node scripts/measure-dps-latency.mjs --live --config config/config.yaml   # 测真实云端（需开启联网 + 代理）
```

动手前请先读 [AGENTS.md](./AGENTS.md)（分层、快速参考与硬约束）、[docs/改动传播清单.md](./docs/改动传播清单.md)（改一处要同步哪些消费者）、[docs/测试.md](./docs/测试.md)（测试与 CI）。

- 改 `src/` 必须同批提交 `lib/`；CI 会校验构建产物与源码一致（由 `test/lib-fresh.test.mjs` 按内容比对，不依赖文件时间）。
- 改动用户可见行为、接口或数据结构时，同一轮升 `package.json` 的 `version` 并在 [CHANGELOG.md](./CHANGELOG.md) 顶部加一节；版本号只进不退，平时只动后两位。
- 提交信息与 PR 正文用同一套规则：单行标题 `prefix: 中文描述`，正文逐条列出实际改动。
- 缺陷与建议请开 [Issue](https://github.com/Hyposelenia-Moon/Meta-Plugin/issues)。
- 参与讨论请围绕代码与数据本身，保持友善、就事论事。

## 文档索引

| 想了解 | 文档 |
|---|---|
| 命令与触发词全集、权限、路由优先级 | [docs/功能与命令.md](./docs/功能与命令.md) |
| 目录分层、构建与产物、运行时写入边界 | [docs/架构.md](./docs/架构.md) |
| 改一处内容要同步哪些消费者、固定验收集 | [docs/改动传播清单.md](./docs/改动传播清单.md) |
| 角色 JSON 字段、段落与行内强调 | [docs/数据-角色字段.md](./docs/数据-角色字段.md) |
| 文档词汇 vs 显示词汇（改数据前必看） | [docs/数据-词汇口径.md](./docs/数据-词汇口径.md) |
| 档位词自定义、攻略图呈现约定 | [docs/数据-档位与攻略图.md](./docs/数据-档位与攻略图.md) |
| v2 数据结构、备注行、主词条括注、ref 写法 | [docs/数据-文档结构.md](./docs/数据-文档结构.md) |
| 新增 / 修改角色、每天回写、行文约定 | [docs/数据-写作与回写.md](./docs/数据-写作与回写.md) |
| Word→JSON、图鉴索引脚本 | [docs/脚本-文档与索引.md](./docs/脚本-文档与索引.md) |
| 图形化编辑器、保存即发布 | [docs/脚本-编辑器与发布.md](./docs/脚本-编辑器与发布.md) |
| 解析告警（防呆，不静默） | [docs/脚本-解析告警.md](./docs/脚本-解析告警.md) |
| 测试命令、前置与跳过、CI 与 CodeQL | [docs/测试.md](./docs/测试.md) |
| 待办与规划 | [docs/待办与规划.md](./docs/待办与规划.md) |
| 许可、字体、版权声明、数据来源 | [docs/许可与来源.md](./docs/许可与来源.md) |
| 版本号规则与逐版变更 | [CHANGELOG.md](./CHANGELOG.md) |

`docs/private/` 是本机信息，**不入库**，新克隆上不存在。

## 致谢

- [miao-plugin](https://github.com/yoimiya-kokomi/miao-plugin)（MIT）— 图鉴版式、字体、图标与面板取数
- [Atlas-Plugin](https://github.com/AxiuCN/Atlas-Plugin) — 图鉴资源补充、别名门面（`modules/aliasApi.js`）与 v2 行构造器参考
- [mhydps.cn](https://www.mhydps.cn/) — 榜单与幽境危战数据
- 第三方组件、移植与许可见 [NOTICE.md](./NOTICE.md)

## 许可

| 范围 | 许可 |
|---|---|
| 代码（`src/`、`lib/`、`scripts/`、`resources/`） | [PolyForm Noncommercial 1.0.0](./LICENSE) |
| 数据与文档（`data/`、`templates/`、`guide.html`、`guide.md`） | [CC BY-NC-SA 4.0](./LICENSE-DATA) |

- 字体的商业条款、数据来源与第三方许可：[docs/许可与来源.md](./docs/许可与来源.md) · [NOTICE.md](./NOTICE.md)。
- 本项目为非官方整理，与米哈游 / HoYoverse 无隶属或合作关系；游戏内容版权归米哈游所有。