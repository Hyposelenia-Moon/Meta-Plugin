/**
 * 测速脚本：DPS / 危战命令「从发消息到生成回复」的耗时（2026-12-20 实时云端改造配的）
 *
 * 用法：
 *   node scripts/measure-dps-latency.mjs                         # 本地 mock（默认夹具），不发网络
 *   node scripts/measure-dps-latency.mjs --teams <文件> --teams2 <文件>  # 指定夹具/缓存文件
 *   node scripts/measure-dps-latency.mjs --delay 200             # mock 额外模拟 200ms 云端延迟
 *   node scripts/measure-dps-latency.mjs --repeats 5
 *   node scripts/measure-dps-latency.mjs --live --config <config.yaml>   # 真实云端（需开启联网与代理）
 *
 * 测的是**命令 handler + 实时查询 + 文本回退生成**，不包含图片渲染（渲染依赖 bot 的 puppeteer）。
 * 本地 mock 用 `TeamStore.setFetcher` 注入夹具（数据量可用真实缓存文件）；`--live` 走默认 `fetchJson`。
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { performance } from 'node:perf_hooks'
import { fileURLToPath, pathToFileURL } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(here, '..')

/** 极简参数解析：--key value / --flag */
function parseArgs (argv) {
  const out = { _: [] }
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    if (!a.startsWith('--')) { out._.push(a); continue }
    const key = a.slice(2)
    const next = argv[i + 1]
    if (next !== undefined && !next.startsWith('--')) { out[key] = next; i++ }
    else out[key] = true
  }
  return out
}

const args = parseArgs(process.argv.slice(2))
const live = args.live === true
const repeats = Math.max(1, Number(args.repeats) || 3)
const delayMs = Math.max(0, Number(args.delay) || 0)

/** 默认夹具（仓库内） */
const defaultTeamsFile = path.join(root, 'test', 'fixtures', 'dps-cache-teams.json')
const defaultTeams2File = path.join(root, 'test', 'fixtures', 'dps-cache-teams2.json')
const teamsFile = path.resolve(String(args.teams || defaultTeamsFile))
const teams2File = path.resolve(String(args.teams2 || defaultTeams2File))

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'meta-latency-'))
const cfgFile = path.join(tmp, 'config.yaml')
const dataDir = path.join(tmp, 'data')
fs.mkdirSync(dataDir, { recursive: true })
if (live) {
  // 真实云端：用调用方给的配置；没给就尝试环境变量/插件配置
  if (args.config) process.env.META_CONFIG_FILE = path.resolve(String(args.config))
  else if (!process.env.META_CONFIG_FILE) {
    const pluginCfg = path.join(root, 'config', 'config.yaml')
    if (fs.existsSync(pluginCfg)) process.env.META_CONFIG_FILE = pluginCfg
  }
} else {
  // 本地 mock：不走网络（fetcher 注入）；关立绘下载避免补图干扰
  fs.writeFileSync(cfgFile, [
    'priority: 8000',
    'networkEnabled: false',
    'dpsAvatarEnabled: false',
    'dpsPageSize: 10'
  ].join('\n') + '\n', 'utf8')
  process.env.META_CONFIG_FILE = cfgFile
}
process.env.META_DATA_DIR = dataDir

globalThis.logger = { info () {}, warn () {}, error () {}, mark () {}, debug () {}, green: v => v, red: v => v }

const load = (rel) => import(pathToFileURL(path.join(root, 'lib', rel)).href)
const { setFetcher } = await load('model/TeamStore.js')

let teamsPayload = null
let teams2Payload = null
if (!live) {
  teamsPayload = JSON.parse(fs.readFileSync(teamsFile, 'utf8'))
  teams2Payload = JSON.parse(fs.readFileSync(teams2File, 'utf8'))
  setFetcher(async (urlPath) => {
    if (delayMs) await new Promise(resolve => setTimeout(resolve, delayMs))
    return urlPath.endsWith('/teams2') ? teams2Payload : teamsPayload
  })
}

/** 把 app 模块源码里的框架 import 和 respond/suggestLine 换掉，硬编码为可测的伪实现 */
async function loadApp (fileName) {
  const abs = path.join(root, 'lib', 'apps', fileName)
  let src = fs.readFileSync(abs, 'utf8')
  src = src.replace(/import plugin from ['"][^'"]+['"];?/, 'const plugin = class { constructor (cfg) { this.cfg = cfg } }')
  src = src.replace(
    /import \{ respond, suggestLine \} from ['"][^'"]+['"];?/,
    'const respond = async (e, tpl, data, fallback) => { const text = typeof fallback === \'function\' ? fallback() : fallback; e.__bench = { tpl, text, data }; return true }; const suggestLine = () => \'\''
  )
  src = src.replace(/(from\s+['"])(\.[^'"]+)(['"])/g, (_all, a, rel, b) =>
    a + pathToFileURL(path.resolve(path.dirname(abs), rel)).href + b)
  src = src.replace(/(import\(['"])(\.[^'"]+)(['"]\))/g, (_all, a, rel, b) =>
    a + pathToFileURL(path.resolve(path.dirname(abs), rel)).href + b)
  const mod = await import('data:text/javascript;base64,' + Buffer.from(src).toString('base64'))
  return Object.values(mod)[0]
}

const RankApp = await loadApp('rank.js')
const RaidTiersApp = await loadApp('raidTiers.js')
const rankApp = new RankApp()
const raidApp = new RaidTiersApp()

/** 构造事件桩（app 用到的字段只有 msg / reply / isMaster） */
function makeEvent (msg) {
  const replies = []
  return {
    msg,
    isMaster: false,
    replies,
    reply: async (text) => {
      replies.push(typeof text === 'string' ? text : `[${text?.type || '非文本'}消息段]`)
      return true
    }
  }
}

/** 跑一个 handler：成功走 respond 桩得到文本回退；失败时把 e.reply 的错误文案带出来 */
async function runHandler (app, method, msg) {
  const e = makeEvent(msg)
  await app[method](e)
  return e.__bench || { error: e.replies.join(' | ') || '无回复' }
}

const scenarios = [
  ['#DPS 胡桃 12金', () => runHandler(rankApp, 'handleRank', '#DPS 胡桃 12金')],
  ['#DPS 胡桃', () => runHandler(rankApp, 'handleRank', '#DPS 胡桃')],
  ['#DPS', () => runHandler(rankApp, 'handleRank', '#DPS')],
  ['#危战 7.1 n7', () => runHandler(raidApp, 'handleRaidTiers', '#危战 7.1 n7')]
]

/** 极简数据直接走 TeamStore 拉取，测纯拉取+归一时间 */
async function timeFetch (need) {
  const TS = await load('model/TeamStore.js')
  const t0 = performance.now()
  const r = await TS.ensureFresh({ need })
  return { ms: performance.now() - t0, ok: r.ok, error: r.error }
}

const sizeInfo = !live
  ? `mock 夹具 teams=${teamsPayload.length} 条/${(fs.statSync(teamsFile).size / 1024).toFixed(0)}KB · teams2=${teams2Payload.length} 条/${(fs.statSync(teams2File).size / 1024).toFixed(0)}KB` +
    (delayMs ? ` · 模拟云端延迟 ${delayMs}ms` : ' · 模拟云端延迟 0ms')
  : 'live（真实云端，读取配置 + 代理）'

console.log(`模式：${sizeInfo}；每项重复 ${repeats} 次（含 1 次预热）`)

if (live) {
  const config = await (async () => {
    try { return await load('components/config.js') } catch { return null }
  })()
  const enabled = config ? (() => { try { return config.isQueryNetworkEnabled() } catch { return false } })() : false
  console.log(`联网开关：${enabled ? '已开启' : '未开启（将直接报错）'}`)
}

const out = []
for (const [name, fn] of scenarios) {
  await fn()
  const times = []
  let sample = null
  for (let i = 0; i < repeats; i++) {
    const t0 = performance.now()
    sample = await fn()
    times.push(performance.now() - t0)
  }
  const avg = times.reduce((a, b) => a + b, 0) / times.length
  out.push({ name, avg, min: Math.min(...times), max: Math.max(...times), sample })
}

console.log('\n=== 命令耗时（handler + 实时查询 + 文本回退生成；不含出图）===')
for (const row of out) {
  const ok = row.sample?.tpl ? `回复文本 ${String(row.sample.text || '').length} 字符` : `失败：${row.sample?.error || '无回复'}`
  console.log(`${row.name.padEnd(16)} avg ${row.avg.toFixed(1)}ms  min ${row.min.toFixed(1)}ms  max ${row.max.toFixed(1)}ms  (${ok})`)
}

const fetchTeams = await timeFetch('teams')
const fetchTeams2 = await timeFetch('teams2')
console.log('\n=== 纯拉取（ensureFresh）===')
console.log(`teams  ${fetchTeams.ms.toFixed(1)}ms  ok=${fetchTeams.ok}${fetchTeams.error ? `  错误：${fetchTeams.error}` : ''}`)
console.log(`teams2 ${fetchTeams2.ms.toFixed(1)}ms  ok=${fetchTeams2.ok}${fetchTeams2.error ? `  错误：${fetchTeams2.error}` : ''}`)

if (!live) setFetcher(null)
try { fs.rmSync(tmp, { recursive: true, force: true }) } catch { /* 忽略清理失败 */ }
