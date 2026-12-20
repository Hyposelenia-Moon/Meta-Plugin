# 第三方组件与许可（NOTICE）

本仓库（Meta-Plugin）在实现中复用/移植了以下第三方组件，按各自许可保留声明。
**本文件是人读的说明性文档**；代码里也有对应的文件头注释与出处标注。

---

## 1. miao-plugin —— 图鉴版式、字体与图标资源；面板数据

- **用途**：
  1. `resources/codex/codex.html`（攻略页）**沿用 miao 的角色图鉴页版式与类名**，通过框架注入的
     `{{_miao_path}}` / `{{extend elemLayout}}` 在**运行时**引用 miao 的样式（`common/tpl.css`、
     `character/profile-detail.css`、`wiki/character-wiki.css`）、字体与图标；本仓库**不复制也不再分发**其 CSS 与字体。
  2. 角色立绘 / 命座 / 天赋 / 武器 / 圣遗物图标解析（`src/model/MiaoRes.ts`）。别名不再由本插件解析 `miao-plugin` 的 `alias.js`（2026-12-20 起统一走 Atlas 别名门面，见下）。
  3. 练度查询页复用 miao 的面板模型渲染（`src/model/MiaoPanel.ts`：动态 import 其 `models` 与 `Format`）。
- **许可**：MIT License，Copyright (c) 2023 Yoimiya（上游 [yoimiya-kokomi/miao-plugin](https://github.com/yoimiya-kokomi/miao-plugin)）。
  常见部署为 **AxiuCN 维护的 fork 改版**（其 README 首段声明）。
- **依赖关系**：miao-plugin 是本插件的**必需依赖**。缺失时攻略页失去样式，但插件不会报错（状态页会显示资源来源）。
- **边界**：只**读取** miao 的模型与资源，不修改、不复制其资产；用户的取数凭据（cookie / token）始终留在 miao 自己的配置里。

## 2. Atlas-Plugin —— 别名门面、v2 行构造器（移植）

- **用途**：
  - 别名解析：2026-12-20 起通过其正式公共门面 `modules/aliasApi.js` 接入（`src/model/AliasRes.ts`，调
    `resolveCanonical()` + `getAliasVersion()`；动态 import；Atlas 缺失时降级为只认标准名）。Atlas 的别名表
    合并了 miao / miao 自定义 / Atlas 预设 / 用户自定义四层；本插件不再维护本地别名表。
  - `scripts/lib/v2-sections.mjs` 的 v2 → sections 行构造器
    （`v2WeaponRows` / `v2ArtifactRows` / `v2TalentRows` / `v2PanelRows` / `v2ConstellationRows` / `v2TeamRows`
    及 `gapSeps` / `rankItem` / `inlineLabel` / `splitTop` / `isBlankText` 等辅助）
    **移植自** `Atlas-Plugin` 的 `model/codexIndex/parse.js`。
- **许可与授权**：Atlas-Plugin 作者 AxiuCN；经作者同意复用其插件内部模块（其口径：给出必要理由即可导出/适配）。
- **验证**：`test/codex-parity.test.mjs` 对抽样角色与 Atlas 同名实现逐字段对照（开发机存在 Atlas 时全库 131/131 一致）。

## 3. Mhydps-Plugin —— 榜单/危战/练度侧的整体合并（作者即本仓库维护者）

- **迁入内容**：
  - 代码（TS 端口化）：`src/model/{TeamStore,MhydpsClient,AvatarStore,CharacterIndex,MiaoPanel}`、
    `src/modules/{queryArgs,teamView,rankQuery,raidQuery,formatText,respond}`、
    `src/apps/{rank,raid,status,video,admin}`、`src/components/{config,constants,pluginVersion,render}` 的相关部分
  - 本插件自研：`src/modules/{charDpsQuery,raidTiersQuery}.ts`（金档分组、n6/n7 分档）、
    `src/apps/{charDps,raidTiers,grade}.ts`、`src/modules/grade.ts`（纯函数评分器）、
    `src/model/MiaoProfile.ts`（miao 面板薄桥）、`resources/dps/{char-dps,tiers,grade}.html` 及对应套件
  - 资源：`resources/dps/*.html`（榜单 / 危战 / 状态 / 帮助模板）、`resources/common/bg-*.jpg`（4 张插画底）、
    `resources/common/font/*`、`resources/common/{base,components}.css`、`resources/data/{characters,bosses}.json`
  - 测试：16 个套件迁入本仓库，并冻结了与合并前**逐字等价**的快照
  - 工具：`tool/background/`（`crop-background.ps1` 按出图宽高比裁底图、`fullpage-contrast.ps1` 对真实底图复核对比度）
- **作者与许可**：作者即本仓库维护者（Hyposelenia），随合并一并迁入，非第三方代码。
- **上游**：`Mhydps-Plugin` 仓库在合并完成后废弃。

## 4. https-proxy-agent —— 代理支持

- **用途**：`src/model/MhydpsClient.ts` 访问 mhydps.cn 时按需走本地代理（国内直连会在 TLS 握手阶段失败）。
- **许可**：MIT。

## 5. 字体

- 攻略页与帮助页使用的字体（汉仪文黑等）**不随本仓库分发**：攻略页运行时引用 miao-plugin 的字体资源，
  帮助页在缺少字体时回落系统字体；`.gitignore` 排除 `*.ttf` / `*.otf`。
- **例外**：`resources/common/font/` 下的 `HYWH-65W.woff`、`tttgbnumber.ttf`、`tttgbnumber.woff`
  随 `Mhydps-Plugin` 迁入（榜单 / 危战 / 状态页的 `@font-face` 依赖它们），故对 `*.ttf` 加了
  `!resources/common/font/*.ttf` 例外。若上游对这些字体文件有异议，删除后页面会回落系统字体，功能不受影响。

## 6. 其他第三方

- 本插件不引入其他第三方运行时代码；数值口径以 miao-plugin 的天赋/面板数据为准。