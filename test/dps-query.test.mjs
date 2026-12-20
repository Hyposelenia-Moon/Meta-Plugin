/**
 * 查询层等价套件（阶段 4.4）
 *
 * 断言口径**照抄 Mhydps 自己的四个套件**：`query-args`（两条写法落到同一组参数）、
 * `rank-filter`（角色/别名/主C/金数/标签/绿玩 + 名次编号）、`raid-filter`（版本/首领/金数 +
 * 站点默认排序）、`text-fallback`（出图不可用时文字版必须含的关键信息）。
 * 夹具用它的 `test/fixtures/*.json`（已复制）。
 *
 * 另外钉住本仓库特有的两点：
 *   - 2026-12-20 起榜单数据**实时云端**（无本地缓存）：联网关闭时查询直接失败（不再返回旧数据）；
 *     套件用注入的 fetcher 返回样例夹具来测成功路径；
 *   - 视频查询的报错文案已按 B15 改成 `#视频` / `#危战视频`。
 */
import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { createChecks, ensureTmp, hasAtlasAlias, hasHost, libDir, pluginRoot, recordSkip } from './_helper.mjs'

const { push, ok, report } = createChecks('查询层等价（阶段 4.4）')

// 环境要在 import 之前设：TeamStore 在模块加载时读 META_DATA_DIR
const tmpRoot = ensureTmp('dps-query')
process.env.META_DATA_DIR = path.join(tmpRoot, 'data')
process.env.META_CONFIG_FILE = path.join(tmpRoot, 'config.yaml')
fs.mkdirSync(process.env.META_DATA_DIR, { recursive: true })
fs.writeFileSync(process.env.META_CONFIG_FILE, 'networkEnabled: false\ndpsPageSize: 10\n', 'utf8')

const load = async (rel) => await import(pathToFileURL(path.join(libDir, ...rel.split('/'))).href)
const QA = await load('modules/queryArgs.js')
const TS = await load('model/TeamStore.js')
const CI = await load('model/CharacterIndex.js')
const RQ = await load('modules/rankQuery.js')
const DQ = await load('modules/raidQuery.js')
const FT = await load('modules/formatText.js')

const fixture = (name) => JSON.parse(fs.readFileSync(path.join(pluginRoot, 'test', 'fixtures', name), 'utf8'))
const teams = TS.normalizeTeams(fixture('teams.sample.json'))
const raids = TS.normalizeTeams2(fixture('teams2.sample.json'))

// ---------- 1. 参数解析（照抄 query-args.test.mjs） ----------
{
  let a = QA.parseRankArgs('')
  ok('空参数取默认值', a.char === '' && a.page === 1 && a.costMax === null && !a.cleanOnly && !a.mainOnly)
  ok('单角色', QA.parseRankArgs('胡桃').char === '胡桃')
  ok('“12金” → costMax', QA.parseRankArgs('胡桃 12金').costMax === 12)
  ok('“金12” → costMax', QA.parseRankArgs('胡桃 金12').costMax === 12)
  ok('“金≤12” → costMax', QA.parseRankArgs('胡桃 金≤12').costMax === 12)
  ok('“金≥8” → costMin', QA.parseRankArgs('胡桃 金≥8').costMin === 8)
  a = QA.parseRankArgs('胡桃 8-12金')
  push('“8-12金” → 区间', [a.costMin, a.costMax], [8, 12])
  a = QA.parseRankArgs('胡桃 主C 绿玩 -p2')
  ok('主C / 绿玩 / 翻页 组合', a.char === '胡桃' && a.mainOnly && a.cleanOnly && a.page === 2)
  ok('“第3页” → page', QA.parseRankArgs('胡桃 第3页').page === 3)
  ok('“页:4” → page', QA.parseRankArgs('胡桃 页:4').page === 4)
  a = QA.parseRankArgs('胡桃 总伤杯S3.N')
  ok('多词裸词归并到 tagBare（显式 tag 保持为空）', a.char === '胡桃' && a.tagBare === '总伤杯S3.N' && a.tag === '')
  a = QA.parseRankArgs('角色:胡桃 金:12 标签:宏 页:5 绿玩 主C')
  ok('显式键值全字段', a.char === '胡桃' && a.costMax === 12 && a.tag === '宏' && a.page === 5 && a.cleanOnly && a.mainOnly)
  ok('全角冒号可解析', QA.parseRankArgs('角色：胡桃').char === '胡桃')
  a = QA.parseRankArgs('DPS')
  ok('未知 token 进 unknown', a.char === '' && a.unknown.includes('DPS'))

  let r = QA.parseRaidArgs('7.1')
  ok('版本号识别', r.ver === '7.1' && r.char === '')
  r = QA.parseRaidArgs('矮灵雕刻师')
  ok('首领名识别', r.boss === '矮灵雕刻师' && r.unknown.length === 0)
  r = QA.parseRaidArgs('7.1 矮灵雕刻师 玛薇卡 金≤4 -p2')
  ok('版本+首领+角色+金数+翻页', r.ver === '7.1' && r.boss === '矮灵雕刻师' && r.char === '玛薇卡' && r.costMax === 4 && r.page === 2)
  r = QA.parseRaidArgs('版本:7.0 首领:重拳出击鸭 角色:胡桃')
  ok('危战显式键值', r.ver === '7.0' && r.boss === '重拳出击鸭' && r.char === '胡桃')
  ok('不存在的版本仍被识别为版本', QA.parseRaidArgs('7.2').ver === '7.2')
  r = QA.parseRaidArgs('玛薇卡 版本:7.1')
  ok('键值与位置混用', r.char === '玛薇卡' && r.ver === '7.1')

}

// ---------- 2. DPS筛选与排序（照抄 rank-filter.test.mjs） ----------
{
  ok('样例已归一化', teams.length === 6)
  ok('金数恒等式成立', teams.every(t => t.limitcost + t.normalcost === t.cost))

  let hit = RQ.filterTeams(teams, { character: CI.findCharacter('玛薇卡') })
  // 样例里 t-003 的成员写成「火神」——Atlas 在场时按别名算命中（3 条），否则只认标准名（2 条）
  ok('按角色名筛选', hit.length === (hasAtlasAlias ? 3 : 2))
  hit = RQ.filterTeams(teams, { character: CI.findCharacter('胡桃') })
  ok('按角色名筛选（无别名）', hit.length === 1 && hit[0].id === 't-002')
  if (hasAtlasAlias) {
    // 2026-12-20：别名由 Atlas 别名门面裁决（本地 alias[] 已移除）
    hit = RQ.filterTeams(teams, { character: CI.findCharacter('火神') })
    ok('按别名筛选命中玛薇卡记录', hit.length === 3)
    hit = RQ.filterTeams(teams, { character: CI.findCharacter('旅行者') })
    ok('“爷”所在记录按旅行者也能筛到', hit.length === 1 && hit[0].id === 't-004')
    hit = RQ.filterTeams(teams, { character: CI.findCharacter('玛薇卡'), mainOnly: true })
    ok('主C 限定只匹配第一位（别名同样算命中）', hit.length === 3 && hit.every(t => ['玛薇卡', '火神'].includes(t.members[0].charId)))
  } else {
    recordSkip('Atlas 别名门面不在场：跳过「火神 / 爷」别名筛选取舍（只认标准名）')
  }

  hit = RQ.filterTeams(teams, { costMax: 12 })
  ok('costMax 上限筛选', hit.length === 3 && hit.every(t => t.cost <= 12))
  hit = RQ.filterTeams(teams, { costMin: 12 })
  ok('costMin 下限筛选', hit.length === 4 && hit.every(t => t.cost >= 12))
  hit = RQ.filterTeams(teams, { costMin: 8, costMax: 12 })
  ok('金数区间筛选', hit.length === 2)

  ok('标签筛选', RQ.filterTeams(teams, { tag: '宏' }).length === 2)
  hit = RQ.filterTeams(teams, { tag: '总伤杯' })
  ok('标签子串筛选', hit.length === 1 && hit[0].id === 't-003')

  /*
   * 标签严格语义（2026-10-15 审核意见 2.4）：
   *   ① 显式条件**不得静默放宽** —— 显式写了数据集没有的词，就按原条件给 0 命中并提示；
   *   ② 字典**不可用**（数据集一条标签都没有）与"已确认没这个标签"要分开 ——
   *      不可核实时裸词不参与筛选。
   */
  {
    const ex = RQ.resolveTags(teams, { tag: '总伤杯S3 不存在的标签', tagExplicit: true })
    ok('显式条件原样保留、不放宽', ex.explicit === '总伤杯S3 不存在的标签' && ex.effective === ex.explicit)
    ok('显式里的未知词被单独指出', ex.unknownExplicit.join(',') === '不存在的标签' && /没有标签/.test(ex.notice))
    ok('显式未知词确实参与筛选（0 命中，不是被悄悄缩小）',
      RQ.filterTeams(teams, { tag: '总伤杯S3 不存在的标签', tagExplicit: true }).length === 0)

    const known = RQ.resolveTags(teams, { tagBare: '总伤杯S3.N 垃圾词' })
    ok('裸词只留可核实的、并列出被忽略的',
      known.bare === '总伤杯S3.N' && known.ignoredBare.join(',') === '垃圾词' &&
      known.effective === '总伤杯S3.N' && /已忽略无法核实的词/.test(known.notice))

    const noDict = RQ.resolveTags([{ id: 'x', tags: [] }], { tagBare: '视频1 满级' })
    ok('字典不可用 → 裸词不参与筛选，并提示无法核实',
      noDict.dictionary === false && noDict.effective === '' && /无法核实/.test(noDict.notice))
    const noDictExplicit = RQ.resolveTags([{ id: 'x', tags: [] }], { tag: '宏', tagExplicit: true })
    ok('字典不可用时显式条件仍然生效（不放宽、也不假装核实过）',
      noDictExplicit.effective === '宏' && noDictExplicit.unknownExplicit.length === 0 && /无法核实/.test(noDictExplicit.notice))
  }
  hit = RQ.filterTeams(teams, { cleanOnly: true })
  ok('绿玩筛选', hit.length === 4 && hit.every(t => t.clean))
  hit = RQ.filterTeams(teams, { character: CI.findCharacter('玛薇卡'), cleanOnly: true, costMax: 10 })
  ok('多条件叠加', hit.length === 1 && hit[0].id === 't-006')
  ok('无命中返回空数组', RQ.filterTeams(teams, { character: CI.findCharacter('胡桃'), cleanOnly: true, costMax: 4 }).length === 0)

  let sorted = RQ.sortTeams(teams, 'damage')
  ok('默认按伤害降序', sorted[0].id === 't-001' && sorted[sorted.length - 1].id === 't-004')
  sorted = RQ.sortTeams(teams, 'costAsc')
  ok('按金数升序（同金数比伤害）', sorted[0].cost === 4 && sorted[1].cost === 8)
  ok('按金数降序', RQ.sortTeams(teams, 'costDesc')[0].cost === 48)
  ok('排序不改动原数组', teams[0].id === 't-001')
  ok('未知排序键回落默认', RQ.sortTeams(teams, 'nonsense')[0].id === 't-001')

  const rows = RQ.buildRows(RQ.sortTeams(teams, 'damage').slice(0, 3), 4)
  ok('名次从 startRank 连续编号', rows.map(r => r.rank).join(',') === '4,5,6')
  ok('伤害文本已格式化', rows[0].damageText.includes('万'))
  ok('成员视图含命座文本', rows[0].chars[0].cText === 'C6')
  ok('命座 0 不输出角标', RQ.buildRows([teams.find(t => t.id === 't-002')])[0].chars[0].cText === '')
  ok('成员视图不再带元素（榜单不显示元素标签）', rows[0].chars[0].elementCn === undefined)
  ok('标签视图只含站点标签', RQ.buildRows([teams.find(t => t.id === 't-002')])[0].tags.length === 0)
  ok('未审核记录带标记', RQ.buildRows([teams.find(t => t.id === 't-005')])[0].tags.includes('未审核'))
  ok('站点标签原样保留', RQ.buildRows([teams.find(t => t.id === 't-003')])[0].tags.includes('总伤杯S3.N'))
  {
    const row = RQ.buildRows([teams.find(t => t.id === 't-002')])[0]
    ok('绿玩/满级走独立字段', row.clean === true && row.lvl === true)
  }
  ok('视频链接透传', hasHost(rows[0].video, 'www.bilibili.com'))
}

// ---------- 3. 危战榜筛选与排序（照抄 raid-filter.test.mjs） ----------
{
  ok('危战样例已归一化', raids.length === 4)
  ok('危战金数恒等式成立', raids.every(t => t.limitcost + t.normalcost === t.cost))

  let hit = DQ.filterRaids(raids, { ver: '7.1' })
  ok('按版本筛选', hit.length === 3)
  hit = DQ.filterRaids(raids, { ver: '7.0' })
  ok('另一版本', hit.length === 1 && hit[0].id === 'r-004')
  ok('未知版本无命中', DQ.filterRaids(raids, { ver: '1.0' }).length === 0)

  hit = DQ.filterRaids(raids, { bossRecord: CI.findBoss('矮灵雕刻师') })
  ok('按首领筛选', hit.length === 1 && hit[0].id === 'r-001')
  hit = DQ.filterRaids(raids, { bossRecord: CI.findBoss('重拳出击鸭') })
  ok('按首领名简称筛选', hit.length === 1 && hit[0].id === 'r-004')

  if (hasAtlasAlias) {
    ok('旅行者命中两条（含“爷”写法）', DQ.filterRaids(raids, { character: CI.findCharacter('旅行者') }).length === 2)
  } else {
    recordSkip('Atlas 别名门面不在场：跳过「爷 → 旅行者」危战别名筛选断言')
  }
  hit = DQ.filterRaids(raids, { character: CI.findCharacter('玛薇卡') })
  ok('按角色筛选', hit.length === 1 && hit[0].id === 'r-004')

  hit = DQ.filterRaids(raids, { costMax: 4 })
  ok('金数上限', hit.length === 2 && hit.every(t => t.cost <= 4))
  ok('版本与金数叠加', DQ.filterRaids(raids, { ver: '7.1', costMax: 12 }).length === 3)

  ok('默认排序：金数升序 → 同金比耗时',
    DQ.sortRaids(raids, 'costAsc').map(t => `${t.cost}/${t.speed}`).join(' ') === '0/24 4/99 12/110 48/4')
  {
    const s = DQ.sortRaids(raids, 'speed')
    ok('按耗时升序', s[0].speed === 4 && s[s.length - 1].speed === 110)
  }
  ok('按金数降序', DQ.sortRaids(raids, 'costDesc')[0].cost === 48)
  ok('排序不改动原数组', raids[0].id === 'r-001')

  const rows = DQ.buildRows(DQ.sortRaids(raids, 'costAsc').slice(0, 2), 1)
  ok('名次连续编号', rows.map(r => r.rank).join(',') === '1,2')
  ok('耗时文本带单位', rows[0].speedText === '24s')
  ok('首领名已解析', rows[0].bossName === '矮灵雕刻师')
  ok('版本透传', rows[0].ver === '7.1')
  {
    const twelve = DQ.buildRows(raids, 1).find(r => r.cost === 12)
    ok('限定金与常驻金拆分正确', twelve.limitcost === 10 && twelve.normalcost === 2)
    const unknownBoss = DQ.buildRows([{ ...raids[0], boss: 999999 }], 1)
    ok('未知首领不报错且给出兜底文案', unknownBoss[0].bossName.includes('999999'))
  }
}

// ---------- 4. 文本回退（照抄 text-fallback.test.mjs） ----------
{
  const one = TS.normalizeTeams([{
    id: 'a',
    damage: 3230000,
    cost: 48,
    limitcost: 46,
    normalcost: 2,
    clean: false,
    lvl: true,
    confirm: true,
    tags: ['宏'],
    video_url: 'https://www.bilibili.com/video/BV1',
    members: [{ charId: '玛薇卡', constellation: 6 }, { charId: '尼可', constellation: 0 }]
  }])
  const rankResult = {
    ok: true,
    total: 1,
    page: 2,
    totalPages: 3,
    rows: RQ.buildRows(one, 11),
    subtitle: '玛薇卡 · 按期望DPS降序',
    fetchedAt: Date.now(),
    stale: false
  }
  const rk = FT.rankText(rankResult)
  ok('榜单文本含标题与摘要', rk.includes('#DPS') && rk.includes('玛薇卡 · 按期望DPS降序'))
  ok('榜单文本含分页与总数', rk.includes('共 1 条') && rk.includes('第 2/3 页'))
  ok('榜单文本含名次', rk.includes('#11'))
  ok('榜单文本含伤害与金数', rk.includes('323.0 万') && rk.includes('48金') && rk.includes('限46/常2'))
  ok('榜单文本含成员与命座', rk.includes('玛薇卡(C6)'))
  ok('榜单文本含标签与视频', rk.includes('满级') && rk.includes('宏') && hasHost(rk, 'www.bilibili.com'))
  ok('榜单文本含数据来源', rk.includes('原神DPS数据库'))
  ok('缓存过期会提示', FT.rankText({ ...rankResult, stale: true }).includes('缓存已过期'))
  ok('空结果有兜底文案', FT.rankText({ ...rankResult, rows: [], total: 0 }).includes('没有符合条件的记录'))

  const entry = FT.entryText({ row: rankResult.rows[0], rank: 3, total: 9, fetchedAt: Date.now() }, 'rank')
  ok('单条文本含名次与总数', entry.includes('第 3 名') && entry.includes('共 9 条'))
  ok('单条文本含阵容与视频', entry.includes('阵容：') && hasHost(entry, 'www.bilibili.com'))
  const entryNoVideo = FT.entryText({ row: { ...rankResult.rows[0], video: '' }, rank: 1, total: 1, fetchedAt: Date.now() }, 'raid')
  ok('无视频时给兜底文案', entryNoVideo.includes('没有留下视频链接'))
}


// ---------- 6. 查询入口：实时云端（联网关闭直接失败；注入 fetcher 测成功路径） ----------
{
  const notFound = await RQ.queryRank({ char: '不存在的角色' })
  ok('角色没找到 → ok:false + 候选', notFound.ok === false && Array.isArray(notFound.suggestions))

  // 2026-12-20 起无本地缓存：联网关闭时实时拉取失败，直接报错（不再返回空结果或旧缓存）
  const offline = await RQ.queryRank({ char: '胡桃' }, { downloadAvatars: false })
  ok('联网关闭 → 实时拉取失败，ok:false 且错误可读',
    offline.ok === false && offline.error.includes('实时拉取榜单数据失败') && offline.error.includes('未开启联网查询'),
    JSON.stringify(offline))

  // 注入 fetcher 模拟云端返回样例夹具
  TS.setFetcher(async (urlPath) => (urlPath.endsWith('/teams2') ? fixture('teams2.sample.json') : fixture('teams.sample.json')))

  const live = await RQ.queryRank({ char: '胡桃' }, { downloadAvatars: false })
  ok('注入 fetcher → 实时结果 ok:true 且命中 1 条', live.ok === true && live.total === 1 && live.page === 1)
  ok('副标题写明筛选条件', live.ok === true && live.subtitle.includes('胡桃'))
  ok('实时模式 refreshed 恒 true / stale false', live.ok === true && live.refreshed === true && live.stale === false)

  // ---------- 2026-12-17：多角色同时筛选（全部命中） ----------
  const multi = await RQ.queryRank({ chars: ['胡桃', '行秋'] }, { downloadAvatars: false })
  ok('多角色查询：结构完整、副标题用 + 连接两人',
    multi.ok === true && multi.total === 1 && multi.subtitle.includes('胡桃 + 行秋') && multi.subtitle.includes('首位主C'))

  const multiMissing = await RQ.queryRank({ chars: ['胡桃', '不存在的角色'] }, { downloadAvatars: false })
  ok('多角色里任一解析失败 → ok:false + 仍给候选建议',
    multiMissing.ok === false && Array.isArray(multiMissing.suggestions))

  const multiMainC = await RQ.queryRank({ chars: ['胡桃', '行秋'], mainOnly: true, mainOnlyExplicit: true }, { downloadAvatars: false })
  ok('多角色：副标题固定标出「首位主C」', multiMainC.ok === true && multiMainC.subtitle.includes('（首位主C'))
  ok('多角色 + 显式写主C：副标题说明「无需加「主C」」',
    multiMainC.ok === true && multiMainC.subtitle.includes('无需加「主C」'))

  const multiDefault = await RQ.queryRank({ chars: ['胡桃', '行秋'] }, { downloadAvatars: false })
  ok('多角色不带主C后缀：副标题同样标「首位主C」',
    multiDefault.ok === true && multiDefault.subtitle.includes('（首位主C）') && !multiDefault.subtitle.includes('无需加'))

  // 2026-11-29：`queryRaid`（#危战 旧列表入口）随 P1 删除，对应断言一并移除

  const r1 = await RQ.findRankEntry({}, 0)
  ok('名次非正整数 → 报错文案给后缀式示例', r1.ok === false && r1.error.includes('视频1'))
  const r2 = await DQ.findRaidEntry({}, 0)
  ok('危战名次非正整数 → 文案给后缀式示例', r2.ok === false && r2.error.includes('视频3'))
  const noMatch = await RQ.findRankEntry({ tag: '绝对不存在的标签', tagExplicit: true }, 1, { downloadAvatars: false })
  ok('无命中时按名次查询 → 明确报"没有任何记录"', noMatch.ok === false && noMatch.error.includes('没有任何记录'))
  const outOfRange = await RQ.findRankEntry({}, 99, { downloadAvatars: false })
  ok('名次超出范围 → 明确报错', outOfRange.ok === false && outOfRange.error.includes('名次超出范围'))
  TS.setFetcher(null)
}

{
  // 2026-11-29 P4b：角色解析 / 缓存时间戳 / 补立绘收敛到 modules/queryPipeline
  const PL = await load('modules/queryPipeline.js')
  ok('queryPipeline 导出 resolveChar / cacheStamp / ensureRowAvatars',
    typeof PL.resolveChar === 'function' &&
    typeof PL.cacheStamp === 'function' &&
    typeof PL.ensureRowAvatars === 'function')

  const miss = PL.resolveChar('肯定不存在的角色名')
  ok('未知角色 → 同一份失败文案与建议', miss.ok === false && miss.failure.error.includes('没有找到角色'))
  ok('空名视为不按角色筛选', PL.resolveChar(undefined).ok === true)
  ok('已知角色返回记录', PL.resolveChar('胡桃').ok === true)

  for (const rel of ['modules/rankQuery.js', 'modules/charDpsQuery.js', 'modules/raidTiersQuery.js']) {
    const src = fs.readFileSync(path.join(libDir, ...rel.split('/')), 'utf8')
    ok(`${rel} 走 queryPipeline（不再自己补立绘）`, src.includes('queryPipeline') && !src.includes('ensureAvatars'))
  }
}

const bad = report()
process.exit(bad ? 1 : 0)
