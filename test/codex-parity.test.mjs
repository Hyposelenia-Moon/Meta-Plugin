/**
 * 等价性套件（阶段 1.3b）：我们的视图模型 vs Atlas 的 codex 解析输出
 *
 * 两边的六模块逐字段对照。旧 Atlas 把面板备注当成普通属性行，
 * 仅在三条无标签属性后接一条备注时，按新版排版推导期望行。
 *
 * 用 META_LEGACY_ATLAS_DIR 指向迁出前的 Atlas 05f8558，META_ATLAS_DIR 可保留当前版。
 * 未指定时兼容旧的 META_ATLAS_DIR 和同级目录，缺少可选前置则跳过，跳过不等于通过。
 *
 * 对照方式：把两边都投影成同一组字段（title/kind/empty/rows[kind,mergedFrom,label,labelClass,items]/teams），
 * 忽略 Atlas 特有的 `badge`、`iconRef`、`image` 等展示附属字段，只比"信息"。
 */
import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { createChecks, dataDir, libDir, pluginRoot, readJson } from './_helper.mjs'

const { push, ok, report } = createChecks('等价性（vs Atlas codex 解析）')

const atlasDir = process.env.META_LEGACY_ATLAS_DIR || process.env.META_ATLAS_DIR || path.resolve(pluginRoot, '..', 'Atlas-Plugin')
const parseFile = path.join(atlasDir, 'model', 'codexIndex', 'parse.js')

function fail (message) {
  console.log(`✗ ${message}`)
  process.exit(1)
}

if (!fs.existsSync(parseFile)) {
  if (process.env.META_LEGACY_ATLAS_DIR) fail('META_LEGACY_ATLAS_DIR 缺少旧版攻略解析器，请使用 Atlas 05f8558')
  console.log('⏭ 跳过：缺少旧版攻略解析器，可设置 META_LEGACY_ATLAS_DIR 指向 Atlas 05f8558')
  process.exit(0)
}

const { parseGuideJson } = await import(pathToFileURL(parseFile).href).catch(error => {
  fail(`无法加载旧版攻略解析器：${error.message}`)
})
if (typeof parseGuideJson !== 'function') fail('旧版攻略解析器未导出 parseGuideJson，请使用 Atlas 05f8558')
const { buildCodexView } = await import(pathToFileURL(path.join(libDir, 'modules', 'subViews.js')).href)
const { listGuidePresets, selectGuidePreset } = await import(pathToFileURL(path.join(libDir, 'modules', 'guidePresets.js')).href)
const { CodexStore } = await import(pathToFileURL(path.join(libDir, 'model', 'CodexStore.js')).href)

const store = new CodexStore()
const giDir = path.join(dataDir, 'gi')

/** 投影成可比字段 */
function project (sections) {
  return (sections ?? []).map(section => ({
    title: section.title ?? '',
    kind: section.kind ?? null,
    empty: !!section.empty,
    rows: (section.rows ?? []).map(row => ({
      kind: row.kind ?? '',
      mergedFrom: row.mergedFrom ?? null,
      label: row.label ?? '',
      labelClass: row.labelClass ?? '',
      items: (row.items ?? []).map(item => ({
        text: item.text ?? '',
        note: item.note ?? '',
        ref: item.ref ?? '',
        sepAfter: item.sepAfter ?? '',
        sig: !!item.sig,
        sigAlt: !!item.sigAlt
      }))
    })),
    teams: (section.teams ?? []).map(team => ({
      tag: team.tag ?? '',
      tagClass: team.tagClass ?? '',
      text: team.text ?? '',
      members: (team.members ?? []).map(member => ({ name: member.name ?? '', note: member.note ?? '' }))
    }))
  }))
}

/** 只调整旧版期望值，避免新版退回四行、漏标备注或改变分隔符时仍能通过。 */
function projectLegacy (sections, panels) {
  const expected = project(sections)
  if (panels?.length !== 4 || panels[3].kind !== 'note' || !panels[3].text || panels[3].label) return expected
  if (!panels.slice(0, 3).every(row => !row.kind && !row.label && row.k && row.v != null)) return expected

  const panel = expected.find(section => section.kind === 'stats' && section.title === '面板')
  const rows = panel?.rows
  if (rows?.length !== 4) return expected
  if (rows.some(row => row.kind || row.mergedFrom !== null || row.label || row.labelClass ||
      row.items.length !== 1 || row.items[0].sepAfter)) return expected

  const items = rows.slice(0, 3).map((row, i) => ({ ...row.items[0], sepAfter: i < 2 ? '\u3000' : '' }))
  panel.rows = [{ ...rows[0], mergedFrom: 3, items }, { ...rows[3], kind: 'note' }]
  return expected
}

/** 找出两份投影的第一处差异（给可读定位） */
function firstDiff (a, b, trail = '') {
  if (JSON.stringify(a) === JSON.stringify(b)) return null
  if (Array.isArray(a) && Array.isArray(b)) {
    if (a.length !== b.length) return `${trail}: 长度 ${a.length} vs ${b.length}`
    for (let i = 0; i < a.length; i++) {
      const d = firstDiff(a[i], b[i], `${trail}[${i}]`)
      if (d) return d
    }
    return `${trail}: 数组不同`
  }
  if (a && b && typeof a === 'object' && typeof b === 'object') {
    const keys = new Set([...Object.keys(a), ...Object.keys(b)])
    for (const k of keys) {
      const d = firstDiff(a[k], b[k], `${trail}.${k}`)
      if (d) return d
    }
    return `${trail}: 对象不同`
  }
  return `${trail}: ${JSON.stringify(a)} vs ${JSON.stringify(b)}`
}

const characters = store.listCharacters()
ok('可对照角色数 ≥ 10', characters.length >= 10)

const diffs = []
let compared = 0
let expected = 0
for (const name of characters) {
  const data = readJson(path.join(giDir, `${name}.json`))
  // 旧 Atlas 只识别单份 v2 攻略。给双方传入同一份预设，不能默认挑第一份。
  const presets = listGuidePresets(data)
  if (!presets.length) diffs.push(`${name}: 没有可供对照的预设`)
  expected += presets.length
  for (const preset of presets) {
    const label = `${name}/${preset.name}`
    const guide = selectGuidePreset(data, preset)
    const ours = buildCodexView(guide, {
      signature: store.getSignature(name),
      weaponTags: store.getWeaponTags()
    })
    let theirs
    try {
      theirs = parseGuideJson(guide, { fileDir: giDir, fileName: name })
    } catch (error) {
      fail(`${label}：旧版攻略解析失败：${error.message}`)
    }
    if (!ours || !theirs) {
      diffs.push(`${label}: ${!ours ? 'Meta' : 'Atlas'} 未解析出攻略`)
      continue
    }
    compared++
    const diff = firstDiff(project(ours.sections), projectLegacy(theirs.sections, guide.v2.panels), label)
    if (diff) diffs.push(diff)
  }
}

ok(`${characters.length} 个角色的全部预设均已对照（${compared}/${expected}）`, compared === expected)

if (diffs.length) {
  console.log(`✗ 与 Atlas 不一致或缺失 ${diffs.length} 项，前 5 条`)
  for (const d of diffs.slice(0, 5)) console.log(`   - ${d}`)
}
push('六模块投影逐字段一致', diffs, [])

const bad = report()
process.exit(bad ? 1 : 0)
