# miao 元数据子集（回归套件专用）

为什么存在：`lib/model/PermanentSource.js` 的「运行时现算永久数据」按 `MIAO_ROOT` 找数据根，
找不到就整批返回 `{ ok: false }`。CI 上没有 miao 插件，2026-11-29 那次 run 直接把 17 个套件跑红。
这里收一份**最小子集**，让套件脱离本机安装独立跑：本地不装 miao 也能绿，CI 也能绿。

- 来源：miao-plugin（MIT，Copyright (c) 2023 Yoimiya）的 `resources/meta-gs`，与仓库基线同版本（meta-gs 7.1）。
- 只覆盖套件用到的条目，不是完整数据；**新增用例若用到别的角色/武器，要同步补这里**，
  否则本地（装了 miao）仍然绿、CI 会红——这正是这套 fixture 要防的坑。

## 覆盖清单

角色（`character/<名>/data.json`）：

| 角色 | charId | 用在哪 |
| --- | --- | --- |
| 香菱 | 10000023 | 大多数 4 件套套件（长柄 + 西风长枪） |
| 钟离 | 10000030 | 条件/生命/护盾类（长柄 + 黑缨枪） |
| 神里绫华 | 10000002 | 治疗/回合类（单手剑 + 西风剑） |
| 可莉 | 10000029 | 后台限定（法器 + 万世流涌大典） |
| 七七 | 10000035 | 队伍存储缺数据分支 |
| 班尼特 | 10000032 | 轴编辑器面板试算 |
| 阿贝多 | 10000038 | 永久数据契约（辰砂之纺锤） |
| 五郎 | 10000055 | 永久数据契约（西风猎弓） |
| 荒泷一斗 | 10000057 | 永久数据契约（赤角石溃杵） |

武器（`weapon/<类型>/<名>/data.json`）：黑缨枪、西风长枪、西风剑、万世流涌大典、
辰砂之纺锤、西风猎弓、赤角石溃杵。

套装表：`artifact/data.json`（整套，48 KB，`artifactSets()` 与 4 件套文本都要用）。

## 怎么用

套件在 `import('model/PermanentSource.js')` **之前**调用一次：

```js
import { useMiaoFixtures } from './_helper.mjs'
useMiaoFixtures()
```

它只在 `MIAO_ROOT` 未设置时指向本目录，所以想用真实 miao 全量跑：

```powershell
$env:MIAO_ROOT = 'D:/Program Files/Yunzai/Yunzai/plugins/miao-plugin/resources/meta-gs'
```

`scripts/rotation-editor.mjs` 也把本目录作为 miao 根的最后一档回落（`MIAO_ROOT` → bot 标准位 → 这里），
武器清单则优先读落库的 `data/team-sim/weapon-params.json`（243 把），不依赖本目录。