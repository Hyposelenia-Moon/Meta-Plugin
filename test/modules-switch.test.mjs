/**
 * 模块开关（功能层，2026-10-15）—— **行为层**
 *
 * 结构（两层正交，见 `AGENTS.md` 硬约束 8）：
 *   - `modules.<key>`（本套件）：功能是否可用 —— 关闭时命令不响应
 *   - `networkEnabled`：业务查询是否允许远程访问/刷新（阿修定义的那层）
 *
 * 关闭行为（用户 2026-10-15 定）：
 *   - 非接管类：回一条统一文本并消费消息（命名空间稳定）
 *   - 接管类（攻略 / 帮助）：`accept` 不认领 + handler 返回 `false`（框架语义 = 放行给后续规则）
 */
import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { createChecks, libDir, pluginRoot, readText } from './_helper.mjs'

const { ok, report } = createChecks('模块开关（功能层）')

const load = async (rel) => await import(pathToFileURL(path.join(libDir, ...rel.split('/'))).href)
const C = await load('components/config.js')
const { moduleGateReply, moduleOff } = await load('modules/moduleGate.js')

// ---------- ① 键表与默认值 ----------
{
  /*
   * 2026-10-17：阿卡莎全部功能移除 —— 模块键由 10 个减为 9 个（`build` 练度榜随之删除）。
   * 2026-11-29：队伍伤害模拟移除 —— 减为 8 个。
   * 2026-12-15：`teamDamage` 以「只回计算站链接」回归 —— 回到 9 个。
   */
  ok('模块键 9 个且含全部命令模块',
    C.MODULE_KEYS.length === 9 &&
    ['codex', 'help', 'rank', 'raidTiers', 'teamDamage', 'grade', 'video', 'status', 'admin']
      .every(k => C.MODULE_KEYS.includes(k)))
  ok('已删除的模块键不再出现（build / akashaBuild）',
    !C.MODULE_KEYS.includes('build') && !C.MODULE_KEYS.includes('akashaBuild') &&
    C.MODULE_LABELS.build === undefined && C.MODULE_LABELS.akashaBuild === undefined)
  ok('默认：全部开启', C.MODULE_KEYS.every(k => C.defaultModules[k] === true))
  ok('每个模块都有中文名', C.MODULE_KEYS.every(k => typeof C.MODULE_LABELS[k] === 'string' && C.MODULE_LABELS[k].length > 0))
  ok('普通群友只看模块名，主人能定位设置',
    !C.moduleOffText('video').includes('modules.') && C.moduleOffText('video', true).includes('modules.video') && C.moduleOffText('video').includes(C.MODULE_LABELS.video))
}

// ---------- ② 关闭判定来自配置文件（含部分覆盖） ----------
{
  const tmp = path.join(pluginRoot, 'test', '.test-tmp', 'module-switch')
  fs.rmSync(tmp, { recursive: true, force: true })
  fs.mkdirSync(tmp, { recursive: true })
  const file = path.join(tmp, 'config.yaml')
  const old = process.env.META_CONFIG_FILE
  process.env.META_CONFIG_FILE = file

  try {
    fs.writeFileSync(file, 'modules:\n  grade: false\n', 'utf8')
    ok('② 只写一个模块也能生效（深合并）', C.isModuleEnabled('grade') === false)
    ok('② 未写的模块仍走默认（rank 开启）', C.isModuleEnabled('rank') === true)
    ok('② 未写的模块按默认开启（video 开启）', C.isModuleEnabled('video') === true)

    fs.writeFileSync(file, 'modules:\n  video: false\n', 'utf8')
    ok('② 显式关闭 video 生效', C.isModuleEnabled('video') === false)
    ok('② disabledModules 列出被关闭的模块', C.disabledModules().join(',') === 'video')
    ok('② 歧义值按"未显式 false 即开启"处理', (() => {
      fs.writeFileSync(file, 'modules:\n  admin: null\n', 'utf8')
      return C.isModuleEnabled('admin') === true
    })())
  } finally {
    if (old === undefined) delete process.env.META_CONFIG_FILE
    else process.env.META_CONFIG_FILE = old
    fs.rmSync(tmp, { recursive: true, force: true })
  }
}

// ---------- ③ 查询联网层与功能层正交 ----------
{
  const tmp = path.join(pluginRoot, 'test', '.test-tmp', 'module-switch-net')
  fs.rmSync(tmp, { recursive: true, force: true })
  fs.mkdirSync(tmp, { recursive: true })
  const file = path.join(tmp, 'config.yaml')
  const old = process.env.META_CONFIG_FILE
  process.env.META_CONFIG_FILE = file
  try {
    fs.writeFileSync(file, 'modules:\n  rank: false\nnetworkEnabled: false\n', 'utf8')
    ok('③ 模块关 + 联网关：两个判定互不影响',
      C.isModuleEnabled('rank') === false && C.isQueryNetworkEnabled() === false && C.isModuleEnabled('raidTiers') === true)
    fs.writeFileSync(file, 'modules:\n  rank: true\nnetworkEnabled: true\n', 'utf8')
    ok('③ 模块开 + 联网开', C.isModuleEnabled('rank') === true && C.isQueryNetworkEnabled() === true)
    ok('③ 离线文案说明需开启联网，不暴露设置键',
      C.QUERY_NETWORK_OFF_HINT.includes('未开启联网查询') && !C.QUERY_NETWORK_OFF_HINT.includes('networkEnabled'))
  } finally {
    if (old === undefined) delete process.env.META_CONFIG_FILE
    else process.env.META_CONFIG_FILE = old
    fs.rmSync(tmp, { recursive: true, force: true })
  }
}

// ---------- ④ 非接管类闸门真的会回文本并消费消息 ----------
{
  const tmp = path.join(pluginRoot, 'test', '.test-tmp', 'module-switch-gate')
  fs.rmSync(tmp, { recursive: true, force: true })
  fs.mkdirSync(tmp, { recursive: true })
  const file = path.join(tmp, 'config.yaml')
  const old = process.env.META_CONFIG_FILE
  process.env.META_CONFIG_FILE = file
  try {
    const replies = []
    const e = { reply: async (msg) => { replies.push(String(msg)); return true } }

    fs.writeFileSync(file, 'modules:\n  grade: false\n', 'utf8')
    ok('④ 模块被关闭 → 闸门拦截', (await moduleGateReply('grade', e)) === true)
    ok('④ 普通用户的练度提示隐藏设置键', replies.length === 1 && replies[0].includes('练度') && !replies[0].includes('modules.'))

    replies.length = 0
    fs.writeFileSync(file, 'modules:\n  grade: true\n', 'utf8')
    ok('④ 模块开启 → 闸门放行（不回复）', (await moduleGateReply('grade', e)) === false && replies.length === 0)

    ok('④ 接管类用纯判定 moduleOff()', moduleOff('codex') === false && moduleOff('video') === false)
  } finally {
    if (old === undefined) delete process.env.META_CONFIG_FILE
    else process.env.META_CONFIG_FILE = old
    fs.rmSync(tmp, { recursive: true, force: true })
  }
}

// ---------- ⑤ 接线：app 都接上了；接管类 accept 也认开关 ----------
{
  const files = fs.readdirSync(path.join(pluginRoot, 'src', 'apps')).filter(f => f.endsWith('.ts'))
  const gateCallers = files.filter(f => readText(path.join(pluginRoot, 'src', 'apps', f)).includes('moduleGateReply('))
  ok('⑤ 非接管类 6 个 app 都接了闸门（build 随阿卡莎；teamDamage 2026-12-15 回归后同样接闸门）', gateCallers.length === 6, gateCallers.join(','))
  /*
   * 2026-10-15 用户定：视频名次改成后缀式、原 `#视频` / `#危战视频` 前缀式废除（video app 已删除），
   * 于是「榜单视频」模块开关的拦截点搬到榜单/危战两个 app 的后缀分发处
   * （榜单 1 处、危战 2 处 —— `raidTiers` 主规则与"请选档"兜底各一处）。
   */
  ok('⑤ 后缀式视频名次都接了 video 开关',
    (readText(path.join(pluginRoot, 'src', 'apps', 'rank.ts')).match(/moduleGateReply\('video'/g) || []).length === 1 &&
    (readText(path.join(pluginRoot, 'src', 'apps', 'raidTiers.ts')).match(/moduleGateReply\('video'/g) || []).length === 2)

  const codex = readText(path.join(pluginRoot, 'src', 'apps', 'codex.ts'))
  const help = readText(path.join(pluginRoot, 'src', 'apps', 'help.ts'))
  ok('⑤ 攻略 accept 认开关', /accept[\s\S]{0,200}moduleOff\('codex'\)/.test(codex))
  ok('⑤ 攻略两个 handler 都放行', (codex.match(/moduleOff\('codex'\)/g) || []).length === 3)
  ok('⑤ 帮助 accept + handler 放行', (help.match(/moduleOff\('help'\)/g) || []).length === 2)
}

const bad = report()
process.exit(bad ? 1 : 0)
