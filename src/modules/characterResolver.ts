/**
 * 攻略与练度共用角色解析
 *
 * 2026-12-20 用户定：**别名只认 Atlas**（本插件不再自己维护别名表）——
 *   · 别名来源统一为 Atlas 别名门面（`AliasRes.canonicalOf`，合并了 miao / miao 自定义 / Atlas 预设 / 用户自定义）；
 *   · 旧的「本地 `characters.json` 的 `alias[]`」「自解析 miao `alias.js`」两条通道已移除；
 *   · Atlas 不可用时降级：只认标准名（别名解析为空，不抛错）。
 *
 * 匹配次序（与旧口径一致，别名来源换了）：
 *   1. 标准名精确（归一化后全等）；
 *   2. Atlas 规范名（别名 → 标准名）；
 *   3. 唯一包含（`芙宁` → `芙宁娜`）；多候选时不猜，返回候选列表。
 */
import { aliasRes } from '../model/AliasRes.js'
import { codexStore } from '../model/CodexStore.js'

export interface CharacterMatch {
  name: string | null
  candidates: string[]
}

export interface CharacterResolverSources {
  names: readonly string[]
  /** Atlas 别名门面：输入 → 规范名（未命中 / 不可用返回空结构） */
  canonical: (keyword: string) => { hit: boolean, canonical: string, origin: string }
}

const normalize = (text: string): string => String(text ?? '').replace(/\s+/g, '').toLowerCase()
const resultOf = (candidates: string[]): CharacterMatch => ({ name: candidates.length === 1 ? candidates[0] : null, candidates })

/** 可注入源便于离线契约测试；所有匹配都是字面量，不将用户输入用作正则。 */
export async function matchCharacter (keyword: string, sources: CharacterResolverSources): Promise<CharacterMatch> {
  const key = normalize(keyword)
  if (!key) return resultOf([])
  const names = [...new Set(sources.names)]
  const exact = names.filter(name => normalize(name) === key)
  if (exact.length) return resultOf(exact)

  // 别名 → 规范名（Atlas）；规范名与标准名归一化后全等即命中
  try {
    const canonical = sources.canonical(keyword)?.canonical || ''
    if (canonical) {
      const hits = names.filter(name => normalize(name) === normalize(canonical))
      if (hits.length) return resultOf(hits)
    }
  } catch { /* Atlas 可选，失败回落「唯一包含」 */ }

  return resultOf(names.filter(name => normalize(name).includes(key)))
}

export async function resolveCharacterMatch (keyword: string): Promise<CharacterMatch> {
  return await matchCharacter(keyword, {
    names: codexStore.listAll(),
    canonical: name => aliasRes.canonicalOf(name, 'character')
  })
}
