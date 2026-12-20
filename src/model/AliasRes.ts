/**
 * AliasRes — Atlas-Plugin 别名门面的本插件适配层
 *
 * 2026-12-20 用户定：本插件**不再自己维护别名表**（旧的 `characters.json` 的 `alias[]`、
 * 自解析 miao 的 `alias.js` 全部移除），一律走 Atlas 的正式公共门面 `modules/aliasApi.js`：
 *   · 只调契约 API：`resolveCanonical(name, 'gi', { type })` 拿规范名，
 *     用 `getAliasVersion()` 做派生缓存失效（版本号变 → 缓存整体清空）；
 *   · **动态 import**（Atlas 接入文档的硬要求：静态 import 会在 Atlas 缺失 / 被禁用时让整个插件加载失败）；
 *   · **不挂自己的文件 watcher**（Atlas 自己挂；本模块只在调用时比对版本号）；
 *   · **Atlas 不可用 → 降级为原样返回**（`canonical` 为空串）：不抛错、不影响主功能，只认标准名。
 *
 * 为什么模块顶层 `await`：本插件大量解析入口（`findCharacter` / `memberIs` / `parseRankArgs`）是
 * 同步函数，必须在模块求值时就把门面加载好，之后同步查询直接调 Atlas（其 API 本身是同步的）。
 * 入口 `index.js` / `index.ts` 本来就带顶层 await；ESM 下静态 / 动态 import 都会等本模块完成。
 */
import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { defaultAtlasRoot } from './AtlasRes.js'

export interface CanonicalHit {
  /** 是否命中别名表 */
  hit: boolean
  /** 规范名（Atlas 返回的 canonical）；未命中 / Atlas 不可用时为空串 */
  canonical: string
  /** 条目来源：upstream / miao-custom / preset / custom（未命中为空串） */
  origin: string
}

const EMPTY: CanonicalHit = { hit: false, canonical: '', origin: '' }

/** 与 Atlas 的 normalizeForMatch 同口径（去空白 / 六种间隔号 / 括号引号、小写） */
export function normalizeAliasKey (value: unknown): string {
  return String(value ?? '')
    .replace(/\s+/g, '')
    .replace(/[·・•‧⋅∙]/g, '')
    .replace(/[「」『』"'“”''【】[\]()（）]/g, '')
    .toLowerCase()
}

/** Atlas `modules/aliasApi.js` 的最小形状（只列本插件用到的） */
interface AliasApiLike {
  resolveCanonical?: (name: string, gameId?: string, options?: { type?: string }) => {
    canonical?: string | null
    origin?: string | null
  }
  getAliasVersion?: () => number
  ALIAS_API_VERSION?: number
}

/** Atlas 的模块顶层会调用 `logger.info` —— 套件 / 纯 node 下补一个静默替身 */
function ensureLogger (): void {
  try {
    const g = globalThis as unknown as Record<string, unknown>
    if (!g.logger) g.logger = { info () {}, warn () {}, error () {}, debug () {}, mark () {} }
  } catch { /* 不改全局也不影响调用 */ }
}

export class AliasRes {
  private readonly root: string
  /** 规范名缓存：`type|归一化输入` → CanonicalHit（按 Atlas 版本号失效） */
  private readonly cache = new Map<string, CanonicalHit>()
  private version = -1
  private api: AliasApiLike | null = null
  private loaded = false

  constructor (root: string = defaultAtlasRoot()) {
    this.root = root
  }

  /**
   * 动态 import Atlas 的别名门面（一次；失败后不再重试）
   *
   * 返回是否可用；任何异常都吞掉 —— Atlas 是可选依赖。
   */
  async load (): Promise<boolean> {
    if (this.loaded) return this.api !== null
    this.loaded = true
    try {
      const file = path.join(this.root, 'modules', 'aliasApi.js')
      if (!fs.existsSync(file)) return false
      ensureLogger()
      const mod = await import(pathToFileURL(file).href) as AliasApiLike
      if (!mod || typeof mod.resolveCanonical !== 'function') return false
      this.api = mod
      return true
    } catch {
      this.api = null
      return false
    }
  }

  /** Atlas 别名门面是否已加载（同步） */
  available (): boolean {
    return this.api !== null
  }

  /** 清空缓存（套件 / 热更新用；不重新加载门面） */
  resetCache (): void {
    this.cache.clear()
    this.version = -1
  }

  /**
   * 名字 → 规范名（同步，须先 `load()` / 模块顶层 await 已完成）
   *
   * @param name 用户输入（标准名 / 别名 / 带间隔号的写法）
   * @param type 类型过滤：`character`（默认，本插件只查角色）/ `weapon` / `artifact`
   */
  canonicalOf (name: string, type = 'character'): CanonicalHit {
    const key = normalizeAliasKey(name)
    if (!key) return EMPTY
    if (!this.api) return EMPTY

    let version = -1
    try { version = Number(this.api.getAliasVersion?.() ?? -1) } catch { version = -1 }
    if (version !== this.version) {
      this.cache.clear()
      this.version = version
    }
    const cacheKey = `${type}|${key}`
    const hit = this.cache.get(cacheKey)
    if (hit) return hit

    let result: CanonicalHit = EMPTY
    try {
      const got = this.api.resolveCanonical?.(name, 'gi', { type })
      const canonical = String(got?.canonical ?? '').trim()
      if (canonical) result = { hit: true, canonical, origin: String(got?.origin ?? '') }
    } catch {
      result = EMPTY
    }
    this.cache.set(cacheKey, result)
    return result
  }
}

/** 插件运行期共用实例（`META_ATLAS_DIR` 在构造时读取；套件可 new 自己的） */
export const aliasRes = new AliasRes()
await aliasRes.load()
