/**
 * Atlas 图鉴实体兜底（图标 / 星级 / 元素 / 武器类型）
 *
 * 分三段：
 *   1. **降级**：Atlas 目录不存在时 `entityOf()` / `icon()` 都必须返回 null 且不抛错；
 *   2. **真实图鉴**（需要 Atlas-Plugin 在场）：读 Hesperides 的
 *      `data/records/gi/nanoka/character/<id>.json` 得到星级 5 / 元素 geo / 武器 sword，
 *      图标走同目录树下的 `data/images/gi/*.webp`；
 *   3. **攻略页接线**：`withIcons()` 对 Atlas 来源的图标必须打 `iconAbsolute`，
 *      模板据此不再拼 `{{_miao_path}}`。
 *
 * Atlas 目录：`META_ATLAS_DIR` 优先；默认 `<bot>/plugins/Atlas-Plugin`（当前工作区
 * 不在 bot 里，因此测试自己按常见安装路径探测，找不到就跳过真实图鉴段）。
 */
import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { createChecks, libDir, pluginRoot, recordSkip } from './_helper.mjs'

const { push, ok, report } = createChecks('图鉴兜底（AtlasRes.entityOf / icon）')

const atlasFile = path.join(libDir, 'model', 'AtlasRes.js')
ok('lib/model/AtlasRes.js 存在', fs.existsSync(atlasFile))
if (!fs.existsSync(atlasFile)) {
  report()
  process.exit(1)
}

/* ---------- 0. 找真实图鉴（必须在 import 之前设环境变量：模块级 atlasRes 只构造一次） ---------- */
const candidates = [
  process.env.META_ATLAS_DIR,
  'D:/Program Files/Yunzai/Yunzai/plugins/Atlas-Plugin',
  path.join(pluginRoot, '..', 'Atlas-Plugin')
].filter(Boolean)
const realRoot = candidates.find(dir => {
  try {
    // Atlas 现状：采集引擎换成 Hesperides，索引在 `tool/Hesperides/Hesperides/data/index.json`
    return fs.existsSync(path.join(dir, 'tool', 'Hesperides', 'Hesperides', 'data', 'index.json'))
  } catch {
    return false
  }
})
if (realRoot) process.env.META_ATLAS_DIR = realRoot

const { AtlasRes } = await import(pathToFileURL(atlasFile).href)

/* ---------- 1. 降级：目录不存在 ---------- */
const bogus = new AtlasRes(path.join(pluginRoot, 'test', '.test-tmp', 'no-such-atlas'))
let threw = false
let entity = null
let icon = null
try {
  entity = bogus.entityOf('character', '阿贝多')
  icon = bogus.icon('character', '阿贝多')
} catch {
  threw = true
}
ok('Atlas 缺失时不抛错', !threw)
ok('Atlas 缺失时 entityOf 返回 null', entity === null)
ok('Atlas 缺失时 icon 返回 null', icon === null)

/* ---------- 1b. AliasRes：Atlas 别名门面的本插件适配层（2026-12-20） ---------- */
{
  const { AliasRes } = await import(pathToFileURL(path.join(libDir, 'model', 'AliasRes.js')).href)
  const absent = new AliasRes(path.join(pluginRoot, 'test', '.test-tmp', 'no-such-atlas-alias'))
  await absent.load()
  ok('Atlas 缺失：load() 返回 false 且 available() 为 false', absent.available() === false)
  const empty = absent.canonicalOf('芙芙')
  ok('Atlas 缺失：canonicalOf 返回空结构（不抛错，主功能降级为只认标准名）',
    empty && empty.hit === false && empty.canonical === '' && empty.origin === '')

  const tmpRoot = path.join(pluginRoot, 'test', '.test-tmp', 'alias-res-fixture')
  fs.rmSync(tmpRoot, { recursive: true, force: true })
  fs.mkdirSync(path.join(tmpRoot, 'modules'), { recursive: true })
  const aliasFile = path.join(tmpRoot, 'modules', 'aliasApi.js')
  fs.writeFileSync(aliasFile, [
    'export const calls = { canonical: 0, version: 0 }',
    'let version = 1',
    'export function getAliasVersion () { calls.version += 1; return version }',
    'export function bumpAliasVersion () { version += 1 }',
    'export function resolveCanonical (name, game, options = {}) {',
    '  calls.canonical += 1',
    "  if (game !== 'gi') throw Error('游戏必须为gi')",
    "  if (name === '异常') throw Error('失败回落')",
    "  if (name === '芙芙') return { key: name, canonical: '芙宁娜', type: options.type || 'character', origin: 'fixture' }",
    '  return { key: name, canonical: null, type: null, origin: null }',
    '}'
  ].join('\n'), 'utf8')
  const fixture = new AliasRes(tmpRoot)
  ok('Atlas 门面在场：load() 返回 true', await fixture.load() === true && fixture.available() === true)
  const aliasMod = await import(pathToFileURL(aliasFile).href)

  const first = fixture.canonicalOf('芙芙')
  ok('canonicalOf 透传 Atlas 的 resolveCanonical 结果',
    first.hit === true && first.canonical === '芙宁娜' && first.origin === 'fixture')
  ok('canonicalOf 传 gameId=gi 与 type=character',
    aliasMod.calls.canonical === 1)
  fixture.canonicalOf('芙芙')
  ok('同一名字第二次走本模块缓存（不再调 Atlas）', aliasMod.calls.canonical === 1)
  const miss = fixture.canonicalOf('夜兰')
  ok('未命中 → 空结构', miss.hit === false && miss.canonical === '' && aliasMod.calls.canonical === 2)
  aliasMod.bumpAliasVersion()
  fixture.canonicalOf('芙芙')
  ok('getAliasVersion() 变化后缓存整体失效（重新问 Atlas）', aliasMod.calls.canonical === 3)
  const broken = fixture.canonicalOf('异常')
  ok('Atlas 抛错被吞掉 → 空结构（不中断调用方）', broken.hit === false && broken.canonical === '')

  // 本地旧实现已移除：characters.json 不再带 alias[]（别名只来自 Atlas）
  const chars = JSON.parse(fs.readFileSync(path.join(pluginRoot, 'resources', 'data', 'characters.json'), 'utf8'))
  ok('characters.json 不再含 alias[] 字段', chars.length > 0 && chars.every(c => !('alias' in c)))
}

/* ---------- 2. 真实图鉴 ---------- */

if (!realRoot) {
  recordSkip('本机没有 Atlas 图鉴后端，真实图鉴断言未执行')
} else {
  const atlas = new AtlasRes(realRoot)
  const albedo = atlas.entityOf('character', '阿贝多')
  ok('读到角色记录', !!albedo && fs.existsSync(albedo.file))
  ok('星级 = 5', albedo?.star === 5)
  ok('元素 = geo', albedo?.element === 'geo')
  ok('武器类型 = sword', albedo?.weaponType === 'sword')
  ok('图标文件存在', !!albedo?.iconFile && fs.existsSync(albedo.iconFile))

  const icon = atlas.icon('character', '阿贝多')
  ok('icon 返回 file:// 绝对地址', !!icon && icon.rel.startsWith('file:///') && icon.source === 'atlas')
  ok('icon 地址指向真实文件', !!icon && fs.existsSync(new URL(icon.rel)))

  const weapon = atlas.entityOf('weapon', '阿莫斯之弓')
  ok('武器记录可读', !!weapon && weapon.weaponType === 'bow' && weapon.star === 5)

  ok('未知角色返回 null', atlas.entityOf('character', '并不存在的角色名') === null)

  // 新角色（2026 之后实装）：本地图鉴只有主图或 `_Card`，两种都要能取到
  const newbie = atlas.icon('character', '安娜丝塔夏')
  ok('新角色头像可解析（主图或 _Card 回退）', !!newbie && fs.existsSync(new URL(newbie.rel)))

  // 圣遗物套装：记录按套装 id 命名，套装名只在 affix 里 → 需要索引
  const relic = atlas.entityOf('artifact', '肇史之遗')
  ok('圣遗物套装可按名字索引', !!relic && fs.existsSync(relic.file))
  const relicIcon = atlas.icon('artifact', '肇史之遗')
  ok('圣遗物套装图标可解析', !!relicIcon && fs.existsSync(new URL(relicIcon.rel)))

  // 缓存：第二次读取必须是同一个对象（只读一次 JSON）
  const again = atlas.entityOf('character', '阿贝多')
  ok('实体查询有缓存', again === albedo)

  /* ---------- 2b. 批量解析别放大：索引只解析一次、图标走快路径、结果有缓存 ---------- */
  const readFile = fs.readFileSync
  let indexReads = 0
  let recordReads = 0
  fs.readFileSync = function (file, ...rest) {
    const p = String(file)
    if (p.endsWith('index.json')) indexReads += 1
    if (/records[\\/]gi[\\/].*[\\/](character|weapon)[\\/]/.test(p)) recordReads += 1
    return readFile.call(fs, file, ...rest)
  }
  try {
    const fresh = new AtlasRes(realRoot)
    for (const name of ['阿贝多', '神里绫华', '胡桃', '钟离', '夜兰', '温迪', '甘雨', '魈']) {
      fresh.icon('character', name)
    }
    ok('批量取图标只解析一次 data/index.json', indexReads === 1)
    ok('图标快路径不读角色记录（记录最大 277 KB）', recordReads === 0)
    const beforeEntity = recordReads
    fresh.entityOf('character', '阿贝多')
    ok('只有 entityOf 才读记录', recordReads === beforeEntity + 1)
    const a = fresh.icon('character', '胡桃')
    ok('图标结果有缓存（同一对象）', a === fresh.icon('character', '胡桃'))
    ok('图标缓存不随批量增长重复 stat', indexReads === 1)
  } finally {
    fs.readFileSync = readFile
  }

  /* ---------- 3. 攻略页接线 ---------- */
  // subViews → IconResolver 用的是模块级 `atlasRes`，构造时读环境变量，先指到真实图鉴
  process.env.META_ATLAS_DIR = realRoot
  const subViewsFile = path.join(libDir, 'modules', 'subViews.js')
  const { withIcons } = await import(pathToFileURL(subViewsFile).href)
  // 合成一个最小 view：一条带 `ref` 的行
  const view = {
    name: '阿贝多',
    sections: [{
      key: 'weapons',
      title: '武器推荐',
      rows: [{ label: '推荐', name: '推荐武器', items: [{ ref: 'weapon:阿莫斯之弓', text: '阿莫斯之弓' }] }]
    }]
  }
  // miao 在场时武器图标由 miao 先命中；这里只断言两种来源都不会拼错前缀
  const icons = withIcons(view, { character: '阿贝多' })
  const item = icons.sections[0].rows[0].items[0]
  if (item.iconSource === 'atlas') {
    ok('Atlas 图标标记 iconAbsolute', item.iconAbsolute === true)
    ok('Atlas 图标是 file:// 绝对地址', String(item.icon).startsWith('file:///'))
  } else {
    ok('miao 图标不带 iconAbsolute', !item.iconAbsolute)
  }

  // 圣遗物套装行 + 新角色配队：两者 miao 都可能没有，Atlas 必须补上
  const view2 = {
    name: '安娜丝塔夏',
    sections: [
      {
        key: 'artifacts',
        title: '圣遗物推荐',
        rows: [{ label: '推荐', name: '推荐套装', items: [{ ref: 'artifact:肇史之遗', text: '肇史之遗' }] }]
      },
      {
        key: 'teams',
        title: '配队',
        teams: [{ tag: '推荐', members: [{ name: '安娜丝塔夏', ref: 'character:安娜丝塔夏' }] }]
      }
    ]
  }
  const filled = withIcons(view2, { character: '安娜丝塔夏' })
  const setItem = filled.sections[0].rows[0].items[0]
  const teammate = filled.sections[1].teams[0].members[0]
  ok('圣遗物套装能拿到图标', !!setItem.icon)
  ok('新角色配队头像能拿到图标', !!teammate.icon)
  for (const [label, entry] of [['套装', setItem], ['头像', teammate]]) {
    if (entry.iconSource === 'atlas') {
      ok(`${label} Atlas 图标带 iconAbsolute`, entry.iconAbsolute === true && String(entry.icon).startsWith('file:///'))
    } else {
      ok(`${label} miao 图标不带 iconAbsolute`, !entry.iconAbsolute)
    }
  }
}

report()
