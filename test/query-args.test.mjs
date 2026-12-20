/**
 * 参数解析：显式键值与位置简写两条路都要落到同一组参数
 *
 * 这两条路是群友实际会打的两种写法（`#DPS 胡桃 12金` 与 `#DPS 角色:胡桃 金:12`），
 * 解析错了会静默变成「没有符合条件的结果」，所以逐种写法钉住。
 */
import { checker, hasAtlasAlias, installFrameworkStubs, mod, recordSkip } from './_helper.mjs'

installFrameworkStubs()

const { parseRankArgs, parseRaidArgs } = await import(mod('modules/queryArgs.js'))

const { check, finish } = checker()

// ---- DPS：位置简写 ----
let a = parseRankArgs('')
check('空参数取默认值', a.char === '' && a.page === 1 && a.costMax === null && !a.cleanOnly && !a.mainOnly)

a = parseRankArgs('胡桃')
check('单角色', a.char === '胡桃')
check('单角色：chars 只有一个（与 char 同值）', a.chars.length === 1 && a.chars[0] === '胡桃')

// ---- 多角色同时筛选（2026-12-17：全部命中；三种写法等价） ----
a = parseRankArgs('胡桃 行秋')
check('多角色：空格分隔 → chars 两项', JSON.stringify(a.chars) === JSON.stringify(['胡桃', '行秋']))
check('多角色：char 仍是第一个（兼容旧调用）', a.char === '胡桃')

a = parseRankArgs('胡桃、行秋')
check('多角色：顿号分隔', JSON.stringify(a.chars) === JSON.stringify(['胡桃', '行秋']))

a = parseRankArgs('角色:胡桃,行秋')
check('多角色：显式 `角色:A,B`', JSON.stringify(a.chars) === JSON.stringify(['胡桃', '行秋']))

a = parseRankArgs('角色:胡桃 角色:行秋')
check('多角色：显式键值写两次会累加', JSON.stringify(a.chars) === JSON.stringify(['胡桃', '行秋']))

a = parseRankArgs('胡桃 行秋')
check('多角色：空格分隔 → chars 两项', JSON.stringify(a.chars) === JSON.stringify(['胡桃', '行秋']))
check('多角色：char 仍是第一个（兼容旧调用）', a.char === '胡桃')

a = parseRankArgs('胡桃、行秋')
check('多角色：顿号分隔', JSON.stringify(a.chars) === JSON.stringify(['胡桃', '行秋']))

a = parseRankArgs('角色:胡桃,行秋')
check('多角色：显式 `角色:A,B`', JSON.stringify(a.chars) === JSON.stringify(['胡桃', '行秋']))

a = parseRankArgs('角色:胡桃 角色:行秋')
check('多角色：显式键值写两次会累加', JSON.stringify(a.chars) === JSON.stringify(['胡桃', '行秋']))

if (hasAtlasAlias) {
  // 2026-12-20：别名来源改为 Atlas 别名门面（Atlas 的别名表含 miao / 预设 / 自定义四层）
  // ⚠ 只用 miao 内置别名（`核桃` 是胡桃的内置别名），不要用本机 `alias_gs.cfg` 里的自定义别名：
  //   CI 从干净环境克隆 miao-plugin，自定义别名不会带过去（本地能过、CI 必红）。
  a = parseRankArgs('胡桃 核桃')
  check('多角色：同一角色的两种写法只留一个（标准名 + Atlas 别名）', JSON.stringify(a.chars) === JSON.stringify(['胡桃']))
} else {
  recordSkip('Atlas 别名门面不在场：跳过「标准名 + Atlas 别名去重」断言')
}

a = parseRankArgs('胡桃 行秋 12金')
check('多角色 + 金数', JSON.stringify([a.chars, a.costMax]) === JSON.stringify([['胡桃', '行秋'], 12]))

a = parseRankArgs('胡桃 行秋 宏')
check('多角色之后的裸词仍是标签', JSON.stringify([a.chars, a.tagBare]) === JSON.stringify([['胡桃', '行秋'], '宏']))

// ---- 别名严格匹配（2026-12-17 用户定：不许猜；2026-12-20 别名由 Atlas 裁决） ----
if (hasAtlasAlias) {
  a = parseRankArgs('火神')
  check('Atlas 别名：火神 → 玛薇卡（chars 保留原写法）', a.chars[0] === '火神')

  a = parseRankArgs('桃')
  check('Atlas 别名：桃 → 胡桃（atlas 的精确别名）', a.chars.length === 1 && a.chars[0] === '桃')

  a = parseRankArgs('神里')
  check('Atlas 别名：神里 → 神里绫华（atlas 的精确别名）', a.chars.length === 1 && a.chars[0] === '神里')

  a = parseRankArgs('核桃')
  check('Atlas 别名：核桃 → 胡桃', a.chars.length === 1 && a.chars[0] === '核桃')
} else {
  recordSkip('Atlas 别名门面不在场：跳过别名解析断言（只认标准名）')
}

a = parseRankArgs('胡')
check('严格：Atlas 也不认的子串不猜成角色（胡 ≠ 胡桃）', a.chars.length === 0 && a.unknown.includes('胡'))

a = parseRankArgs('胡桃 夜')
check('严格：多角色位同样严格（夜 ≠ 夜兰，落进裸词）', a.chars.length === 1 && a.tagBare === '夜')

a = parseRankArgs('胡桃 岩')
check('严格：同一角色的包含式写法不再命中（岩 不进 chars，也不被吞）',
  a.chars.length === 1 && a.tagBare === '岩')

a = parseRankArgs('奇偶')
check('严格：Atlas 不认的词进 unknown、不猜（候选提示由 app 层给）',
  a.chars.length === 0 && a.unknown.includes('奇偶'))

// ---- 主C 后缀（2026-12-17：多角色时第一位默认就是主C，显式写会标记出来用于提示） ----
a = parseRankArgs('胡桃 主C')
check('单角色写主C：mainOnly + mainOnlyExplicit', a.mainOnly === true && a.mainOnlyExplicit === true)

a = parseRankArgs('胡桃 行秋')
check('多角色不写主C：mainOnly 为假（第一位默认按主C处理，见 filterTeams）',
  a.mainOnly === false && !a.mainOnlyExplicit)

a = parseRankArgs('胡桃 行秋 主C')
check('多角色写主C：仍标记 mainOnlyExplicit（供 rank 层提示无需后缀）',
  a.mainOnly === true && a.mainOnlyExplicit === true && a.chars.length === 2)

a = parseRankArgs('胡桃 12金')
check('“12金” → costMax', a.char === '胡桃' && a.costMax === 12)

a = parseRankArgs('胡桃 金12')
check('“金12” → costMax', a.char === '胡桃' && a.costMax === 12)

a = parseRankArgs('胡桃 金≤12')
check('“金≤12” → costMax', a.char === '胡桃' && a.costMax === 12)

a = parseRankArgs('胡桃 金≥8')
check('“金≥8” → costMin', a.char === '胡桃' && a.costMin === 8)

a = parseRankArgs('胡桃 8-12金')
check('“8-12金” → 区间', a.char === '胡桃' && a.costMin === 8 && a.costMax === 12)

// 2026-10-30 现场：`#dps 薇斯纳4金 视频1` 角色与金数贴连，不能退化成无筛选总榜
a = parseRankArgs('薇斯纳4金')
check('角色名+金数贴连（薇斯纳4金）→ 角色与上限', a.char === '薇斯纳' && a.costMax === 4, JSON.stringify(a))
a = parseRankArgs('胡桃8-12金')
check('角色名+金数区间贴连（胡桃8-12金）', a.char === '胡桃' && a.costMin === 8 && a.costMax === 12, JSON.stringify(a))
a = parseRankArgs('胡桃金12')
check('角色名+金前缀贴连（胡桃金12）', a.char === '胡桃' && a.costMax === 12, JSON.stringify(a))

a = parseRankArgs('胡桃 主C 绿玩 -p2')
check('主C / 绿玩 / 翻页 组合', a.char === '胡桃' && a.mainOnly && a.cleanOnly && a.page === 2)

a = parseRankArgs('胡桃 第3页')
check('“第3页” → page', a.page === 3)

a = parseRankArgs('胡桃 页:4')
check('“页:4” → page', a.page === 4)

// ---- 2026-10-27：总榜模式（`总榜` 走平铺榜单，与金数/角色可组合） ----
a = parseRankArgs('总榜')
check('“总榜” → all=true', a.all === true && a.char === '' && a.costMax === null)

a = parseRankArgs('总榜 12金')
check('总榜 + 金数', a.all === true && a.costMax === 12)

a = parseRankArgs('胡桃 12金')
check('角色 + 金数不带 total（按平铺榜单处理）', a.all === false && a.char === '胡桃' && a.costMax === 12)

a = parseRankArgs('胡桃 总伤杯S3.N')
// 2026-10-15 审核意见 2.3：显式条件与裸词**分开存**（可信度不同，解析层不合并）
check('多词裸词归并到 tagBare（不再混进显式 tag）', a.char === '胡桃' && a.tagBare === '总伤杯S3.N' && a.tag === '', `tag=${a.tag} bare=${a.tagBare}`)

// ---- DPS：显式键值 ----
a = parseRankArgs('角色:胡桃 金:12 标签:宏 页:5 绿玩 主C')
check('显式键值全字段', a.char === '胡桃' && a.costMax === 12 && a.tag === '宏' && a.tagExplicit === true && a.page === 5 && a.cleanOnly && a.mainOnly)

a = parseRankArgs('角色：胡桃')
check('全角冒号可解析', a.char === '胡桃')

a = parseRankArgs('DPS')
check('未知 token 进 unknown（由查询层报错）', a.char === '' && a.unknown.includes('DPS'))

// ---- 危战榜：多出版本与首领 ----
let r = parseRaidArgs('7.1')
check('版本号识别', r.ver === '7.1' && r.char === '')

r = parseRaidArgs('矮灵雕刻师')
check('首领名识别', r.boss === '矮灵雕刻师' && r.unknown.length === 0)

r = parseRaidArgs('7.1 矮灵雕刻师 玛薇卡 金≤4 -p2')
check('版本+首领+角色+金数+翻页', r.ver === '7.1' && r.boss === '矮灵雕刻师' && r.char === '玛薇卡' && r.costMax === 4 && r.page === 2)

r = parseRaidArgs('版本:7.0 首领:重拳出击鸭 角色:胡桃')
check('危战显式键值', r.ver === '7.0' && r.boss === '重拳出击鸭' && r.char === '胡桃')

r = parseRaidArgs('7.2')
check('不存在的版本仍被识别为版本（查询层再校验）', r.ver === '7.2')

r = parseRaidArgs('玛薇卡 版本:7.1')
check('键值与位置混用', r.char === '玛薇卡' && r.ver === '7.1')

// ---- 危战档位（2026-10-15：n6 / n7 显式选档） ----
r = parseRaidArgs('矮灵雕刻师 n7')
check('档位 n7 与首领共存', r.boss === '矮灵雕刻师' && r.tier === 'n7' && r.unknown.length === 0)

r = parseRaidArgs('7.1 N6')
check('档位大小写不敏感', r.ver === '7.1' && r.tier === 'n6')

r = parseRaidArgs('胡桃 7档')
check('档位也接受「7档」写法', r.char === '胡桃' && r.tier === 'n7')

r = parseRaidArgs('n6 矮灵 金≤4')
check('档位顺序随意、不影响其它筛选', r.tier === 'n6' && r.boss === '矮灵' && r.costMax === 4)

r = parseRaidArgs('n6 n7')
check('重复档位只取第一个，多余的进 unknown', r.tier === 'n6' && r.unknown.join(',') === 'n7')

r = parseRaidArgs('6')
check('裸数字不当档位（避免与金数/名次混淆）', r.tier === null)

r = parseRaidArgs('')
check('不写档位 = null（交给 app 提示选档）', r.tier === null)

// ---- 引用内容隔离（2026-10-15 审核意见 2.1：只做整段精确剔除，不做词重合推断） ----
{
  const { stripQuotedArgs, quotedText, ownTextOf } = await import(mod('modules/quoteGuard.js'))
  const quotedMsg = {
    message: [
      { type: 'text', text: '标签：满级\n视频：https://www.bilibili.com/video/BV14baT6EE7i\n数据：原神DPS数据库 · 抓取于 2026-10-15 22:26' }
    ]
  }
  check('取引用消息的纯文本（段数组形态）', quotedText(quotedMsg).includes('标签：满级'))
  check('取引用消息的纯文本（raw_message 形态）', quotedText({ raw_message: '原文' }) === '原文')
  check('不是引用回复 → 原样返回', (await stripQuotedArgs({}, '胡桃 12金')) === '胡桃 12金')
  check('取不到引用消息（抛错）→ 原样返回', (await stripQuotedArgs({ reply_id: 'q1', getReply: async () => { throw new Error('no') } }, '胡桃')) === '胡桃')
  check('ownTextOf 只取当前消息自己的文本段',
    ownTextOf({ message: [{ type: 'text', text: '#dps 七七' }] }) === '#dps 七七' && ownTextOf({}) === '')

  // 引用原文**整段**出现才切（这是唯一被允许的剔除依据）
  const hitQuote = { reply_id: 'q2', getReply: async () => quotedMsg }
  check('引用原文整段出现 → 切掉该段，只留用户自己写的部分',
    (await stripQuotedArgs(hitQuote, '七七 标签：满级 视频：https://www.bilibili.com/video/BV14baT6EE7i 数据：原神DPS数据库 · 抓取于 2026-10-15 22:26')) === '七七')
  check('用户正文与引用无关时原样保留（不做任何推测）',
    (await stripQuotedArgs(hitQuote, '胡桃 12金')) === '胡桃 12金')

  /*
   * 审核意见 2.1 的两个实测反例：旧实现按"词重合"推断来源，会把**用户自己重打的**内容删掉 ——
   * 引用里出现过同样的角色名/金数/独立数字，不能证明新正文里的这些词来自引用。
   */
  const e2 = { reply_id: 'q3', getReply: async () => ({ message: [{ type: 'text', text: '刻晴(C6) 48金 队伍：兹白 C2 …' }] }) }
  check('审核反例①：用户重打 `刻晴 48金` 不再被删空（旧实现 → 空串）',
    (await stripQuotedArgs(e2, '刻晴 48金')) === '刻晴 48金')
  const e3 = { reply_id: 'q4', getReply: async () => ({ message: [{ type: 'text', text: '第 1 名（当前条件下共 7 条）' }] }) }
  check('审核反例②：`七七 视频1` 里的 `1` 不再被当成引用内容（旧实现 → `七七`）',
    (await stripQuotedArgs(e3, '七七 视频1')) === '七七 视频1')

  // ---- 复审 #2 / #3：参数优先取「用户自己打的文本」（2026-10-17） ----
  const { resolveCommandArgs } = await import(mod('modules/quoteGuard.js'))
  const { RULES } = await import(mod('components/constants.js'))
  const rankRule = RULES.rank
  const raidRule = RULES.raidTiers

  const ownOnly = { message: [{ type: 'text', text: '#DPS 胡桃 12金' }], msg: '#DPS 胡桃 12金' }
  check('没有引用时：own 文本直接给出参数', (await resolveCommandArgs(ownOnly, rankRule)).text === '胡桃 12金')

  // #2：引用原文与新命令完全相同 → 参数必须保留（旧实现会被 stripQuotedArgs 剔空 → 掉成总榜）
  const sameQuote = {
    reply_id: 'q9',
    message: [{ type: 'text', text: '#DPS 胡桃 12金' }],
    msg: '#DPS 胡桃 12金\n#DPS 胡桃 12金',
    getReply: async () => ({ message: [{ type: 'text', text: '#DPS 胡桃 12金' }] })
  }
  check('复审 #2：引用了同样的命令再重打 → 参数仍在（不被整段剔掉）',
    (await resolveCommandArgs(sameQuote, rankRule)).text === '胡桃 12金')

  // #3：引用里含我们的输出指纹（回灌），但用户自己打了新命令 → 不能判成回灌
  const quoteEcho = {
    reply_id: 'q10',
    message: [{ type: 'text', text: '#DPS 胡桃' }],
    msg: '#胡桃 · 每 4 金一档的最高伤害队伍\n数据来自 mhydps.cn\n#DPS 胡桃',
    getReply: async () => ({ message: [{ type: 'text', text: '#胡桃 · 每 4 金一档的最高伤害队伍\n数据来自 mhydps.cn' }] })
  }
  const r3 = await resolveCommandArgs(quoteEcho, rankRule)
  check('复审 #3：引用里带输出指纹、但 own 是新命令 → 不判回灌且参数正确', r3.echo === false && r3.text === '胡桃')

  // 自环：own 自己就是我们的输出 → 仍要判成回灌（静默忽略）
  const pureEcho = { message: [{ type: 'text', text: '数据来自 mhydps.cn' }], msg: '数据来自 mhydps.cn' }
  check('自环：own 自身就是我们的输出 → echo=true', (await resolveCommandArgs(pureEcho, rankRule)).echo === true)

  // 2026-10-18 核对：#2 兜底（无 own 文本段）+ #3 全角指纹
  {
    // #2：引用原文 = 用户重打的全部参数 → 剔完为空时必须保留
    const sameNoSeg = {
      reply_id: 'q11',
      msg: '#DPS 胡桃 12金\n#DPS 胡桃 12金',
      getReply: async () => ({ message: [{ type: 'text', text: '#DPS 胡桃 12金' }] })
    }
    check('#2 兜底：无 message 段且引用与参数相同 → 不剔空',
      (await stripQuotedArgs(sameNoSeg, '胡桃 12金')) === '胡桃 12金')

    // #3：无 own 段时，引用里的输出指纹不能把新命令判成回灌
    const { looksLikeOurEcho } = await import(mod('modules/quoteGuard.js'))
    check('#3 全角「数据：」也命中断言指纹', looksLikeOurEcho('数据：原神DPS数据库 · 抓取于 2026-10-18 10:00') === true)
    const echoNoSeg = {
      reply_id: 'q12',
      msg: '#DPS 胡桃\n数据：原神DPS数据库',
      getReply: async () => ({ message: [{ type: 'text', text: '数据：原神DPS数据库' }] })
    }
    const r4 = await resolveCommandArgs(echoNoSeg, rankRule)
    check('#3 兜底：剔掉引用里的指纹后仍能正常解析', r4.echo === false && r4.text === '胡桃', JSON.stringify(r4))
  }

  // 2026-10-18 复审 R3：短引用（参数级文本）不得被整段剔掉，追加筛选词必须保留
  {
    const shortQuote = {
      reply_id: "q13",
      msg: "#DPS 胡桃 12金\n#DPS 胡桃 12金 绿玩",
      getReply: async () => ({ message: [{ type: "text", text: "#DPS 胡桃 12金" }] })
    }
    const r5 = await resolveCommandArgs(shortQuote, rankRule)
    check("R3 兜底：短引用不整段剔除，角色与金数保留", r5.echo === false && r5.text === "胡桃 12金 绿玩", JSON.stringify(r5))

    const kept = await stripQuotedArgs(shortQuote, "胡桃 12金 绿玩")
    check("R3：stripQuotedArgs 对短参数引用原样返回", kept === "胡桃 12金 绿玩", kept)
  }

  // 危战：own 文本按 raidTiers 规则取参数
  const raidOwn = { message: [{ type: 'text', text: '#危战 矮灵 n7' }], msg: '#危战 矮灵 n7' }
  check('危战 own 文本取参数', (await resolveCommandArgs(raidOwn, raidRule)).text === '矮灵')
}

// ---- 2026-10-27 复审：页N 语法 / R3 普通引用不删参 / R4 隔离后取档位 ----
{
  let p = parseRankArgs('胡桃 页2')
  check('“页2” → page（命令文案与帮助里的写法，2026-10-27 补齐）', p.char === '胡桃' && p.page === 2)
  p = parseRankArgs('页3')
  check('“页3” → page', p.page === 3)
  p = parseRankArgs('胡桃 第2页')
  check('“第2页” 仍可用', p.page === 2)

  const { stripQuotedArgs, isolatedText } = await import(mod('modules/quoteGuard.js'))
  const { RULES } = await import(mod('components/constants.js'))

  // R3（2026-10-27 复审）：普通文本引用没有来源边界 → 不按包含关系删除用户参数
  const plainQuote = { reply_id: 'q5', getReply: async () => ({ message: [{ type: 'text', text: '胡桃 12金 主C 绿玩' }] }) }
  check('R3：普通引用（无 # / 无输出指纹）不剔除用户重打的参数',
    (await stripQuotedArgs(plainQuote, '胡桃 12金 主C 绿玩 页1')) === '胡桃 12金 主C 绿玩 页1')
  // e.msg 的真实形态 = 自身文本 + 换行 + 引用块：只去掉末尾引用块（2026-10-28 契约：必须有换行边界）
  check('R3：换行分隔的引用块被剥掉，参数原样保留',
    (await stripQuotedArgs(plainQuote, '胡桃 12金 主C 绿玩 页1\n胡桃 12金 主C 绿玩')) === '胡桃 12金 主C 绿玩 页1')
  check('R3：无换行边界的重复文本不剥（空格拼接无法证明来源）',
    (await stripQuotedArgs(plainQuote, '胡桃 12金 主C 绿玩 页1 胡桃 12金 主C 绿玩')) === '胡桃 12金 主C 绿玩 页1 胡桃 12金 主C 绿玩')
  check('R3：引用命令回显（args 里不含 #）不会被误删',
    (await stripQuotedArgs({ reply_id: 'q6', getReply: async () => ({ message: [{ type: 'text', text: '#DPS 胡桃 12金' }] }) },
      '胡桃 12金 页2')) === '胡桃 12金 页2')

  // R4（2026-10-28 复审）：无 message 段时只剥"换行分隔的完整引用块"
  const quotedShort = { msg: '#危战 矮灵 n7\n请用 n6', reply_id: 'q7', getReply: async () => ({ message: [{ type: 'text', text: '请用 n6' }] }) }
  const isolatedShort = await isolatedText(quotedShort)
  check('R4：切掉换行引用块后保留自身命令', isolatedShort === '#危战 矮灵 n7', isolatedShort)
  check('R4：隔离后的文本匹配到自身档位 n7', isolatedShort.match(RULES.raidTiers)?.[2] === '7')

  const longQuote = { msg: '#危战 矮灵 n7\n#矮灵 · 每 4 金一档的最高伤害队伍 全榜 #1', reply_id: 'q8', getReply: async () => ({ message: [{ type: 'text', text: '#矮灵 · 每 4 金一档的最高伤害队伍 全榜 #1' }] }) }
  const isolatedLong = await isolatedText(longQuote)
  check('R4：整条榜单引用被切掉后自身命令完整', isolatedLong === '#危战 矮灵 n7', isolatedLong)
  check('R4：隔离后仍能匹配 n7（不再误要求选档）', isolatedLong.match(RULES.raidTiers)?.[2] === '7')

  /*
   * 2026-10-28 复审的两个反例：引用原文由 getReply 提供、e.msg 里并没有引用副本时，
   * 不能按"最后出现"删用户自己的字词/数字。
   */
  const quoteWordOnly = { msg: '#危战 矮灵 n7', reply_id: 'q9', getReply: async () => ({ message: [{ type: 'text', text: '矮灵' }] }) }
  check('R4 反例：引用「矮灵」不删自身命令里的矮灵',
    (await isolatedText(quoteWordOnly)) === '#危战 矮灵 n7')
  const quoteDigitOnly = { msg: '#DPS 22金 页2', reply_id: 'q10', getReply: async () => ({ message: [{ type: 'text', text: '2' }] }) }
  check('R4 反例：引用「2」不改自身 22金/页2',
    (await stripQuotedArgs(quoteDigitOnly, '22金 页2')) === '22金 页2' && parseRankArgs('22金 页2').page === 2)
}

finish()