/**
 * 常量与命令路由等价套件（阶段 4.1）
 *
 * 比对基准是**冻结快照** `test/fixtures/mhydps-constants.json`（由 `scripts/gen-mhydps-snapshot.mjs`
 * 在合并前从 Mhydps-Plugin 现场生成），所以：
 *   - 断言的是"与合并前逐字一致"，不是"与我手写的期望一致"；
 *   - Mhydps 仓库删除后本套件仍然有效（不依赖它的目录）。
 *
 * 覆盖四层：标量 → 对象 → 纯函数样例 → 命令正则与路由真值表（含捕获参数）。
 */
import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { createChecks, libDir, pluginRoot, stableStringify } from './_helper.mjs'

const { push, ok, report } = createChecks('Mhydps 常量与路由等价（阶段 4.1）')

const C = await import(pathToFileURL(path.join(libDir, 'components', 'constants.js')).href)
const fixture = path.join(pluginRoot, 'test', 'fixtures', 'mhydps-constants.json')
ok('冻结快照存在', fs.existsSync(fixture))
if (!fs.existsSync(fixture)) {
  report()
  process.exit(1)
}
const snap = JSON.parse(fs.readFileSync(fixture, 'utf8'))

// ---------- 1. 标量 ----------
{
  const bad = []
  for (const [key, expected] of Object.entries(snap.scalars)) {
    // 合并前叫 COPYRIGHT，合并后必须让位给攻略页的 COPYRIGHT → 重命名为 DPS_COPYRIGHT
    const actualKey = key === 'COPYRIGHT' ? 'DPS_COPYRIGHT' : key
    const actual = C[actualKey]
    // ⚠ 允许的用户可见差异（逐条登记，其余字符必须逐字一致）：
    //   1. 阶段 6 收尾改名（用户 2026-10-13 定）：自指文案里的 `Mhydps-Plugin` → `Meta-Plugin`。
    //   2. 2026-11-01 用户定：练度查询的面板/立绘取数自 miao-plugin，伤害数据取数自 mhydps.cn，
    //      所以 DPS 页脚的数据来源从 `mhydps.cn` 扩写为 `miao-plugin & mhydps.cn`。
    const normalized = typeof actual === 'string'
      ? actual
        .replace('Data from miao-plugin & mhydps.cn', 'Data from mhydps.cn')
        .replace('Meta-Plugin', 'Mhydps-Plugin')
      : actual
    if (normalized !== expected) bad.push(`${key}: 期望 ${JSON.stringify(expected)}，实际 ${JSON.stringify(actual)}`)
  }
  push('标量常量与合并前逐字一致（仅允许自指插件名改名）', bad, [])
}

// ---------- 2. 对象 / 数组 ----------
{
  const bad = []
  for (const [key, expected] of Object.entries(snap.objects)) {
    // 2026-12-20：榜单数据改为实时云端，CACHE_FILE（teams/teams2/meta 缓存文件名）一并移除
    if (key === 'CACHE_FILE') continue
    const actual = C[key]
    if (stableStringify(actual) !== stableStringify(expected)) {
      bad.push(`${key}: 期望 ${stableStringify(expected)}，实际 ${stableStringify(actual)}`)
    }
  }
  push('对象型常量（映射表 / 顺序表 / 面板属性）与合并前一致（CACHE_FILE 已移除）', bad, [])
  push('CACHE_FILE 随本地缓存移除', C.CACHE_FILE, undefined)
}

// ---------- 3. 纯函数样例 ----------
{
  const bad = []
  for (const [fn, cases] of Object.entries(snap.samples)) {
    if (typeof C[fn] !== 'function') {
      bad.push(`${fn}: 合并后不存在`)
      continue
    }
    for (const [input, expected] of cases) {
      const actual = C[fn](input)
      if (actual !== expected) bad.push(`${fn}(${JSON.stringify(input)}): 期望 ${JSON.stringify(expected)}，实际 ${JSON.stringify(actual)}`)
    }
  }
  push('纯函数（数量级 / 秒数 / 时间 / 头像 URL / 百分比判定）与合并前同输入同输出', bad, [])
}

// ---------- 4. 命令正则（偏差 B17：按用户 2026-10-15 决定重构命令面） ----------
/*
 * 偏差 B17（用户 2026-10-15 定，"指令大乱炖，全部重构"）：
 *   冻结面 `DPS_RULES` 的 8 条旧正则**整体废除**，命令面按功能重新命名 →
 *   `#DPS`(榜字可省) / `#危战 … n6|n7` / `#练度查询` /
 *   `#meta状态` / `#榜单刷新` / `#DPS帮助`。
 *   视频名次没有独立命令：它是 `#DPS … 视频N` / `#危战 … n6|n7 视频N` 的**后缀**
 *   （用户 2026-10-15 定：原 `#视频` / `#危战视频` 前缀式**废除**）。
 *   2026-10-16 追加：`#配装 胡桃 [名次]` 并入 `#练度榜 <角色> [名次]`（用户选"直接删除、不做别名"）。
 *   2026-10-17 追加：**阿卡莎全部功能移除** → `#练度榜` 整条命令删除，本节由 9 条正则减为 8 条。
 *   2026-11-29 追加：**队伍伤害整体移除** → `#队伍伤害<N>` 删除，本节由 8 条正则减为 7 条。
 *   2026-12-15 追加：`#队伍伤害` 以「只回 `https://cs.gensri.wiki/`」的裸命令回归，本节回到 8 条。
 *   2026-12-27 追加：旧写法 `#XXdps` / `#XX DPS` 增加 `rankLegacy` 兜底（只回用法与示例），本节变为 9 条。
 *   因此本节不再对照快照，而是断言**新表的形态**（旧名一条都不许复活；`#XXdps` / `#XX DPS` 仅回用法）。
 */
{
  const bad = []
  const must = {
    rank: /^#(?:dps|DPS)(?!榜|视频|帮助|状态|更新|强制|刷新|练度|危战)\s*([\s\S]*)$/,
    rankLegacy: /^#(?!\s|dps|DPS)([^#\r\n]+?)\s*[dD][pP][sS](?:\s+[\s\S]*)?\s*$/,
    // 2026-10-17 复审修复：档位必须是独立词（`视频6` / `金:16` 的末位不再被当档位）
    raidTiers: /^#危战\s+([\s\S]*?)\s*(?:(?<=\s|^)(?:n|N)?([67])(?:档)?)(?!\d)(?:\s*视频\s*(\d+))?\s*$/,
    raidTiersPrompt: /^#危战\s+([\s\S]+)$/,
    // 2026-12-15：只认裸命令（带参数不接，避免让人以为"算了其实没算"）
    teamDamage: /^#队伍伤害$/,
    grade: /^#练度查询(?:\s+([\s\S]+))?$/,
    status: /^#meta状态$/,
    admin: /^#榜单刷新$/,
    help: /^#(?:dps|DPS)帮助$/
  }
  for (const [key, expected] of Object.entries(must)) {
    const rule = C.RULES?.[key]
    if (!rule) { bad.push(`RULES.${key}: 缺失`); continue }
    if (String(rule) !== String(expected)) bad.push(`RULES.${key}: 期望 ${String(expected)}，实际 ${String(rule)}`)
  }
  push('新命令正则与既定口径逐字一致（9 条）', bad, [])
  push('视频前缀式规则已删除（没有 RULES.video / RULES.raidVideo）',
    ['video', 'raidVideo'].filter(k => C.RULES?.[k] !== undefined), [])
  push('已移除的旧规则不再存在（akashaBuild / build）',
    ['akashaBuild', 'build'].filter(k => C.RULES?.[k] !== undefined), [])

  // 旧名一条都不许复活（用户："旧写法一律废除"；2026-10-27 起 `#DPS榜` 也进废除清单）
  // ⚠ 2026-12-15 起裸 `#队伍伤害` 重新是合法入口；带参数的旧写法（`#队伍伤害2 胡桃 …`）仍须匹配不到
  // ⚠ 2026-12-27 起旧 `#XXdps` / `#XX DPS` 已改为 `rankLegacy` 兜底（只回用法，不执行查询），不再列入 dead
  const dead = ['#DPS练度查询', '#DPS状态', '#DPS视频', '#DPS危战视频', '#DPS更新', '#DPS强制更新', '#DPS刷新', '#DPS危战榜', '#DPS榜', '#DPS榜视频', '#视频 3', '#榜视频 3', '#危战视频 3', '#配装 胡桃 3', '#练度榜 胡桃', '#练度榜 胡桃 3', '#队伍伤害 胡桃 行秋 夜兰 钟离', '#队伍伤害2 胡桃 行秋 夜兰 钟离']
  push('旧命令名一个都匹配不到（已废除）', dead.filter(m => C.matchCommand(m) !== null), [])

  // 2026-10-27 用户定：命令名统一为 `#DPS`，不再接受 `榜` 后缀
  push('`#DPS` 与 `#DPS帮助` 各归各家，`#DPS榜` 已废除',
    [C.matchCommand('#DPS')?.key, C.matchCommand('#DPS帮助')?.key, C.matchCommand('#DPS榜')?.key].join(','),
    'rank,help,')
}

// ---------- 5. 路由真值表（新命令面 + 与 miao 的边界） ----------
{
  const rows = [
    ['#DPS', 'rank', ''],
    ['#DPS 总榜', 'rank', '总榜'],
    ['#DPS 胡桃 12金', 'rank', '胡桃 12金'],
    ['#DPS 刻晴 48金视频1', 'rank', '刻晴 48金视频1'],
    // 2026-12-27：旧写法只回用法（rankLegacy，捕获 XX）
    ['#胡桃dps', 'rankLegacy', '胡桃'],
    ['#胡桃 DPS 12金', 'rankLegacy', '胡桃'],
    ['#危战 矮灵 n7 视频3', 'raidTiers', '矮灵'],
    ['#危战 矮灵 视频3', 'raidTiersPrompt', '矮灵 视频3'],
    ['#危战 矮灵 n7', 'raidTiers', '矮灵'],
    ['#危战 7.1 n6', 'raidTiers', '7.1'],
    ['#危战 n7', 'raidTiers', ''],
    ['#危战 矮灵', 'raidTiersPrompt', '矮灵'],
    // 2026-10-17 复审修复：视频/金数末尾的 6、7 不再被当成档位
    ['#危战 矮灵 视频6', 'raidTiersPrompt', '矮灵 视频6'],
    ['#危战 矮灵 视频16', 'raidTiersPrompt', '矮灵 视频16'],
    ['#危战 胡桃 金:16', 'raidTiersPrompt', '胡桃 金:16'],
    ['#危战 胡桃 金:7', 'raidTiersPrompt', '胡桃 金:7'],
    ['#危战 矮灵 n6 视频6', 'raidTiers', '矮灵'],
    ['#练度查询 胡桃', 'grade', '胡桃'],
    ['#meta状态', 'status', undefined],
    ['#榜单刷新', 'admin', undefined],
    ['#DPS帮助', 'help', undefined]
  ]
  const bad = []
  for (const [msg, key, args] of rows) {
    const hit = C.matchCommand(msg)
    const got = hit ? hit.key : null
    if (got !== key) bad.push(`${JSON.stringify(msg)}: 期望 ${key}，实际 ${got}`)
    else if (args !== undefined) {
      const gotArgs = hit.match[1] ?? null
      if (gotArgs !== args) bad.push(`${JSON.stringify(msg)}: 期望参数 ${JSON.stringify(args)}，实际 ${JSON.stringify(gotArgs)}`)
    }
  }
  push(`新路由真值表（${rows.length} 条）`, bad, [])

  // 与 miao-plugin 的边界：裸 `#危战` 及其"数据/排名/单人"（无空格）形态必须**不**被我们认领
  const miao = ['#危战', '#危战数据', '#危战排名', '#危战单人', '#幽境危战']
  push('miao 的危战形态一条都不认领', miao.filter(m => C.matchCommand(m) !== null), [])
}

// ---------- 6. 与攻略命令互不干扰（合并边界） ----------
{
  const codexish = ['#攻略', '#攻略帮助', '#攻略说明', '#胡桃攻略', '#胡桃攻略2', '#攻略 胡桃 武器', '#攻略列表', '#攻略状态', '#设置默认攻略2']
  push('攻略类命令不会被 #DPS… 路由吞掉', codexish.filter(m => C.matchCommand(m) !== null), [])
  const dpsish = ['#DPS', '#危战 矮灵 n7', '#meta状态', '#DPS帮助', '#练度查询 胡桃', '#榜单刷新']
  push('攻略判定（isCodexCommand/isHelpCommand）不认领 #DPS… 命令',
    dpsish.filter(m => C.isCodexCommand(m) || C.isHelpCommand(m)), [])
}

const bad = report()
process.exit(bad ? 1 : 0)
