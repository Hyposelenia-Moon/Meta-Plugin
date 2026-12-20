/**
 *
 * 数据口径（来自站点 `/api/teams` 全量记录）：
 *   damage        期望 DPS（站点按此降序收录，前端「DPS数据库」页同口径）
 *   cost          总金数 = limitcost + normalcost（实测 1394/1394 成立）
 *   members       配队四人（含各自命座），第一位是主 C（前端「只搜主C」即按此判定）
 *   clean / lvl   绿玩（无宏/无连点）/ 全员满级
 * 本模块只做筛选、排序、分页与视图组装；取数与缓存新鲜度交给 `TeamStore`。
 */
import { ensureFresh, getSnapshot } from '../model/TeamStore.js'
import type { TeamRecord } from '../model/TeamStore.js'
import { memberIs } from '../model/CharacterIndex.js'
import type { CharacterRecord } from '../model/CharacterIndex.js'
import { getPageSize } from '../components/config.js'
import { MAX_PAGE_SIZE, damageText } from '../components/constants.js'
import { cacheStamp, ensureRowAvatars, resolveChar } from './queryPipeline.js'
import { goldSplit, goldTextOf } from './teamView.js'
import { memberViews, tagViews } from './teamView.js'
import type { ViewRow } from './formatText.js'

/** 排序口径：damage = 期望 DPS 降序（默认），costAsc/costDesc = 按总金数 */
export const RANK_SORTS: Record<string, (a: TeamRecord, b: TeamRecord) => number> = {
  damage: (a, b) => b.damage - a.damage || a.cost - b.cost,
  costAsc: (a, b) => a.cost - b.cost || b.damage - a.damage,
  costDesc: (a, b) => b.cost - a.cost || b.damage - a.damage
}

/** 筛选条件 */
export interface RankFilters {
  /** `CharacterIndex` 角色记录（内部会把成员名比对上别名） */
  character?: CharacterRecord | null
  /**
   * 多角色同时筛选（2026-12-17 用户定：**全部命中**）
   *
   * 每个角色都必须在队伍里；`mainOnly` 只约束**第一个**（`#DPS 胡桃 行秋 主C`
   * = 胡桃当主C，且行秋也在队里）。为空时退回 `character`。
   */
  characters?: CharacterRecord[]
  costMin?: number | null
  costMax?: number | null
  /** 标签包含匹配（不区分大小写），空格分隔的多个标签需全部命中 */
  tag?: string
  /** 标签是不是**显式**写的（`标签:X`）。显式原样筛选、裸词才与数据集核对，见 `resolveTags()` */
  tagExplicit?: boolean
  /** 角色名之后的**裸词**（与显式 `标签:X` 分开存，2026-10-15 审核意见） */
  tagBare?: string
  /** 只看绿玩 */
  cleanOnly?: boolean
  /** 只匹配主 C（阵容第一位）；多角色时只约束第一个 */
  mainOnly?: boolean
}

/** 查询参数（`modules/queryArgs.js` 解析产物 + 排序） */
export interface RankQuery extends RankFilters {
  page?: number
  sort?: string
  char?: string
  /** 多角色名（`queryArgs.parseRankArgs()` 的产物；为空时用 `char`） */
  chars?: string[]
  /** 用户是否显式写了 `主C`（多角色时第一位默认就是主C，显式写会被提示"无需后缀"） */
  mainOnlyExplicit?: boolean
}

/** 查询选项 */
export interface QueryOptions {
  proxy?: string
  timeoutMs?: number
  sort?: string
  pageSize?: number
  /** 传 false 跳过补图（套件与离线环境用） */
  downloadAvatars?: boolean
}

/** 查询失败（角色没找到 / 名次越界） */
export interface QueryFailure {
  ok: false
  error: string
  suggestions?: string[]
}

/** 榜单页查询结果 */
export interface RankResult {
  ok: true
  total: number
  page: number
  totalPages: number
  pageSize: number
  rows: ViewRow[]
  avatarIds: string[]
  subtitle: string
  /** 标签解析结果（显式/裸词/生效条件/诊断）—— 回复里按需附上 `notice` */
  tags: TagResolution
  stale: boolean
  fetchedAt: number
  refreshed: boolean
  refreshError: string
  scope: { teams: number }
}

/** 单条记录查询结果 */
export interface RankEntry {
  ok: true
  row: ViewRow
  total: number
  rank: number
  subtitle: string
  /** 标签解析结果（显式/裸词/生效条件/诊断） */
  tags: TagResolution
  stale: boolean
  fetchedAt: number
  refreshed: boolean
}

/**
 *
 * 一次解析出**显式条件 / 裸词 / 实际生效条件 / 诊断**四份，筛选与回复摘要消费同一份 ——
 * 不允许"过滤时放宽了、摘要还显示原条件"这种不一致。
 */
export interface TagResolution {
  /** 数据集里是否**有**标签字典（没有 ≠ 没有这个标签） */
  dictionary: boolean
  /** 显式 `标签:X` 的原文：**原样保留，绝不静默放宽** */
  explicit: string
  /** 裸词（角色名之后的词）里能核实的部分 */
  bare: string
  /** 显式条件里数据集不认识的词（可核实时才非空） */
  unknownExplicit: string[]
  /** 裸词里不认识、被忽略的词 */
  ignoredBare: string[]
  /** 实际生效的筛选串（= 显式 + 核实过的裸词） */
  effective: string
  /** 给用户看的一行诊断（无需说明时为空串） */
  notice: string
}

/**
 * 解析标签条件（严进口径）
 *
 * 背景（2026-10-15 用户与审核双方面）：引用 / 粘贴机器人上一条回复时，那段文字会跟着进 `e.msg`，
 * 多出来的词被当成标签 → 命中 0、回复看着与命令无关。
 *
 * 口径：
 *  - **显式** `标签:X`：原样使用。**不放宽** —— 显式写了数据集没有的标签，就按原条件给 0 命中，
 *    `总伤杯S3`，错误命中 1 条）；
 *  - **裸词**：字典可用时只留真实存在的词；字典**不可用**时一律不参与筛选（不可核实），
 *    两种情况都在 `notice` 里说明；
 *  - 显式与裸词来自不同字段（`queryArgs` 已把 `tag` / `tagBare` 分开）。
 */
export function resolveTags (
  teams: TeamRecord[] | undefined,
  q: { tag?: string, tagBare?: string, tagExplicit?: boolean } = {}
): TagResolution {
  // 兼容旧调用：没写 `tagExplicit` 时，`tag` 里的词视为裸词（历史语义）
  const explicitRaw = q.tagExplicit === true ? String(q.tag || '').trim() : ''
  const bareRaw = [q.tagExplicit === true ? '' : String(q.tag || ''), String(q.tagBare || '')]
    .filter(Boolean).join(' ').trim()

  const all = (teams || []).flatMap(t => (t.tags || []).map(x => String(x).toLowerCase()))
  const dictionary = all.length > 0
  const isKnown = (t: string) => all.some(o => o.includes(t.toLowerCase()))

  const explicitTokens = explicitRaw.split(/\s+/).filter(Boolean)
  const bareTokens = bareRaw.split(/\s+/).filter(Boolean)
  const knownBare = dictionary ? bareTokens.filter(isKnown) : []
  const unknownExplicit = dictionary ? explicitTokens.filter(t => !isKnown(t)) : []
  const ignoredBare = bareTokens.filter(t => !knownBare.includes(t))

  const effective = [explicitRaw, knownBare.join(' ')].filter(Boolean).join(' ')
  const notes: string[] = []
  if (!dictionary) notes.push('该数据集没有标签信息，标签无法核实')
  if (unknownExplicit.length) notes.push(`数据里没有标签「${unknownExplicit.join('、')}」，已按原条件筛选`)
  if (ignoredBare.length) notes.push(`已忽略无法核实的词：${ignoredBare.join('、')}`)

  return {
    dictionary,
    explicit: explicitRaw,
    bare: knownBare.join(' '),
    unknownExplicit,
    ignoredBare,
    effective,
    notice: notes.join('；')
  }
}

/**
 * 按条件筛选配队
 *
 * 多角色（`characters`）为 **AND**：每个角色都要在队伍里；`mainOnly` 只约束第一个角色
 * （2026-12-17 用户定：`#DPS 胡桃 行秋` = 这两人同在队里）。
 */
export function filterTeams (teams: TeamRecord[] | undefined, q: RankFilters = {}): TeamRecord[] {
  const tags = resolveTags(teams, q).effective.split(/\s+/).filter(Boolean).map(s => s.toLowerCase())
  const wanted = (q.characters ?? []).filter(Boolean) as CharacterRecord[]
  const single = q.character ?? null

  return (teams || []).filter(team => {
    if (wanted.length) {
      const members = team.members || []
      /*
       * 2026-12-17 用户定：**多角色时第一位默认就是主C**（不需要 `主C` 后缀），
       * 单角色时才看 `mainOnly`（`#DPS 胡桃 主C` = 胡桃必须第一位）。
       */
      const firstIsMain = q.mainOnly === true || wanted.length > 1
      for (let i = 0; i < wanted.length; i++) {
        const pool = firstIsMain && i === 0 ? members.slice(0, 1) : members
        if (!pool.some(m => memberIs(m.charId, wanted[i]))) return false
      }
    } else if (single) {
      const members = q.mainOnly ? (team.members || []).slice(0, 1) : (team.members || [])
      if (!members.some(m => memberIs(m.charId, single))) return false
    }
    if (q.cleanOnly && !team.clean) return false
    if (Number.isFinite(q.costMin) && team.cost < (q.costMin as number)) return false
    if (Number.isFinite(q.costMax) && team.cost > (q.costMax as number)) return false
    if (tags.length) {
      const own = (team.tags || []).map(t => t.toLowerCase())
      if (!tags.every(t => own.some(o => o.includes(t)))) return false
    }
    return true
  })
}

/** 排序（不改原数组） */
export function sortTeams (teams: TeamRecord[] | undefined, sort = 'damage'): TeamRecord[] {
  const cmp = RANK_SORTS[sort] || RANK_SORTS.damage
  return [...(teams || [])].sort(cmp)
}

/** 组装单行的视图数据（名次从 `startRank` 连续编号） */
export function buildRows (teams: TeamRecord[] | undefined, startRank = 1): ViewRow[] {
  return (teams || []).map((team, i) => {
    const split = goldSplit(team.members, team.cost)
    return {
      rank: startRank + i,
      damage: team.damage,
      damageText: damageText(team.damage),
      cost: team.cost,
      limitcost: team.limitcost,
      normalcost: team.normalcost,
      charGold: split.charGold,
      weaponGold: split.weaponGold,
      goldText: goldTextOf(split),
      tags: tagViews(team),
      clean: team.clean,
      lvl: team.lvl,
      video: team.video,
      chars: memberViews(team.members)
    }
  })
}

/**
 * 筛选条件摘要（不含角色与排序）
 *
 * 用在「0 命中」的文本提示与角色档位页副标题上：让用户一眼看出是**哪个筛选**把结果筛没了
 * （2026-10-15 用户反馈：`#dps 七七 48金 视频1` 在新写法生效前，`视频1` 被当成"标签"筛选 →
 * 命中 0 → 页面就是一张"没有查询到…"的空图，看不出原因）。
 */
export function filterSummary (q: RankQuery): string {
  const parts: string[] = []
  if (Number.isFinite(q.costMin) && Number.isFinite(q.costMax)) parts.push(`${q.costMin}~${q.costMax}金`)
  else if (Number.isFinite(q.costMax)) parts.push(`≤${q.costMax}金`)
  else if (Number.isFinite(q.costMin)) parts.push(`≥${q.costMin}金`)
  if (q.tag) parts.push(`标签「${q.tag}」`)
  if (q.cleanOnly) parts.push('仅绿玩')
  return parts.join(' · ')
}

/** 查询摘要（页脚与副标题用） */
function describe (q: RankQuery, character: CharacterRecord | null, characters: CharacterRecord[] = []): string {
  const parts: string[] = []
  if (characters.length > 1) {
    /*
     * 2026-12-17 用户定：多角色时**第一位默认就是主C**，`主C` 后缀没有意义。
     * 副标题固定标出「首位主C」；用户仍显式写了后缀时补一句，说明不需要再写。
     */
    const suffix = q.mainOnlyExplicit ? '（首位主C，无需加「主C」）' : '（首位主C）'
    parts.push(`${characters.map(c => c.name).join(' + ')}${suffix}`)
  } else if (character) {
    parts.push(`${character.name}${q.mainOnly ? '（主C）' : ''}`)
  }
  // 逐段顺序与拆分前一致，输出字符串不变（`test/mhydps-parity` 的快照会逐字比对）
  const filters = filterSummary(q)
  if (filters) parts.push(filters)
  if (q.sort === 'costAsc') parts.push('按金数升序')
  else if (q.sort === 'costDesc') parts.push('按金数降序')
  else parts.push('按期望DPS降序')
  return parts.join(' · ')
}

/**
 * 解析多角色（2026-12-17）
 *
 * 每个名字都要解析成功；任一失败就按 `resolveChar` 的原样报错（带候选建议）。
 * 解析结果去重、保序。
 */
function resolveCharacters (names: string[]): { ok: true, characters: CharacterRecord[] } | QueryFailure {
  const characters: CharacterRecord[] = []
  for (const name of names) {
    const hit = resolveChar(name)
    if (!hit.ok) return hit.failure
    const record = hit.character
    if (record && !characters.some(c => c.name === record.name)) characters.push(record)
  }
  return { ok: true, characters }
}

/**
 * 查询 DPS
 *
 * @returns 成功 `{ ok: true, total, page, totalPages, rows, … }`；
 *          角色没找到 `{ ok: false, error, suggestions }`
 */
export async function queryRank (q: RankQuery = {}, opts: QueryOptions = {}): Promise<RankResult | QueryFailure> {
  const charNames = q.chars?.length ? q.chars : (q.char ? [q.char] : [])
  const resolved = resolveCharacters(charNames)
  if (!resolved.ok) return resolved
  const characters = resolved.characters
  const character = characters[0] ?? null

  const fresh = await ensureFresh({ ...opts, need: 'teams' })
  if (!fresh.ok) {
    return { ok: false, error: `实时拉取榜单数据失败：${fresh.error || '未知错误'}` }
  }
  const { teams } = getSnapshot()

  // 标签先解析（显式原样、裸词核实；筛选与摘要都用同一份 effective）
  const tags = resolveTags(teams, q)
  const query = { ...q, tag: tags.effective }
  const filtered = filterTeams(teams, { ...query, character, characters })
  const sorted = sortTeams(filtered, opts.sort || q.sort || 'damage')

  const pageSize = Math.min(MAX_PAGE_SIZE, Math.max(1, Number(opts.pageSize || getPageSize())))
  const total = sorted.length
  const totalPages = Math.max(1, Math.ceil(total / pageSize))
  const page = Math.min(Math.max(1, Number(q.page) || 1), totalPages)
  const start = (page - 1) * pageSize
  const slice = sorted.slice(start, start + pageSize)

  // 先补立绘再组装视图：memberViews 依赖本地是否已有立绘决定 avatar 字段；补图失败不阻断查询
  const avatarIds = await ensureRowAvatars([slice], opts)

  const info = cacheStamp()
  return {
    ok: true,
    total,
    page,
    totalPages,
    pageSize,
    rows: buildRows(slice, start + 1),
    avatarIds,
    subtitle: describe({ ...q, sort: opts.sort || q.sort || 'damage' }, character, characters),
    tags,
    stale: false,
    fetchedAt: info.fetchedAt,
    refreshed: true,
    refreshError: '',
    scope: { teams: teams.length }
  }
}

/**
 * 按名次取单条记录（视频查询用）
 *
 * 名次与榜单图里的编号同口径：在当前筛选与排序下从 1 开始的全局序号（跨页连续）。
 */
export async function findRankEntry (
  q: RankQuery = {},
  rankNo: number | string,
  opts: QueryOptions = {}
): Promise<RankEntry | QueryFailure> {
  const rank = Number(rankNo)
  if (!Number.isFinite(rank) || rank < 1 || !Number.isInteger(rank)) {
    return { ok: false, error: '名次需要是正整数，例如 #DPS 胡桃 48金视频1' }
  }

  const charNames = q.chars?.length ? q.chars : (q.char ? [q.char] : [])
  const resolved = resolveCharacters(charNames)
  if (!resolved.ok) return resolved
  const characters = resolved.characters
  const character = characters[0] ?? null

  const fresh = await ensureFresh({ ...opts, need: 'teams' })
  if (!fresh.ok) {
    return { ok: false, error: `实时拉取榜单数据失败：${fresh.error || '未知错误'}` }
  }
  const { teams } = getSnapshot()
  const tags = resolveTags(teams, q)
  const query = { ...q, tag: tags.effective }
  const sorted = sortTeams(
    filterTeams(teams, { ...query, character, characters }),
    opts.sort || q.sort || 'damage'
  )

  const total = sorted.length
  if (!total) return { ok: false, error: '当前筛选条件下没有任何记录' }
  if (rank > total) return { ok: false, error: `名次超出范围：当前条件下共 ${total} 条` }

  const info = cacheStamp()
  return {
    ok: true,
    row: buildRows([sorted[rank - 1]], rank)[0],
    total,
    rank,
    subtitle: describe({ ...query, sort: opts.sort || q.sort || 'damage' }, character, characters),
    tags,
    stale: false,
    fetchedAt: info.fetchedAt,
    refreshed: true
  }
}
