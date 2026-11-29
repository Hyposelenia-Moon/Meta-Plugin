/**
 * queryPipeline — 查询层共用流程（2026-11-29 P4b）
 *
 * `queryRank` / `findRankEntry` / `queryCharDps` / `queryCostTiers` / `queryRaidTiers`
 * 原先各写一遍「角色解析 → 缓存时间戳 → 补立绘」这三段样板，条件（建议条数、
 * 补图黑名单）容易漂移，统一收敛到这里。
 *
 * 筛选与排序仍留在各自模块：榜单按 damage / 金数，危战按站点口径 `costAsc`，
 * 字段与语义不同，不适合再抽一层。
 */
import { findCharacter, searchCharacters } from '../model/CharacterIndex.js'
import type { CharacterRecord } from '../model/CharacterIndex.js'
import { cacheInfo } from '../model/TeamStore.js'
import type { RaidRecord, TeamRecord } from '../model/TeamStore.js'
import { ensureAvatars } from '../model/AvatarStore.js'
import { getPluginConfig } from '../components/config.js'
import { avatarIdsOf } from './teamView.js'
import type { QueryFailure, QueryOptions } from './rankQuery.js'

/** 角色名解析结果：`ok:false` 时直接作为查询失败返回；空名视为「不按角色筛选」 */
export type CharResolution =
  | { ok: true, character: CharacterRecord | null }
  | { ok: false, failure: QueryFailure }

/** 角色名 → 记录（支持别名）；找不到时给出同名建议，三个入口同一提示与条数 */
export function resolveChar (char: string | undefined): CharResolution {
  if (!char) return { ok: true, character: null }
  const character = findCharacter(char)
  if (character) return { ok: true, character }
  return {
    ok: false,
    failure: {
      ok: false,
      error: `没有找到角色「${char}」`,
      suggestions: searchCharacters(char, 6).map(c => c.name)
    }
  }
}

/** 缓存快照的时间戳（`stale` / `fetchedAt` 的唯一来源，所有查询结果共用） */
export function cacheStamp (): { fetchedAt: number, stale: boolean } {
  const info = cacheInfo()
  return { fetchedAt: info.fetchedAt, stale: info.stale }
}

/**
 * 先补立绘再组装视图
 *
 * `memberViews()` 依据本地是否已有立绘决定 `avatar` 字段（没有则回落 miao / Atlas /
 * 文字），所以必须在 `buildRows()` **之前**调用。补图失败不阻断查询；返回的 id 列表
 * 供结果里的 `avatarIds` 使用。
 *
 * `groups` 允许传多维数组（分档视图每档一批），内部拍平后去重由 `avatarIdsOf` 负责。
 */
export async function ensureRowAvatars (
  groups: Array<Array<TeamRecord | RaidRecord>>,
  opts: QueryOptions = {}
): Promise<string[]> {
  const rows = groups.flat()
  const avatarIds = avatarIdsOf(rows as TeamRecord[])
  if (opts.downloadAvatars !== false && getPluginConfig()?.dpsAvatarEnabled !== false && avatarIds.length) {
    await ensureAvatars(avatarIds, opts).catch(() => {})
  }
  return avatarIds
}