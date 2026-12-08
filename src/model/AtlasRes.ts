/**
 * Atlas-Plugin 适配层（**可选依赖**：缺失或异常必须降级，绝不报错）
 *
 * 别名走正式公共门面 `modules/aliasApi.js`，动态 import + 探测；
 * 不 import 内部实现，不写 Atlas 数据；导入或调用异常只返回空候选。
 * 双向候选由调用方按本仓库标准角色集合裁决，不能直接采用 primary。
 *
 * 图标 / 实体信息读 Atlas 现行采集引擎 **Hesperides** 的产物
 * （`<Atlas>/tool/Hesperides/Hesperides/data`，由 Atlas 执行「#图鉴初始化」生成）：
 *   · 名称索引：`data/index.json` 的 `games.gi.sources.<源>.pages.{character,weapon}.entries`
 *   · 记录详情：`data/records/gi/<源>/{character,weapon,artifact}/<id>.json`
 *   · 图片：`data/images/gi/<iconKey>.webp`（部分角色还有 `_Card` / `UI_Gacha_AvatarImg_*`）
 * 旧后端 nanoka-atlas-backend（`data/items` + `gallery/gi`）已不再兼容。
 */
import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { botRoot } from '../dir.js'

/** Atlas 插件目录：`META_ATLAS_DIR` 优先；默认 `<bot>/plugins/Atlas-Plugin` */
export function defaultAtlasRoot (): string {
  return process.env.META_ATLAS_DIR
    ? path.resolve(process.env.META_ATLAS_DIR)
    : path.join(botRoot, 'plugins', 'Atlas-Plugin')
}

export interface AtlasStatus {
  /** 插件目录（绝对路径） */
  root: string
  /** 目录是否存在 */
  present: boolean
  /** codex（攻略）相关文件是否还在——阿修剥离后会变 false */
  codex: boolean
  /** 备注（状态页展示用） */
  note: string
}

/** 图鉴实体（角色 / 武器 / 圣遗物套装）：实体信息用于补 miao 缺口 */
export interface AtlasEntity {
  kind: string
  name: string
  /** 记录 JSON 的绝对路径 */
  file: string
  /** 星级（5/4/…） */
  star?: number
  /** 元素键（`geo` / `pyro` …） */
  element?: string
  /** 武器类型键（`sword` / `claymore` / `polearm` / `bow` / `catalyst`） */
  weaponType?: string
  /** 图鉴里的图标 key（如 `UI_AvatarIcon_Albedo`） */
  iconKey?: string
  /** 本地图片绝对路径（`data/images/gi/<key>.webp`） */
  iconFile?: string
}

/** 图鉴元素名 → 本仓库元素键（Hesperides 记录里是 `Pyro` 这类首字母大写） */
const ELEMENT_BY_ATLAS: Record<string, string> = {
  Pyro: 'pyro', Hydro: 'hydro', Electro: 'electro', Cryo: 'cryo',
  Anemo: 'anemo', Geo: 'geo', Dendro: 'dendro',
  pyro: 'pyro', hydro: 'hydro', electro: 'electro', cryo: 'cryo',
  anemo: 'anemo', geo: 'geo', dendro: 'dendro'
}

/** 图鉴武器类型 → 本仓库武器类型键 */
const WEAPON_BY_ATLAS: Record<string, string> = {
  WEAPON_SWORD_ONE_HAND: 'sword',
  WEAPON_CLAYMORE: 'claymore',
  WEAPON_POLEARM: 'polearm',
  WEAPON_BOW: 'bow',
  WEAPON_CATALYST: 'catalyst'
}

/** Hesperides 记录页 → 目录名（与 `data/records/gi/<源>/<页>/` 同名） */
const RECORD_PAGE: Record<string, string> = {
  character: 'character',
  weapon: 'weapon',
  artifact: 'artifact'
}

/** 一条索引条目（`data/index.json` 的 entries 值） */
interface IndexEntry {
  id: string
  /** `data/` 下的相对路径，如 `images/gi/UI_AvatarIcon_Albedo.webp` */
  iconRel: string
  /** 索引里的星级（武器有数字；角色常为空串，需读记录） */
  rarity: string
}

export class AtlasRes {
  readonly root: string

  /** 实体查询缓存（同一进程内只读一次 JSON） */
  private readonly entityCache = new Map<string, AtlasEntity | null>()

  /**
   * `data/index.json` 是否已抽取
   *
   * 该文件 13 MB，**只解析一次、不常驻**：抽成两个名字表后立刻丢引用，
   * 让 GC 能回收那份大对象（这里只留几百条名字 → id/图标）。
   */
  private indexLoaded = false

  /** 图标结果缓存（同一角色一张榜单里会被反复取，避免反复 stat） */
  private readonly iconCache = new Map<string, { rel: string, source: 'atlas' } | null>()

  /** 页 → 名字到索引条目的映射 */
  private readonly entryCache = new Map<string, Map<string, IndexEntry>>()

  /** 圣遗物套装索引缓存（套装名 → 记录文件与图标 key） */
  private artifactCache: Map<string, { file: string, iconKey: string }> | null = null

  /** 别名结果的版本化小缓存：`aliasApi.js` 的 mtime+size 变了才整体失效 */
  private readonly aliasCache = new Map<string, string[]>()

  /** 上一次读到的 `aliasApi.js` 版本戳 */
  private aliasEpoch = ''

  constructor (root: string = defaultAtlasRoot()) {
    this.root = root
  }

  private exists (rel: string): boolean {
    try {
      return fs.existsSync(path.join(this.root, rel))
    } catch {
      return false
    }
  }

  /** 插件目录在场 */
  get present (): boolean {
    return this.exists('package.json') || this.exists('index.js')
  }

  /** codex 相关文件仍在（`model/codexIndex/*`） */
  hasCodex (): boolean {
    return this.exists('model/codexIndex/parse.js') || this.exists('model/codexIndex/index.js')
  }

  /** 是否有可用的 Atlas 能力（导入落地前只表示"在场"，不表示能取到数据） */
  available (): boolean {
    return this.present
  }

  /**
   * 只载入正式公共门面
   *
   * 结果做**版本化小缓存**：`aliasApi.js` 的 mtime+size 不变就复用，
   * 文件被 Atlas 更新时整体清空。批量渲染（榜单几十个角色）时，
   * 同名只真正调用 Atlas 一次，不会每个头像都走一遍 ESM 导入 + 别名表查询。
   */
  async resolveAlias (name: string): Promise<string[]> {
    const key = String(name ?? '').trim()
    if (!key) return []
    try {
      const file = path.join(this.root, 'modules', 'aliasApi.js')
      const stamp = this.aliasStamp(file)
      if (!stamp) return []
      if (stamp !== this.aliasEpoch) {
        this.aliasCache.clear()
        this.aliasEpoch = stamp
      }
      const hit = this.aliasCache.get(key)
      if (hit) return hit
      const api = await import(pathToFileURL(file).href)
      if (typeof api.resolveAlias !== 'function') return []
      const result = await api.resolveAlias(key, 'gi')
      const list = Array.isArray(result?.candidates)
        ? [...new Set(result.candidates.filter((v: unknown): v is string => typeof v === 'string' && !!v.trim()))] as string[]
        : []
      this.aliasCache.set(key, list)
      return list
    } catch {
      return []
    }
  }

  /** `aliasApi.js` 的版本戳（mtime + size；文件缺失返回空串） */
  private aliasStamp (file: string): string {
    try {
      const st = fs.statSync(file)
      return `${st.mtimeMs}|${st.size}`
    } catch {
      return ''
    }
  }

  /**
   * 解析图标（`kind` + 名字 → **绝对文件 URL**）
   *
   * 数据来源是 Hesperides 产物：`data/index.json` 的条目给出图片路径，
   * 缺失时按记录里的 `icon` key 到 `data/images/gi/` 找（含 `_Card` 回退）。
   * 返回的是整串 `file:///` 地址：与本插件 resources 不在同一目录树，
   * 模板不能拿 `{{_miao_path}}` 拼，调用方（`subViews.ts`）会按
   * `iconSource === 'atlas'` 原样输出。
   *
   * 任何缺失（没装 Atlas、没初始化图鉴、没有这张图、JSON 坏）都返回 `null`，绝不抛错。
   */
  icon (kind: string, name: string): { rel: string, source: 'atlas' } | null {
    const key = `${kind}:${name}`
    if (this.iconCache.has(key)) return this.iconCache.get(key) ?? null
    const icon = this.readIcon(kind, name)
    this.iconCache.set(key, icon)
    return icon
  }

  private readIcon (kind: string, name: string): { rel: string, source: 'atlas' } | null {
    try {
      // 快路径：索引条目直接给出图片路径（`images/gi/<key>.webp`），不必读记录
      // ——角色记录最大 277 KB，一张榜单几十个角色时读记录纯属浪费
      const entry = kind === 'artifact' ? null : this.entryOf(kind, name)
      if (entry?.iconRel) {
        const file = this.iconFileOfRel(entry.iconRel)
        if (file) return { rel: pathToFileURL(file).href, source: 'atlas' }
      }
      const entity = this.entityOf(kind, name)
      const file = entity?.iconFile
      if (!file) return null
      if (!fs.existsSync(file)) return null
      return { rel: pathToFileURL(file).href, source: 'atlas' }
    } catch {
      return null
    }
  }

  /**
   * 实体信息（星级 / 元素 / 武器类型 / 图标文件）
   *
   * 角色与武器走 `data/index.json` 的条目定位记录，再按需读记录补
   * 元素 / 武器类型 / 星级；圣遗物套装按记录里的 `set[].name.zh` 建索引。
   */
  entityOf (kind: string, name: string): AtlasEntity | null {
    const key = `${kind}:${name}`
    if (this.entityCache.has(key)) return this.entityCache.get(key) ?? null
    const entity = this.readEntity(kind, name)
    this.entityCache.set(key, entity)
    return entity
  }

  private readEntity (kind: string, name: string): AtlasEntity | null {
    try {
      if (kind === 'artifact') return this.readArtifact(name)
      const entry = this.entryOf(kind, name)
      if (!entry) return null
      const file = this.recordFile(kind, entry.id)
      if (!file) return null
      const raw = readJson(file) ?? {}
      const iconKey = String(raw.icon ?? '').trim()
      const iconFile = this.iconFileOf(iconKey) ?? this.iconFileOfRel(entry.iconRel)
      const star = this.starOf(raw.rank ?? raw.rarity ?? entry.rarity)
      const base: AtlasEntity = {
        kind,
        name,
        file,
        iconKey: iconKey || undefined,
        iconFile: iconFile ?? undefined
      }
      if (kind === 'character') {
        return {
          ...base,
          star,
          element: ELEMENT_BY_ATLAS[String(raw.element ?? '').trim()],
          weaponType: WEAPON_BY_ATLAS[String(raw.weapon ?? '').trim()]
        }
      }
      if (kind === 'weapon') {
        return {
          ...base,
          star,
          weaponType: WEAPON_BY_ATLAS[String(raw.type ?? raw.detail?.weapon_type ?? '').trim()]
        }
      }
      return base
    } catch {
      return null
    }
  }

  /** 圣遗物套装：按 `set[].name.zh` 建一次名字索引 */
  private readArtifact (name: string): AtlasEntity | null {
    const hit = this.artifactIndex().get(name)
    if (!hit) return null
    return {
      kind: 'artifact',
      name,
      file: hit.file,
      iconKey: hit.iconKey || undefined,
      iconFile: this.iconFileOf(hit.iconKey) ?? undefined
    }
  }

  /** `<Hesperides>/data`（`META_ATLAS_BACKEND` 可指到 Hesperides 根） */
  private dataRoot (): string {
    const backend = process.env.META_ATLAS_BACKEND
      ? path.resolve(process.env.META_ATLAS_BACKEND)
      : path.join(this.root, 'tool', 'Hesperides', 'Hesperides')
    return path.join(backend, 'data')
  }

  /**
   * 抽取 `data/index.json` 的名字表（一次、不常驻）
   *
   * 文件 13 MB，解析出的对象如果留着会长期占内存；这里把角色/武器两个页
   * 抽成名字表后立刻丢掉大对象。索引缺失时只记一个"已尝试"标记，不重试。
   */
  private ensureIndex (): void {
    if (this.indexLoaded) return
    this.indexLoaded = true
    const file = path.join(this.dataRoot(), 'index.json')
    let doc: { games?: Record<string, { sources?: Record<string, unknown> }> } | null = null
    try {
      if (!fs.existsSync(file)) return
      doc = readJson(file) as { games?: Record<string, { sources?: Record<string, unknown> }> } | null
    } catch {
      return
    }
    if (!doc) return
    const sources = doc.games?.gi?.sources
    if (!sources || typeof sources !== 'object') return
    for (const kind of ['character', 'weapon']) {
      const page = RECORD_PAGE[kind]
      const map = new Map<string, IndexEntry>()
      for (const src of Object.values(sources)) {
        const entries = (src as { pages?: Record<string, { entries?: Record<string, unknown> }> } | null)?.pages?.[page]?.entries
        if (!entries || typeof entries !== 'object') continue
        for (const [id, raw] of Object.entries(entries)) {
          const row = raw as { name?: unknown, rarity?: unknown, icon?: unknown } | null
          const name = String(row?.name ?? '').trim()
          if (!name || map.has(name)) continue
          map.set(name, {
            id: String(id),
            iconRel: String(row?.icon ?? '').trim(),
            rarity: String(row?.rarity ?? '').trim()
          })
        }
      }
      this.entryCache.set(kind, map)
    }
    // doc 在此之后不再被引用，交给 GC（入口处已保证 indexLoaded，不会重复解析）
  }

  /** 单个名字的索引条目（解析一次索引；没有该名字返回 null） */
  private entryOf (kind: string, name: string): IndexEntry | null {
    if (!RECORD_PAGE[kind]) return null
    this.ensureIndex()
    return this.entryCache.get(kind)?.get(name) ?? null
  }

  /** 记录源目录名：优先 `nanoka`，否则 `records/gi` 下第一个含该页的目录 */
  private sourceOf (page: string): string {
    const base = path.join(this.dataRoot(), 'records', 'gi')
    if (fs.existsSync(path.join(base, 'nanoka', page))) return 'nanoka'
    try {
      for (const dir of fs.readdirSync(base)) {
        if (fs.existsSync(path.join(base, dir, page))) return dir
      }
    } catch { /* 没有记录目录 */ }
    return 'nanoka'
  }

  /** 记录文件：`data/records/gi/<源>/<页>/<id>.json` */
  private recordFile (kind: string, id: string): string | null {
    const page = RECORD_PAGE[kind]
    if (!page || !/^[A-Za-z0-9_-]+$/.test(id)) return null
    const file = path.join(this.dataRoot(), 'records', 'gi', this.sourceOf(page), page, `${id}.json`)
    return fs.existsSync(file) ? file : null
  }

  /**
   * 圣遗物套装索引：套装名 → 记录文件与图标 key
   *
   * Hesperides 的记录按套装 id 命名（如 `15049.json`），套装名在
   * `set[].name.zh`（`detail.affix[].name` 亦可）；67 个文件，只扫一次。
   */
  private artifactIndex (): Map<string, { file: string, iconKey: string }> {
    if (this.artifactCache) return this.artifactCache
    const index = new Map<string, { file: string, iconKey: string }>()
    const dir = path.join(this.dataRoot(), 'records', 'gi', this.sourceOf('artifact'), 'artifact')
    try {
      for (const file of fs.readdirSync(dir)) {
        if (!file.endsWith('.json')) continue
        const full = path.join(dir, file)
        const raw = readJson(full) as {
          icon?: string
          set?: Record<string, { name?: { zh?: string } }>
          detail?: { affix?: Array<{ name?: string }>, icon?: string }
        } | null
        if (!raw) continue
        const iconKey = String(raw.icon ?? raw.detail?.icon ?? '').trim()
        const names: string[] = []
        for (const value of Object.values(raw.set ?? {})) {
          const zh = String(value?.name?.zh ?? '').trim()
          if (zh) names.push(zh)
        }
        for (const affix of raw.detail?.affix ?? []) {
          const zh = String(affix?.name ?? '').trim()
          if (zh) names.push(zh)
        }
        for (const name of names) if (!index.has(name)) index.set(name, { file: full, iconKey })
      }
    } catch { /* 没装 Atlas 或没有圣遗物记录 */ }
    this.artifactCache = index
    return index
  }

  /** 图标 key → `data/images/gi/<key>.webp`（含 `_Card` 与立绘回退） */
  private iconFileOf (iconKey: string): string | null {
    if (!iconKey || !/^[A-Za-z0-9_]+$/.test(iconKey)) return null
    const dir = path.join(this.dataRoot(), 'images', 'gi')
    const candidates = [iconKey, `${iconKey}_Card`]
    const avatar = /^UI_AvatarIcon_(.+)$/.exec(iconKey)
    if (avatar) candidates.push(`UI_Gacha_AvatarImg_${avatar[1]}`)
    for (const key of candidates) {
      const file = path.join(dir, `${key}.webp`)
      if (fs.existsSync(file)) return file
    }
    return null
  }

  /** 索引条目里的相对路径（`images/gi/xxx.webp`）→ 绝对路径 */
  private iconFileOfRel (rel: string): string | null {
    if (!rel) return null
    const file = path.join(this.dataRoot(), rel.split('/').join(path.sep))
    try {
      return fs.existsSync(file) ? file : null
    } catch {
      return null
    }
  }

  /** `QUALITY_ORANGE` / 5 / '5' → 5；`QUALITY_PURPLE` → 4 */
  private starOf (rank: unknown): number | undefined {
    const text = String(Array.isArray(rank) ? rank[0] ?? '' : rank ?? '').trim()
    if (text === 'QUALITY_ORANGE') return 5
    if (text === 'QUALITY_PURPLE') return 4
    if (text === 'QUALITY_BLUE') return 3
    const n = Number(text)
    return Number.isFinite(n) && n >= 1 && n <= 5 ? n : undefined
  }

  /** 状态上报 */
  status (): AtlasStatus {
    const present = this.present
    const codex = this.hasCodex()
    const hasIndex = fs.existsSync(path.join(this.dataRoot(), 'index.json'))
    return {
      root: this.root,
      present,
      codex,
      note: !present
        ? '未安装（可选依赖，缺失不影响攻略查询）'
        : (hasIndex
            ? '在场（Hesperides 图鉴可用；图标 / 实体信息按需读取）'
            : (this.exists('modules/aliasApi.js')
                ? '在场（别名门面可探测；图鉴尚未初始化，图标 / 实体信息暂不可用）'
                : (codex ? '在场（codex 模块尚未剥离；别名门面未提供）' : '在场（codex 已剥离，别名门面未提供）')))
    }
  }
}

/** 读 JSON（容忍 UTF-8 BOM；坏文件返回 null） */
function readJson (file: string): Record<string, any> | null {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''))
  } catch {
    return null
  }
}

/** 插件运行期共用的实例 */
export const atlasRes = new AtlasRes()