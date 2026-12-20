/**
 * 榜单数据仓库（2026-12-20 起：实时云端，无本地缓存）
 *
 * 钉住：
 *   1. 字段归一化（站点原始记录 → 本插件记录）；
 *   2. 每次 ensureFresh 都真实拉取（只拉需要的那一个接口），不做 TTL 判断、不写盘；
 *   3. 并发拉取共享 inflight（不是缓存）；拉取失败返回 ok:false 且不抛错；
 *   4. 旧的本地缓存接口（loadFromDisk / isStale / cacheInfo）已移除。
 */
import fs from 'node:fs'
import path from 'node:path'
import { checker, installFrameworkStubs, loadFixture, mod, requireDeps, tempDataDir } from './_helper.mjs'

installFrameworkStubs()
requireDeps('yaml')

// 环境变量必须在 import 之前设置：TeamStore / config 在模块加载时读取
const dataDir = tempDataDir('team-store-data')
const cfgDir = tempDataDir('team-store-config')
process.env.META_DATA_DIR = dataDir
process.env.META_CONFIG_FILE = path.join(cfgDir, 'config.yaml')

const TS = await import(mod('model/TeamStore.js'))
const {
  normalizeTeams,
  normalizeTeams2,
  ensureFresh,
  refresh,
  getSnapshot,
  getCounts,
  dataInfo,
  resetStore,
  setFetcher,
  dataDir: storeDataDir
} = TS

const { check, finish } = checker()

check('数据目录可用环境变量重定向（供 AvatarStore 用）', storeDataDir === path.resolve(dataDir), storeDataDir)

// ---- 归一化 ----
const raw = loadFixture('teams.sample.json')
const teams = normalizeTeams(raw)
check('保留全部合法记录', teams.length === raw.length)
check('剔除无成员/无 members 的记录', normalizeTeams([{ id: 'x', members: null }, { id: 'y', members: [] }]).length === 0)
check('video_url 归一为 video', teams[0].video.startsWith('https://'))
check('tags 恒为数组', teams.every(t => Array.isArray(t.tags)))
check('数字字段为数字', teams.every(t => typeof t.damage === 'number' && typeof t.cost === 'number'))
check('confirm 缺省视为已审核', normalizeTeams([{ id: 'z', members: [{ charId: '胡桃' }] }])[0].confirm === true)
check('confirm:false 保留', teams.find(t => t.id === 't-005').confirm === false)
check('非数组输入抛错', (() => {
  try {
    normalizeTeams({})
    return false
  } catch {
    return true
  }
})())

const raids = normalizeTeams2(loadFixture('teams2.sample.json'))
check('危战记录归一含 ver/boss/speed', raids.every(t => typeof t.ver === 'string' && typeof t.boss === 'number' && typeof t.speed === 'number'))
check('危战非数组输入抛错', (() => {
  try {
    normalizeTeams2('nope')
    return false
  } catch {
    return true
  }
})())

// ---- 实时拉取（注入 mock fetcher，不走网络、不落盘） ----
const rawRaids = loadFixture('teams2.sample.json')
const calls = []
setFetcher(async (urlPath) => {
  calls.push(urlPath)
  return urlPath.endsWith('/teams2') ? rawRaids : raw
})

resetStore()
check('resetStore 后快照为空', getSnapshot().teams.length === 0 && getSnapshot().teams2.length === 0)
check('resetStore 后 fetchedAt 为 0', dataInfo().fetchedAt === 0)

let fresh = await ensureFresh({ need: 'teams' })
check('ensureFresh(teams) 成功且 refreshed=true', fresh.ok === true && fresh.refreshed === true)
check('只请求了 /api/teams', calls.length === 1 && calls[0].endsWith('/api/teams'), calls.join(','))
check('快照拿到归一化后的 teams', getSnapshot().teams.length === teams.length)
check('未请求 teams2 时快照 teams2 仍为空', getSnapshot().teams2.length === 0)
check('getCounts 与快照一致', getCounts().teams === teams.length && getCounts().teams2 === 0)

const info = dataInfo()
check('dataInfo 有拉取时间与来源', info.fetchedAt > 0 && info.ageMs >= 0 && info.source.includes('mhydps.cn'))

const second = await ensureFresh({ need: 'teams' })
check('第二次查询仍会重新拉取（没有 TTL 缓存）', second.ok === true && calls.length === 2, `调用 ${calls.length} 次`)

fresh = await ensureFresh({ need: 'teams2' })
check('ensureFresh(teams2) 只请求 /api/teams2',
  fresh.ok === true && calls.length === 3 && calls[2].endsWith('/api/teams2'), calls.join(','))
check('危战快照已更新', getSnapshot().teams2.length === raids.length)

// ---- 手动刷新：同时实时拉两份 ----
calls.length = 0
const both = await refresh()
check('refresh 返回两份条数与耗时', both.ok === true && both.counts?.teams === raw.length && both.counts?.teams2 === rawRaids.length && typeof both.ms === 'number')
check('refresh 同时请求了两个接口',
  calls.includes('/api/teams') && calls.includes('/api/teams2'), calls.join(','))

// ---- 无落盘（旧本地缓存已移除） ----
check('数据目录里不写 teams.json / teams2.json / meta.json',
  !fs.existsSync(path.join(dataDir, 'teams.json')) &&
  !fs.existsSync(path.join(dataDir, 'teams2.json')) &&
  !fs.existsSync(path.join(dataDir, 'meta.json')))
check('旧的本地缓存接口已移除（loadFromDisk / isStale / cacheInfo）',
  typeof TS.loadFromDisk === 'undefined' && typeof TS.isStale === 'undefined' && typeof TS.cacheInfo === 'undefined')

// ---- 失败分支：直接报错，不返回旧数据 ----
setFetcher(async () => { throw new Error('模拟网络故障') })
resetStore()
const failed = await ensureFresh({ need: 'teams' })
check('拉取失败返回 ok:false 与错误原因', failed.ok === false && failed.error.includes('模拟网络故障'))
check('失败时不抛错、快照为空', getSnapshot().teams.length === 0)
const failedRefresh = await refresh()
check('refresh 失败同样返回 ok:false', failedRefresh.ok === false && failedRefresh.error.includes('模拟网络故障'))

// ---- 空列表视为异常 ----
setFetcher(async () => [])
resetStore()
const emptyTeams = await ensureFresh({ need: 'teams' })
check('空 teams 列表 → 明确报错', emptyTeams.ok === false && emptyTeams.error.includes('空列表'))

// ---- 并发共享 inflight（不是缓存：结束后下一次仍会重新请求） ----
let fetchCount = 0
setFetcher(async (urlPath) => {
  fetchCount += 1
  await new Promise(resolve => setTimeout(resolve, 20))
  return urlPath.endsWith('/teams2') ? rawRaids : raw
})
resetStore()
const [a, b] = await Promise.all([ensureFresh({ need: 'teams' }), ensureFresh({ need: 'teams' })])
check('并发两次只发一个请求（inflight 共享）', a.ok === true && b.ok === true && fetchCount === 1, `实际 ${fetchCount}`)
await ensureFresh({ need: 'teams' })
check('inflight 结束后的新查询仍重新请求', fetchCount === 2, `实际 ${fetchCount}`)

resetStore()
check('resetStore 清空内存快照', getSnapshot().teams.length === 0 && getSnapshot().teams2.length === 0)
setFetcher(null)

finish()
