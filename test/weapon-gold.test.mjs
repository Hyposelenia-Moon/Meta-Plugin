/**
 * 金数拆分套件（2026-12-05：五星武器精炼反推）
 *
 * 站点 `/api/teams` 只有 `charId` + `constellation`，没有武器字段；但金数口径是
 * 「五星角色 1+命座、四星/旅行者 0、五星武器 = 精炼等级」，所以
 * **整队五星武器精炼合计 = 总金数 − 角色金数**。
 *
 * 本套件钉住三件事：
 *   1. 口径函数本身（角色表精确命中、四星/旅行者 0 金、精炼夹取 1..5）；
 *   2. 拆不准的情形一律 `null`（查不到角色、差值越界）；48 金是上限、仍照常拆；
 *   3. 视图与文本确实带上了拆分（页面第三行 / 文本 `（限…｜角…/武…）`）。
 */
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { createChecks, hasAtlasAlias, libDir, recordSkip } from './_helper.mjs'

const { push, ok, report } = createChecks('金数拆分（武器精炼反推）')

const load = async (rel) => await import(pathToFileURL(path.join(libDir, ...rel.split('/'))).href)
const TV = await load('modules/teamView.js')
const RQ = await load('modules/rankQuery.js')
const FT = await load('modules/formatText.js')

/** `[['胡桃', 4], …]` → `TeamMember[]` */
const members = (list) => list.map(([charId, constellation]) => ({ charId, constellation }))

// ---------- 1. 常量 ----------
push('五星武器精炼合计上限 20', TV.MAX_WEAPON_GOLD, 20)

// ---------- 2. 角色精确命中（正式名 / 别名 / 旅行者变体） ----------
push('正式名：胡桃', TV.exactCharacter('胡桃')?.name, '胡桃')
push('旅行者变体：旅行者·风 → 旅行者', TV.exactCharacter('旅行者·风')?.name, '旅行者')
push('查不到的角色 → null', TV.exactCharacter('这个角色不存在'), null)
push('空名 → null', TV.exactCharacter(''), null)
if (hasAtlasAlias) {
  // 2026-12-20：别名由 Atlas 别名门面裁决（本插件不再维护本地别名表）
  push('别名：火神 → 玛薇卡', TV.exactCharacter('火神')?.name, '玛薇卡')
  push('别名：爷 → 旅行者', TV.exactCharacter('爷')?.name, '旅行者')
} else {
  recordSkip('Atlas 别名门面不在场：跳过角色别名精确命中断言（只认标准名）')
}

// ---------- 3. 角色金：五星 1+命座、四星与旅行者 0 ----------
push('五星 C0 → 1 金', TV.characterGold('胡桃', 0), 1)
push('五星 C4 → 5 金', TV.characterGold('胡桃', 4), 5)
push('四星 C6 → 0 金', TV.characterGold('行秋', 6), 0)
push('旅行者 C6 → 0 金', TV.characterGold('旅行者', 6), 0)
push('未知角色 → null', TV.characterGold('这个角色不存在', 0), null)
push('命座非数字按 0 算', TV.characterGold('胡桃', undefined), 1)

// ---------- 4. 武器金：精炼等级夹取 1..5 ----------
push('精1 → 1 金', TV.weaponGold(1), 1)
push('精3 → 3 金', TV.weaponGold(3), 3)
push('精5 → 5 金', TV.weaponGold(5), 5)
push('精0 夹到 1', TV.weaponGold(0), 1)
push('精6 夹到 5', TV.weaponGold(6), 5)
push('缺参数 → null', TV.weaponGold(undefined), null)

// ---------- 5. 练度页自算金数（角色金 + 武器金，查不到退回 1+命座） ----------
push('胡桃 C0 精1 → 2 金', TV.ownGold('胡桃', 0, 1), 2)
push('胡桃 C4 精5 → 10 金', TV.ownGold('胡桃', 4, 5), 10)
push('四星香菱 C6 精1 → 1 金', TV.ownGold('香菱', 6, 1), 1)
push('未知角色 C2 精3 → 6 金（退回 1+命座）', TV.ownGold('这个角色不存在', 2, 3), 6)

// ---------- 6. 整队拆分 ----------
const team = {
  id: 'weapon-gold',
  damage: 100000,
  cost: 16,
  limitcost: 16,
  normalcost: 0,
  clean: true,
  lvl: false,
  tags: ['推荐'],
  confirm: true,
  video: 'https://www.bilibili.com/video/BV1',
  members: members([['胡桃', 4], ['行秋', 6], ['夜兰', 4], ['钟离', 0]])
}
// 角色金 = 5 + 0 + 5 + 1 = 11
const split = TV.goldSplit(team.members, team.cost)
push('正常拆分：角色金 11 / 武器金 5', [split.charGold, split.weaponGold], [11, 5])
const maxed = members([['胡桃', 6], ['夜兰', 6], ['钟离', 6], ['枫原万叶', 6]])
push('48 金（上限）：4 人满命 + 4 把精 5 → 角28/武20', TV.goldSplit(maxed, 48), { charGold: 28, weaponGold: 20 })
push('48 金但角色金只有 14（新角色未计金等）：差值 34 越界 → 武?', TV.goldSplit(members([['胡桃', 6], ['夜兰', 6]]), 48), { charGold: 14, weaponGold: null })
push('有成员查不到角色：两侧都 null', TV.goldSplit(members([['胡桃', 4], ['这个角色不存在', 0]]), 16), { charGold: null, weaponGold: null })
push('差值为负：武器写 null', TV.goldSplit(team.members, 3), { charGold: 11, weaponGold: null })
push('差值超过 20：武器写 null', TV.goldSplit(members([['胡桃', 0], ['行秋', 6], ['夜兰', 0], ['钟离', 0]]), 40), { charGold: 3, weaponGold: null })

// ---------- 6b. 低金兜底：站点对新角色「先上榜、后计金」 ----------
// 截图第 5 行：刻晴C6 + 菲谢尔C6 + 杜林C6 + 夏沃蕾C6、总金 7。
// 按口径角色金 14 > 7，剔除最新的、站点尚未计金的杜林（10000123）后 → 角7/武0。
push('低金兜底：剔除未计金的新角色', TV.goldSplit(members([['刻晴', 6], ['菲谢尔', 6], ['杜林', 6], ['夏沃蕾', 6]]), 7), { charGold: 7, weaponGold: 0, adjusted: true })
// 同队伍成本 10 时不需要兜底，不能被误调整
push('够算时不触发兜底', TV.goldSplit(members([['刻晴', 6], ['杜林', 2], ['菲谢尔', 6], ['夏沃蕾', 6]]), 10), { charGold: 10, weaponGold: 0 })
// 48 金 + 四星：角色金 21、差值 27 越界，剔除任何人都补不回 20 以内 → 仍写 ?
push('剔除一个也补不回时仍写 null', TV.goldSplit(members([['基尼奇', 6], ['玛薇卡', 6], ['杜林', 6], ['伊安珊', 6]]), 48), { charGold: 21, weaponGold: null })

// ---------- 7. 文本 ----------
push('拆分文本：角11/武5', TV.goldTextOf({ charGold: 11, weaponGold: 5 }), '角11/武5')
push('武器拆不出：角11/武?', TV.goldTextOf({ charGold: 11, weaponGold: null }), '角11/武?')
push('角色也拆不出：角?/武?', TV.goldTextOf({ charGold: null, weaponGold: null }), '角?/武?')

// ---------- 8. 视图与文本接线 ----------
const row = RQ.buildRows([team], 1)[0]
push('buildRows 带 charGold/weaponGold', [row.charGold, row.weaponGold], [11, 5])
push('buildRows 带 goldText', row.goldText, '角11/武5')
push('goldSuffix：有拆分时以｜开头', FT.goldSuffix(row), '｜角11/武5')
push('goldSuffix：无拆分时为空串', FT.goldSuffix({ ...row, goldText: undefined }), '')

const rankText = FT.rankText({ title: '#DPS', subtitle: '', total: 1, page: 1, totalPages: 1, rows: [row], fetchedAt: 0 })
ok('rankText 的金数行带拆分', /16金（限16\/常0｜角11\/武5）/.test(rankText), rankText)

const entryText = FT.entryText({ row, rank: 1, total: 1, fetchedAt: 0 }, 'rank')
ok('entryText 的金数行带拆分', /16金（限16\/常0｜角11\/武5）/.test(entryText), entryText)

const raidRow = { rank: 1, speedText: '6.2', cost: 9, limitcost: 9, normalcost: 0, ver: '7.1', bossName: '首领', chars: row.chars, tags: [] }
const raidText = FT.entryText({ row: raidRow, rank: 1, total: 1, fetchedAt: 0 }, 'raid')
ok('危战文本不带拆分后缀', /9金（限9\/常0）/.test(raidText) && !raidText.includes('｜角'), raidText)

const bad = report()
process.exit(bad ? 1 : 0)