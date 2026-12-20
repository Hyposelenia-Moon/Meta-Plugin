/**
 *
 * DPS与危战榜共用的展示口径：成员头像/命座、金数三元组（总/限定/常驻）。
 * 头像只在本地已缓存时才给路径（模板据此决定渲染图片还是文字占位，避免裂图）。
 *
 * ⚠ 两级头像来源：`avatar` 是站点立绘（`out/avatar/<id>.webp`，需要联网下载）；
 *   站点图还没缓存时用 `faceSrc`（miao 本地头像 → Atlas 图标，绝对 `file://` 地址），
 *   两者都没有才落到模板的文字占位。`faceSrc` 只在 `avatar` 为空时才填，保证来源单选。
 */
import { characters, findCharacter } from '../model/CharacterIndex.js'
import type { CharacterRecord } from '../model/CharacterIndex.js'
import { aliasRes } from '../model/AliasRes.js'
import { hasAvatar } from '../model/AvatarStore.js'
import { characterFace } from '../model/IconResolver.js'
import { miaoFileUrl } from '../model/MiaoRes.js'
import type { TeamMember } from '../model/TeamStore.js'

/** 成员视图（`avatar` / `faceSrc` 都为空串表示本地没有任何头像） */
export interface MemberView {
  name: string
  constellation: number
  cText: string
  /** 站点立绘 id（`out/avatar/<id>.webp`） */
  avatar: string
  /** 本地兜底头像的绝对 `file://` 地址（站点立绘缺失时用） */
  faceSrc: string
  rarity: number
}

/**
 * 本地兜底头像：miao `imgs/face.webp` → Atlas 图标 → 空串
 *
 * miao 的 `rel` 相对 miao resources，要过 `miaoFileUrl()` 换成绝对地址；
 * Atlas 的 `rel` 本身就已经是 `file://`（`AtlasRes.icon()` 用 `pathToFileURL`）。
 */
export function localFaceUrl (name: string): string {
  const key = String(name ?? '').trim()
  if (!key) return ''
  try {
    const hit = characterFace(key)
    if (!hit) return ''
    return hit.source === 'atlas' ? hit.rel : (miaoFileUrl(hit.rel) || '')
  } catch {
    return ''
  }
}

/**
 * 成员列表 → 视图数组
 */
export function memberViews (members: TeamMember[] | undefined): MemberView[] {
  return (members || []).map(m => {
    const record = findCharacter(m.charId)
    const id = record?.character_id ? String(record.character_id) : ''
    const constellation = Number(m.constellation) || 0
    const avatar = id && hasAvatar(id) ? id : ''
    return {
      name: m.charId,
      constellation,
      cText: constellation > 0 ? `C${constellation}` : '',
      avatar,
      faceSrc: avatar ? '' : localFaceUrl(m.charId),
      rarity: record?.rarity || 4
    }
  })
}

/**
 * 收集一批记录里出现过的角色立绘 id（用于渲染前批量补图）
 */
export function avatarIdsOf (teams: Array<{ members?: TeamMember[] }> | undefined): string[] {
  const ids = new Set<string>()
  for (const team of teams || []) {
    for (const m of team.members || []) {
      const record = findCharacter(m.charId)
      if (record?.character_id) ids.add(String(record.character_id))
    }
  }
  return [...ids]
}

/**
 * 标签视图：站点原始标签 + 未审核标记
 *
 * 绿玩 / 满级不在这里拼：模板按 `clean` / `lvl` 字段渲染成带配色的徽章，
 * 拼进来会与模板那份重复（同一行出现两个「满级」）。
 */
export function tagViews (team: { tags?: string[], confirm?: boolean }): string[] {
  const tags = [...(team.tags || [])]
  if (team.confirm === false) tags.unshift('未审核')
  return tags
}

/* ------------------------------------------------------------------ *
 * 金数拆分（2026-12-05：五星武器精炼反推）
 *
 * 站点口径：五星角色 = 1 + 命座，四星角色与旅行者 = 0，五星武器 = 精炼等级。
 * 因此「整队五星武器精炼合计」= 总金数 − 角色金数，无需站点提供武器字段。
 * 拆不准一律返回 null（模板写 `?`，不用 `—`：页面字体里与汉字「一」同形）。
 * ------------------------------------------------------------------ */

/** 五星武器精炼合计上限：精1..精5 × 4 人 */
export const MAX_WEAPON_GOLD = 20

/** 归一化命中表（只按标准名；别名走 Atlas 门面） */
let charIndexCache: { count: number, map: Map<string, CharacterRecord> } | null = null

function indexOfCharacters (): Map<string, CharacterRecord> {
  const list = characters()
  if (!charIndexCache || charIndexCache.count !== list.length) {
    const map = new Map<string, CharacterRecord>()
    for (const record of list) {
      const k = String(record.name ?? '').trim().toLowerCase()
      if (k && !map.has(k)) map.set(k, record)
    }
    charIndexCache = { count: list.length, map }
  }
  return charIndexCache.map
}

/**
 * 成员名 → 角色记录，只认**精确命中**（正式名，或经 Atlas 别名解析出的规范名）
 *
 * 别名（2026-12-20）改走 Atlas 门面：本函数同步，`aliasRes.canonicalOf()` 同步可用。
 * 旅行者的变体名（`旅行者·风` 之类）先剥成 `旅行者` 再查。
 */
export function exactCharacter (name: unknown): CharacterRecord | null {
  const raw = String(name ?? '').trim()
  if (!raw) return null
  const base = raw.split('·')[0].trim()
  const key = base.toLowerCase()
  const byName = indexOfCharacters().get(key)
  if (byName) return byName
  const canonical = aliasRes.canonicalOf(base, 'character').canonical
  return canonical ? indexOfCharacters().get(canonical.toLowerCase()) || null : null
}

/**
 * 角色金数：五星 = 1 + 命座，四星与旅行者 = 0；查不到返回 null
 */
export function characterGold (name: unknown, constellation?: unknown): number | null {
  const record = exactCharacter(name)
  if (!record) return null
  if (record.name === '旅行者' || Number(record.rarity) !== 5) return 0
  const c = Number(constellation)
  return 1 + (Number.isFinite(c) && c > 0 ? Math.trunc(c) : 0)
}

/**
 * 五星武器金数 = 精炼等级（精1..精5）；参数缺失或越界返回 null
 */
export function weaponGold (affix: unknown): number | null {
  const a = Number(affix)
  if (!Number.isFinite(a)) return null
  return Math.min(5, Math.max(1, Math.trunc(a)))
}

/**
 * 练度页「参考 DPS」选档用的自算金数：角色金 + 武器金
 *
 * 角色表查不到时退回 `1 + 命座`（旧行为），武器无法判定时按 0 计。
 */
export function ownGold (charName: unknown, constellation: unknown, weaponAffix: unknown): number {
  const c = Number(constellation)
  const charPart = characterGold(charName, c) ?? (1 + (Number.isFinite(c) && c > 0 ? Math.trunc(c) : 0))
  return charPart + (weaponGold(weaponAffix) ?? 0)
}

export interface GoldSplit {
  /** 角色金合计；有成员查不到角色时为 null */
  charGold: number | null
  /** 五星武器精炼合计；无法反推时为 null */
  weaponGold: number | null
  /** 是否走了低金兜底（按「新角色站点未计金」剔除过成员），仅用于测试与排障 */
  adjusted?: boolean
}

/**
 * 角色 id（越大越新）；查不到返回 0
 *
 * 站点对新角色常常「先上榜、后计金」，兜底时优先把它当未计金成员剔除。
 */
export function characterIdOf (name: unknown): number {
  const id = Number(exactCharacter(name)?.character_id)
  return Number.isFinite(id) && id > 0 ? id : 0
}

/**
 * 整队金数拆分：总金数 − 角色金 = 五星武器精炼合计
 *
 * 总金数 48 是理论上限（4 人 × 7 金 + 4 把精 5），仍是可拆的真实金数，照常按差值算武器。
 *
 * **低金兜底**：站点对新角色「先上榜、后计金」，低金队伍常出现「角色金 > 总金数」。
 * 此时按角色 id 从新到旧逐个尝试「这个角色站点还没计金」，取第一个能让武器金落回
 * 0..20 的成员剔除；仍无解才写 `null`（界面显示 `武?`）。
 */
export function goldSplit (members: TeamMember[] | undefined, cost: unknown): GoldSplit {
  const rows: Array<{ gold: number, id: number }> = []
  let charSum = 0
  for (const m of members || []) {
    const g = characterGold(m.charId, m.constellation)
    if (g === null) return { charGold: null, weaponGold: null }
    charSum += g
    rows.push({ gold: g, id: characterIdOf(m.charId) })
  }
  const total = Number(cost)
  if (!Number.isFinite(total)) return { charGold: charSum, weaponGold: null }
  const weapon = Math.trunc(total) - charSum
  if (weapon >= 0 && weapon <= MAX_WEAPON_GOLD) return { charGold: charSum, weaponGold: weapon }

  // 低金兜底：新角色可能还没被站点计金
  const dropOrder = rows.filter(r => r.gold > 0).sort((a, b) => b.id - a.id)
  for (const drop of dropOrder) {
    const w = Math.trunc(total) - (charSum - drop.gold)
    if (w >= 0 && w <= MAX_WEAPON_GOLD) {
      return { charGold: charSum - drop.gold, weaponGold: w, adjusted: true }
    }
  }
  return { charGold: charSum, weaponGold: null }
}

/**
 * 拆分文本：`角20/武7`；任一侧算不出就写 `?`
 */
export function goldTextOf (split: GoldSplit): string {
  const c = split.charGold === null ? '?' : String(split.charGold)
  const w = split.weaponGold === null ? '?' : String(split.weaponGold)
  return `角${c}/武${w}`
}

/** `goldSplit()` + `goldTextOf()` 的合并写法（文本回退与测试用） */
export function goldSplitText (members: TeamMember[] | undefined, cost: unknown): string {
  return goldTextOf(goldSplit(members, cost))
}
