/**
 * CharacterIndex — 角色表 / 危战首领表索引
 *
 * 两张表随插件分发（`resources/data/`），来源是站点前端 bundle 里内嵌的静态数据：
 *   `characters.json` —— 127 条：`name` / `rarity` / `element` / `character_id`
 *   `bosses.json`     —— 36 条：`id` / `name` / `ver`（危战每期三个首领）
 * 它们决定三件事：角色搜索、头像路径（`character_id`）、危战榜单的版本与首领筛选。
 * 站点若改版，重新抓一次 bundle 覆盖这两个文件即可（见 README「数据表维护」）。
 *
 * 别名（2026-12-20 用户定）：**本插件不再维护本地别名表**，一律走 Atlas 别名门面（`AliasRes`）。
 *   · Atlas 的别名表合并了 miao / miao 自定义 / Atlas 预设 / 用户自定义四层，覆盖比旧副本全；
 *   · Atlas 不可用时只认标准名（`canonical` 解析失败 → 按输入原样匹配），不抛错；
 *   · `characters.json` 里的 `alias[]` 字段已移除（本地角色表只保留 `name` / `rarity` / `element` / `character_id`）。
 *
 * 与合并前 `Mhydps-Plugin/model/CharacterIndex.js` 的差异**只有两处**（行为不变）：
 *   1. 数据目录改由 `dir.ts` 的 `resourcesDir` 派生（`path.join(resourcesDir, 'data')`）——
 *      源码里是 `path.resolve(__dirname, '../resources/data')`，那是按 `model/` 的相对深度自己拼目录；
 *      本工程是真 `resources/` 目录（不是源码相对路径），只有 `dir.ts` 知道插件根的权威位置；
 *   2. 日志前缀 `[Mhydps]` → `[Meta]`（本文件当前没有日志，规则留给后续改动守）。
 */
import fs from 'node:fs'
import path from 'node:path'
import { resourcesDir } from '../dir.js'
import { ELEMENT_CN } from '../components/constants.js'
import { aliasRes } from './AliasRes.js'

/**
 * 数据目录：`<插件根>/resources/data`
 *
 * ⚠ 不要在这里再拼一次目录：`dir.ts` 是全插件**唯一**的路径出处，
 * 相对源文件位置拼路径在 TS 工程里会多算一层（源码 `src/model/` ≠ 运行时刻 `lib/model/`）。
 */
const dataDir = path.join(resourcesDir, 'data')

/** 角色表里的一条记录（`characters.json`） */
export interface CharacterRecord {
  name: string
  rarity?: number
  element?: string
  character_id?: number
}

/** 危战首领表里的一条记录（`bosses.json`） */
export interface BossRecord {
  id: number
  name: string
  ver: string
}

/** 候选（分数越小越贴近；`hit` 记录命中的那一段文本，便于调用方提示） */
interface Candidate {
  record: CharacterRecord
  score: number
  hit?: string
}

/** 缓存（惰性加载）。用 `undefined` 表示"没读过"，空数组也算已读 —— 与源码的 `if (!cache)` 等价 */
let characterCache: CharacterRecord[] | undefined
let bossCache: BossRecord[] | undefined

/** 归一化关键词：小写 + 去空白 */
const norm = (s: unknown): string => String(s ?? '').trim().toLowerCase()

/** 读 JSON 文件，失败抛错（数据表缺失属于安装不完整） */
function readJson<T> (file: string): T[] {
  const p = path.join(dataDir, file)
  const raw = fs.readFileSync(p, 'utf8')
  const json: unknown = JSON.parse(raw)
  if (!Array.isArray(json)) throw new Error(`${file} 结构异常：应为数组`)
  return json as T[]
}

/** 角色表（惰性加载 + 缓存） */
export function characters (): CharacterRecord[] {
  if (!characterCache) characterCache = readJson<CharacterRecord>('characters.json')
  return characterCache
}

/** 危战首领表（惰性加载 + 缓存） */
export function bosses (): BossRecord[] {
  if (!bossCache) bossCache = readJson<BossRecord>('bosses.json')
  return bossCache
}

/** 清缓存（测试与热更新用） */
export function resetCache (): void {
  characterCache = undefined
  bossCache = undefined
}

/** 元素英文 → 中文（未知原样返回） */
export function elementCn (element: unknown): string {
  // 源码是 `ELEMENT_CN[element] || element || ''`：这里先把键收成字符串，
  // 于是 `element == null` 时返回 `''`（源码会返回 `''`，因为 `null || ''` 就是 `''`），其余取值逐字一致
  const key = String(element ?? '')
  return ELEMENT_CN[key] || key
}

/** 按 `character_id` 取角色记录 */
export function characterById (id: unknown): CharacterRecord | null {
  const target = Number(id)
  if (!Number.isFinite(target)) return null
  return characters().find(c => c.character_id === target) || null
}

/**
 * 按名字/别名找角色，返回带评分的候选（分数越小越贴近）
 *
 * 别名（2026-12-20 起）**不再读 `characters.json` 的 `alias[]`**，统一经 `aliasRes.canonicalOf()`
 * 问 Atlas：先拿规范名，再按规范名精确命中本地角色表。
 *
 * 评分次序（分数越小越贴近）：
 *   精确标准名 0 → Atlas 规范名命中 1 → 前缀 2 → 包含 4（不再有「别名前缀 / 别名包含」那一档 ——
 *   别名直接展开成规范名后按标准名比）。
 * 同分时按 `rarity` 降序（更可能是玩家想找的那个）、名字长度升序。
 */
function candidates (keyword: unknown): Candidate[] {
  const key = norm(keyword)
  if (!key) return []
  const out: Candidate[] = []

  // 标准名精确命中：直接返回（不惊动 Atlas，别名解析失败也不影响标准名）
  const exact = characters().filter(record => norm(record.name) === key)
  if (exact.length) {
    return exact.map(record => ({ record, score: 0, hit: record.name }))
  }

  // 再问 Atlas：别名 → 规范名（Atlas 不可用时空串，走标准名兜底）
  const canonical = aliasRes.canonicalOf(String(keyword ?? ''), 'character').canonical
  const canonicalKey = canonical ? norm(canonical) : ''

  for (const record of characters()) {
    const name = norm(record.name)
    let best: Candidate | null = null
    if (canonicalKey && name === canonicalKey) best = { record, score: 1, hit: canonical }
    else if (name.startsWith(key)) best = { record, score: 2, hit: record.name }
    else if (name.includes(key)) best = { record, score: 4, hit: record.name }
    if (best) out.push(best)
  }
  return out.sort((a, b) => a.score - b.score
    || (b.record.rarity || 0) - (a.record.rarity || 0)
    || String(a.record.name).length - String(b.record.name).length)
}

/** 关键词 → 单个角色（取最贴近的一个） */
export function findCharacter (keyword: unknown): CharacterRecord | null {
  return candidates(keyword)[0]?.record || null
}

/**
 * **严格**匹配：只认标准名，或经 Atlas 解析出的规范名（不再猜前缀/子串）
 *
 * 供「不许猜」的场景用（`#DPS` 的角色筛选，2026-12-17 用户定）：
 *   · 唯一命中 → `record` 有值；
 *   · 多个命中 → `record` 为 null，`candidates` 给出全部候选，由调用方提示用户写完整名；
 *   · 没有命中 → 两者都空（调用方按"不是角色"处理，别退回包含式）。
 *
 * 2026-12-20：别名从本地 `alias[]` 换成 Atlas 门面（`aliasRes.canonicalOf`）。
 * 先查标准名精确命中（不惊动 Atlas）；未命中再让 Atlas 把别名解析成规范名。
 */
export function findCharacterExact (keyword: unknown): { record: CharacterRecord | null, candidates: CharacterRecord[] } {
  const key = norm(keyword)
  if (!key) return { record: null, candidates: [] }
  // 标准名精确（不依赖 Atlas）
  const exact = characters().filter(record => norm(record.name) === key)
  if (exact.length) return { record: exact.length === 1 ? exact[0] : null, candidates: exact }

  const canonical = aliasRes.canonicalOf(String(keyword ?? ''), 'character').canonical
  if (!canonical) return { record: null, candidates: [] }
  const canonicalKey = norm(canonical)
  const hits = characters().filter(record => norm(record.name) === canonicalKey)
  return { record: hits.length === 1 ? hits[0] : null, candidates: hits }
}

/** 关键词 → 角色候选列表 */
export function searchCharacters (keyword: unknown, limit = 8): CharacterRecord[] {
  return candidates(keyword).slice(0, limit).map(c => c.record)
}

/**
 * 判断榜单里的成员名是否命中某个角色记录（成员名可能是别名，如「爷」「龟」）
 *
 * 2026-12-20：别名改走 Atlas。`record.name` 精确命中，或 Atlas 把成员名解析成该角色的规范名。
 */
export function memberIs (memberName: unknown, record: CharacterRecord | null | undefined): boolean {
  if (!memberName || !record) return false
  const key = norm(memberName)
  if (norm(record.name) === key) return true
  const canonical = aliasRes.canonicalOf(String(memberName), 'character').canonical
  return !!canonical && norm(canonical) === norm(record.name)
}

/** 角色名 → 立绘 id（用于头像路径）；找不到返回空串 */
export function avatarIdOf (name: unknown): string {
  // 保留源码的两次 `findCharacter`（第二次可能拿到 null，靠可选链兜住）—— 这里只做类型收窄，不改语义
  return findCharacter(name)?.character_id ? String(findCharacter(name)?.character_id) : ''
}

/** 全部危战版本（降序，7.1 → 5.7） */
export function versions (): string[] {
  const list = [...new Set(bosses().map(b => b.ver))]
  return list.sort((a, b) => b.localeCompare(a, undefined, { numeric: true }))
}

/** 按 id 取首领 */
export function bossById (id: unknown): BossRecord | null {
  const target = Number(id)
  if (!Number.isFinite(target)) return null
  return bosses().find(b => b.id === target) || null
}

/** 某版本下的全部首领 */
export function bossesOfVer (ver: string): BossRecord[] {
  return bosses().filter(b => b.ver === ver)
}

/** 关键词 → 首领（名字精确 > 名字包含） */
export function findBoss (keyword: unknown): BossRecord | null {
  const key = norm(keyword)
  if (!key) return null
  const list = bosses()
  return list.find(b => norm(b.name) === key)
    || list.find(b => norm(b.name).includes(key))
    || list.find(b => key.includes(norm(b.name)))
    || null
}
