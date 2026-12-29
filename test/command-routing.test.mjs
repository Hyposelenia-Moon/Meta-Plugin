/**
 * 命令路由：各入口的正则边界
 *
 * apps/ 里的入口类依赖框架（只能在 bot 的 plugins/ 下导入），所以这里直接读源码里的正则字面量，
 * 钉住最容易出事的一点：**视频名次是 DPS / 危战命令的参数后缀**（`#DPS … 视频N` / `#危战 … n6|n7 视频N`），
 * 不能再有独立入口（2026-10-15 用户定：原 `#视频` / `#危战视频` 前缀式已废除）。
 *
 * 2026-10-27 用户定：命令名统一为 `#DPS`，`#DPS榜` 不再认领；裸词 `dps` 也不再认领。
 */
import { checker, mod } from './_helper.mjs'

const { check, finish } = checker()

/**
 * 取一条 `#DPS…` 命令的正则
 *
 * 合并后正则**只有一处定义**（`components/constants.ts` 的 `RULES`，阶段 4.1 集中），
 * 各 app 通过 `reg: RULES.x` 引用它，所以这里直接取常量表，不再从 app 源码里抠字面量。
 */
const { RULES, isCodexCommand, isHelpCommand, isMetaHelpCommand, matchCommand } = await import(mod('components/constants.js'))

const rankCmd = RULES.rank
const rankLegacyCmd = RULES.rankLegacy
const raidTierCmd = RULES.raidTiers
const raidPromptCmd = RULES.raidTiersPrompt
const adminCmd = RULES.admin
const statusCmd = RULES.status
const helpCmd = RULES.help

// ---- 视频名次：后缀式在 DPS / 危战自己的规则里，独立入口已废除 ----
check('没有 RULES.video / RULES.raidVideo（独立视频入口已废除）', !RULES.video && !RULES.raidVideo)
check('#DPS 刻晴 48金视频1 命中 DPS 入口（后缀式）', rankCmd.test('#DPS 刻晴 48金视频1') && rankCmd.test('#dps 刻晴 48金视频1'))
check('#DPS 胡桃 视频2 也命中 DPS 入口', rankCmd.test('#DPS 胡桃 视频2'))
check('#危战 矮灵 n7 视频3 命中危战入口（后缀式，档位仍在）', raidTierCmd.test('#危战 矮灵 n7 视频3'))
check('后缀式危战：档位与视频名次都进捕获组',
  (() => { const m = raidTierCmd.exec('#危战 矮灵 n7 视频3'); return m?.[1] === '矮灵' && m?.[2] === '7' && m?.[3] === '3' })())
check('视频名次写在档位前面 → 走"请选档"兜底（由 app 再转视频查询）', raidPromptCmd.test('#危战 矮灵 视频3 n7'))
check('原前缀式不再命中任何入口（已废除）',
  ['#视频 3', '#榜视频 3', '#危战视频 3'].every(m => !rankCmd.test(m) && !raidTierCmd.test(m) && !raidPromptCmd.test(m) && !statusCmd.test(m) && !adminCmd.test(m)))
check('#DPS视频 3 等旧名也不命中', ['#DPS视频 3', '#DPS危战视频 3'].every(m => !rankCmd.test(m) && !raidTierCmd.test(m) && !raidPromptCmd.test(m)))

// ---- DPS / 危战 / 练度：简化写法仍然可用 ----
check('#DPS / #dps / #DPS 总榜 都命中 DPS 入口',
  rankCmd.test('#DPS') && rankCmd.test('#dps') && rankCmd.test('#DPS 总榜'))
check('#DPS 胡桃 12金 命中 DPS 入口', rankCmd.test('#DPS 胡桃 12金') && rankCmd.test('#DPS 胡桃 12金'))
// 2026-12-27：旧写法兜底（任意 XX、大小写均可、带参数也认；只回用法不执行查询）
check('旧写法 #XXdps / #XX DPS 全部命中 rankLegacy',
  ['#胡桃dps', '#胡桃 DPS', '#胡桃Dps', '#胡桃dps 12金', '#胡桃 DPS 总榜', '#胡桃 行秋 DPS'].every(m => rankLegacyCmd.test(m)))
check('现行 #DPS / #DPS帮助 等不被 rankLegacy 吞掉',
  ['#DPS', '#dps', '#DPS 总榜', '#DPS 胡桃', '#DPS 12金', '#DPS帮助', '#dps帮助', '#DPS状态', '#DPS视频 3', '#DPS榜'].every(m => !rankLegacyCmd.test(m)))
check('#XXdps / #XX DPS 经 matchCommand 归 rankLegacy',
  [['#胡桃dps', 'rankLegacy'], ['#胡桃 DPS 12金', 'rankLegacy']].every(([m, k]) => matchCommand(m)?.key === k))
check('标签以 DPS 结尾时，现行查询、翻页和视频仍只交给 rank',
  ['#DPS 胡桃 12金 标签:DPS 页2', '#DPS 总榜 标签:mhydps', '#dps 总榜 tag:DpS 视频1']
    .every(m => !rankLegacyCmd.test(m) && matchCommand(m)?.key === 'rank'))
check('已停用的 DPS 前缀不因参数含 DPS 而重新命中',
  ['#DPS榜 胡桃dps', '#dps视频 胡桃 DPS'].every(m => !matchCommand(m)))
check('#DPS榜 不再认领（2026-10-27 统一为 #DPS）',
  ['#DPS榜', '#dps榜', '#DPS榜 胡桃', '#DPS榜 12金'].every(m => !rankCmd.test(m)))
check('#危战 矮灵 n7 / n6 命中危战入口（档位必填）',
  raidTierCmd.test('#危战 矮灵 n7') && raidTierCmd.test('#危战 矮灵 n6') && raidTierCmd.test('#危战 7.1 n7'))
check('裸 #危战 与 #危战数据/#危战排名 都不认领（那是 miao 的命令）',
  ['#危战', '#危战数据', '#危战排名', '#危战单人'].every(m => !raidTierCmd.test(m) && !raidPromptCmd.test(m)))
check('写了筛选但没档位 → 提示选档入口', raidPromptCmd.test('#危战 矮灵') && !raidTierCmd.test('#危战 矮灵'))
// 阿卡莎功能已整体移除：`#练度榜` / `#配装` 都不再命中任何入口
check('`#练度榜` / `#配装` 不再命中任何入口（阿卡莎功能已移除）',
  ['#练度榜 胡桃', '#练度榜 胡桃 3', '#配装', '#配装 胡桃 3'].every(m => !rankCmd.test(m) && !statusCmd.test(m) && !adminCmd.test(m) && !raidTierCmd.test(m) && !raidPromptCmd.test(m)))
check('#榜单刷新 命中管理入口', adminCmd.test('#榜单刷新'))
check('#meta状态 与 #DPS帮助 各归各家', statusCmd.test('#meta状态') && helpCmd.test('#DPS帮助'))

// ---- 宽泛的 #DPS 规则不得吞掉其它命令 ----
check('#DPS帮助 不被 DPS 入口匹配', !rankCmd.test('#DPS帮助'))
check('#meta状态 不被 DPS 入口匹配', !rankCmd.test('#meta状态'))
check('#榜单刷新 不被 DPS 入口匹配', !rankCmd.test('#榜单刷新'))
check('#危战 7.1 n6 不被 DPS 入口匹配', !rankCmd.test('#危战 7.1 n6'))
check('已废除的旧名不再命中任何入口（#XXdps / #XX DPS 仅由 rankLegacy 回用法）',
  ['#DPS练度查询 胡桃', '#DPS状态', '#DPS视频 3', '#DPS危战视频 3', '#DPS更新', '#DPS危战榜 7.1', '#视频 3', '#危战视频 3'].every(m => !rankCmd.test(m) && !statusCmd.test(m) && !adminCmd.test(m) && !raidTierCmd.test(m) && !raidPromptCmd.test(m)))

// ---- 大小写（`#DPS…` 只剩 DPS 与帮助两条，其余命令不再带 DPS 前缀） ----
check('小写 #dps 前缀仍认', rankCmd.test('#dps 3金') && rankCmd.test('#DPS 3金'))
check('帮助的小写前缀也认', helpCmd.test('#dps帮助'))
check('省略 # 的裸 dps 不再认领（2026-10-27 修复误触发）',
  !rankCmd.test('dps') && !rankCmd.test('DPS 3金') && !rankCmd.test('dps是什么'))
check('但 #dps / #DPS 仍认', rankCmd.test('#dps') && rankCmd.test('#DPS') && rankCmd.test('#dps 总榜'))

// ---- 2026-10-27 用户定：全部命令统一强制 #（不再有"可省 #"的入口） ----
check('所有命令的裸词形态都不被认领',
  [
    '攻略', '攻略帮助', '攻略说明', 'meta', 'Meta帮助',
    '胡桃攻略', '胡桃指南', '危战 矮灵 n7', '危战 矮灵',
    '练度查询 胡桃',
    'meta状态', '榜单刷新', 'DPS帮助'
  ].every(m => matchCommand(m) === null && !isCodexCommand(m) && !isHelpCommand(m) && !isMetaHelpCommand(m)))
check('同一批命令带 # 后都能认领',
  matchCommand('#危战 矮灵 n7')?.key === 'raidTiers' &&
  matchCommand('#练度查询 胡桃')?.key === 'grade' &&
  matchCommand('#meta状态')?.key === 'status' &&
  matchCommand('#榜单刷新')?.key === 'admin' &&
  matchCommand('#DPS帮助')?.key === 'help' &&
  isHelpCommand('#攻略') && isMetaHelpCommand('#meta') && isCodexCommand('#胡桃攻略'))
check('`#队伍伤害` 只认裸命令：裸命令归 teamDamage、旧带参数写法仍不认领',
  matchCommand('#队伍伤害')?.key === 'teamDamage' &&
  matchCommand('#队伍伤害 胡桃 行秋 夜兰 钟离') === null &&
  matchCommand('#队伍伤害2 胡桃 行秋 夜兰 钟离') === null)

finish()
