/**
 * 索引重建的数据来源（scripts/build-index.mjs）
 *
 * 背景：Atlas 已把采集引擎换成 Hesperides，旧的 nanoka-atlas-backend 被归档、
 * 本脚本也已移除对它的兼容（2026-12-06 用户确认「旧引擎不再兼容」）。本套件钉住：
 *   1. Hesperides 产物（data/index.json + data/records/gi/<源>/artifact/*.json）被优先读取
 *   2. 只有旧后端 data/map.json 的目录不再被当成后端
 *   3. 都没有时回落仓库内索引快照（data/_index.json 的 authoritative），离线也能重建
 *
 * 全部用临时目录造夹具，不读真实 Atlas 安装。
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createChecks } from './_helper.mjs'
import { buildIndex } from '../scripts/build-index.mjs'

const { push, ok, report } = createChecks('索引来源（Hesperides / 快照兜底）')

const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'meta-index-'))
const writeJson = (file, data) => {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, JSON.stringify(data, null, 2))
}

try {
  /* ---------- 1. Hesperides 产物 ---------- */
  const hes = path.join(tmpRoot, 'hesperides')
  writeJson(path.join(hes, 'data', 'index.json'), {
    games: {
      gi: {
        sources: {
          nanoka: {
            pages: {
              weapon: { key: 'weapon', entries: { 11501: { name: '测试剑甲' }, 11502: { name: '测试弓乙' } } },
              character: { key: 'character', entries: { 10000001: { name: '测试角色甲', rarity: '五星' } } },
              artifact: { key: 'artifact', entries: { 10001: { name: '10001' } } }
            }
          },
          alioth: {
            pages: {
              weapon: { key: 'weapon', entries: { 99999: { name: '测试剑甲' } } }
            }
          }
        }
      }
    }
  })
  writeJson(path.join(hes, 'data', 'records', 'gi', 'nanoka', 'artifact', '10001.json'), {
    content: { list: { set: { 1: { name: { zh: '测试套装丙' } }, 2: { name: { zh: '测试套装丁' } } } } }
  })

  const h = buildIndex({ backend: hes, outFile: null })
  push('Hesperides：识别为 hesperides 来源', h.source, 'hesperides')
  push('Hesperides：武器名去重并按拼音排序', h.index.authoritative.weapons, ['测试弓乙', '测试剑甲'])
  ok('Hesperides：角色名并入 data/gi 文件名', h.index.authoritative.characters.includes('测试角色甲'))
  push('Hesperides：圣遗物套装名来自 records 里的 content.list.set', h.index.authoritative.artifacts, ['测试套装丙', '测试套装丁'])
  push('Hesperides：artifactFiles 计数', h.artifactFiles, 1)
  ok('Hesperides：没有对应页面的名字不会凭空空进入权威清单', !h.index.authoritative.weapons.includes('测试弓甲'))

  /* ---------- 2. 只有旧后端 data/map.json 的目录不再被认作后端 ---------- */
  const legacy = path.join(tmpRoot, 'legacy')
  writeJson(path.join(legacy, 'data', 'map.json'), {
    games: { gi: { locales: { zh: { pages: {
      weapon: { records: { 1: { name: '旧剑' } } },
      character: { records: { 1: { name: '旧角色', rarity: '四星', id: '10000002', path: 'x' } } }
    } } } } }
  })
  writeJson(path.join(legacy, 'data', 'items', '简体中文', '原神', '圣遗物', '套装A', '10001.json'), {
    content: { list: { set: { 1: { name: { zh: '旧套装' } } } } }
  })

  let legacyMsg = ''
  try {
    buildIndex({ backend: legacy, snapshot: path.join(tmpRoot, 'missing.json'), outFile: null })
  } catch (err) {
    legacyMsg = String(err?.message ?? err)
  }
  ok('旧后端目录（只有 data/map.json）不再被认作后端', legacyMsg.includes('找不到图鉴后端'))
  ok('旧后端相关的名字没有被读进来', !legacyMsg.includes('旧剑') && !legacyMsg.includes('旧套装'))

  /* ---------- 3. 两者都没有 → 回落索引快照 ---------- */
  const snapFile = path.join(tmpRoot, 'snapshot.json')
  writeJson(snapFile, {
    generatedAt: '2026-12-06T00:00:00.000Z',
    weapons: ['快照剑'],
    characters: ['快照角色'],
    artifacts: ['快照套装'],
    authoritative: { weapons: ['快照剑'], characters: ['快照角色'], artifacts: ['快照套装'] },
    localOnly: { weapons: [], characters: [], artifacts: [] }
  })
  const s = buildIndex({ backend: path.join(tmpRoot, 'not-installed'), snapshot: snapFile, outFile: null })
  push('快照兜底：source = snapshot', s.source, 'snapshot')
  push('快照兜底：可用时优先用 authoritative', s.index.authoritative.weapons, ['快照剑'])
  ok('快照兜底：角色清单仍并入 data/gi 文件名', s.index.authoritative.characters.includes('快照角色'))
  push('快照兜底：artifactFiles 为 0（没有读任何文件）', s.artifactFiles, 0)

  /* ---------- 4. 快照里只有合并清单（没有 authoritative）时也认 ---------- */
  const flatFile = path.join(tmpRoot, 'flat.json')
  writeJson(flatFile, { weapons: ['扁平剑'], characters: [], artifacts: [] })
  const f = buildIndex({ backend: path.join(tmpRoot, 'not-installed'), snapshot: flatFile, outFile: null })
  push('快照兜底：没有 authoritative 时退化为顶层数组', f.index.authoritative.weapons, ['扁平剑'])

  /* ---------- 5. 后端与快照都没有 → 明确报错 ---------- */
  let msg = ''
  try {
    buildIndex({ backend: path.join(tmpRoot, 'not-installed'), snapshot: path.join(tmpRoot, 'missing.json'), outFile: null })
  } catch (err) {
    msg = String(err?.message ?? err)
  }
  ok('全都找不到时抛错并提示 #图鉴初始化', msg.includes('找不到图鉴后端') && msg.includes('图鉴初始化'))
  ok('报错只列 Hesperides 候选、不再提旧后端', msg.includes('Hesperides') && !msg.includes('nanoka-atlas-backend'))

  /* ---------- 6. Hesperides 有 index.json 但没有 artifact records → 不抛错 ---------- */
  const bare = path.join(tmpRoot, 'bare')
  writeJson(path.join(bare, 'data', 'index.json'), { games: { gi: { sources: { nanoka: { pages: {} } } } } })
  const b = buildIndex({ backend: bare, outFile: null })
  push('Hesperides：没有 artifact records 时套装清单为空', b.artifactFiles, 0)
  ok('Hesperides：没有 artifact records 时套装清单为空（权威）', b.index.authoritative.artifacts.length === 0)
} finally {
  fs.rmSync(tmpRoot, { recursive: true, force: true })
}

report()