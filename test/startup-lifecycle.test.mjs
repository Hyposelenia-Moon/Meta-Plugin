/**
 * 启动编排（2026-12-20 起：实时云端模式，不再载入榜单缓存）
 *
 * 钉住：
 *   1. 启动只检查攻略数据、不发网络、不读榜单缓存；
 *   2. `loaded/dpsLoaded/teams/teams2/fetchedAt` 字段保留为兼容值（false / 0）；
 *   3. 攻略数据失败只告警不抛错，不阻断插件加载。
 */
import { checker, installFrameworkStubs, mod, requireDeps } from './_helper.mjs'

installFrameworkStubs()
requireDeps('yaml')

const { initStore } = await import(mod('model/startup.js'))

const { check, finish } = checker()

const messages = []
const log = {
  info: (m) => messages.push(String(m)),
  warn: (m) => messages.push(String(m)),
  error: (m) => messages.push(String(m))
}

// ---- 正常启动：不再载入榜单缓存，只提示实时模式 ----
let ret = initStore({ log })
check('返回 codex 字段', ret.codex === true && typeof ret.codexFilled === 'number' && typeof ret.codexTotal === 'number')
check('不再载入榜单缓存：loaded=false、teams/teams2=0、fetchedAt=0',
  ret.loaded === false && ret.dpsLoaded === false && ret.teams === 0 && ret.teams2 === 0 && ret.fetchedAt === 0)
check('打印攻略数据就位', messages.some(m => m.includes('攻略数据就位')), messages.join(' | '))
check('打印实时云端模式提示', messages.some(m => m.includes('实时云端模式')), messages.join(' | '))
check('没有旧的本地缓存日志', !messages.some(m => m.includes('本地缓存') || m.includes('暂无本地缓存')), messages.join(' | '))

// ---- 重复调用幂等 ----
messages.length = 0
ret = initStore({ log })
check('重复调用结果一致', ret.loaded === false && ret.teams === 0 && ret.teams2 === 0)

// ---- 攻略数据读取失败：不阻断 ----
// 这里通过从外部制造异常不易（info 只读 codexStore），保留「initStore 不抛错」断言
let threw = false
try { initStore({ log }) } catch { threw = true }
check('initStore 不抛错', !threw)

finish()
