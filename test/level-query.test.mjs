/**
 * `#练度查询` 接线套件（v3 P2）
 *
 * 覆盖：路由（新入口命中、已移除的 `#练度榜` 不再被认领）· 配置项（权重/档位/阈值，含覆盖与回落）
 * · miao 薄桥（开发工作区无 miao → 必须给出可读的失败原因，而不是抛异常）· app 与模板接线。
 */
import fs from 'node:fs'
import path from 'node:path'
import { mock } from 'node:test'
import { pathToFileURL } from 'node:url'
import { createChecks, ensureTmp, libDir, pluginRoot, readText } from './_helper.mjs'

const { push, ok, report } = createChecks('#练度查询（v3 P2）')

// ⚠ `ensureTmp()` 忽略参数（所有套件共用 test/.test-tmp）→ 数据与配置都放进自己的子目录
const base = path.join(ensureTmp(), 'level-query')
fs.rmSync(base, { recursive: true, force: true })
fs.mkdirSync(base, { recursive: true })
process.env.META_DATA_DIR = path.join(base, 'data')
process.env.META_CONFIG_FILE = path.join(base, 'config.yaml')
fs.mkdirSync(process.env.META_DATA_DIR, { recursive: true })

const C = await import(pathToFileURL(path.join(libDir, 'components', 'constants.js')).href)
const CFG = await import(pathToFileURL(path.join(libDir, 'components', 'config.js')).href)

// ---------- 1. 路由 ----------
{
  ok('`#练度查询 胡桃` 命中新入口', C.matchCommand('#练度查询 胡桃')?.key === 'grade')
  ok('参数进捕获组', C.matchCommand('#练度查询 胡桃')?.match[1] === '胡桃')
  // 2026-10-15 用户定：UID 形态属遗留问题，已移除（路由仍命中，由 app 层给改用提示）
  ok('带 UID 仍能命中规则（由 app 层拒绝并提示）',
    C.matchCommand('#练度查询 胡桃 100000000')?.key === 'grade')
  ok('app 明确拒绝 UID 形态（只接角色名）', (() => {
    const src = readText(path.join(pluginRoot, 'src', 'apps', 'grade.ts'))
    return /\^\\d\{9\}\$/.test(src) && src.includes('不写 UID')
  })())
  const legacy = ['#DPS', '#meta状态', '#危战']
  push('旧 `#DPS…` 命令不被新入口吞掉', legacy.filter(t => C.matchCommand(t)?.key === 'grade'), [])
  // 2026-10-17：阿卡莎功能移除，`#练度榜` 不再被任何入口认领
  push('已移除的 `#练度榜` 不再命中任何入口', ['#练度榜 胡桃', '#练度榜'].filter(t => C.matchCommand(t) !== null), [])
  ok('COMMANDS 登记了 grade', C.COMMANDS.some(c => c.rules.includes('grade')))
}

// ---------- 2. 配置项 ----------
{
  fs.writeFileSync(process.env.META_CONFIG_FILE, [
    'networkEnabled: false',
    'gradePanelTiers: "big:0.95,normal:0.5,small:0.2"'
  ].join('\n') + '\n', 'utf8')

  const t = CFG.getGradePanelTiers()
  ok('面板档阈值读到了覆盖值', t.big === 0.95 && t.normal === 0.5 && t.small === 0.2, JSON.stringify(t))
  // 2026-11-29：评分权重与九档阈值改为写死，两个旧配置键已从 MetaConfig 移除
  ok('评分权重与九档阈值配置项已移除',
    !('gradeWeights' in CFG.defaultConfig) && !('gradeRankThresholds' in CFG.defaultConfig))
  ok('默认配置仍保留面板三档', typeof CFG.defaultConfig.gradePanelTiers === 'string')

  // 非法配置回落
  fs.writeFileSync(process.env.META_CONFIG_FILE, 'gradePanelTiers: "big:9"\n', 'utf8')
  const t2 = CFG.getGradePanelTiers()
  ok('越界面板阈值回落默认', t2.big === 0.9, JSON.stringify(t2))
}

// ---------- 3. miao 薄桥：隔离宿主安装，真实调用面板读取、来源展示和文字回退 ----------
{
  const MP = await import(pathToFileURL(path.join(libDir, 'model', 'MiaoProfile.js')).href)
  const event = { msg: '#练度查询 胡桃', reply: async () => {} }
  // 环境变量留空仍会扫描 bot 的 plugins 目录。只在缺依赖用例中隐藏模型入口。
  const exists = fs.existsSync
  const hidden = mock.method(fs, 'existsSync', file => !String(file).endsWith(path.join('models', 'index.js')) && exists(file))
  try {
    const r = await MP.readProfile(event, '胡桃')
    ok('无 miao 时返回 ok:false', r.ok === false)
    ok('失败原因说明用户下一步且无内部错误', /请联系机器人主人/.test(r.error) && !/Error:|miao|plugins|config\//i.test(r.error))
  } finally {
    hidden.mock.restore()
  }

  const broken = path.join(base, 'broken')
  fs.mkdirSync(path.join(broken, 'models'), { recursive: true })
  fs.mkdirSync(path.join(broken, 'apps', 'profile'), { recursive: true })
  fs.writeFileSync(path.join(broken, 'models', 'index.js'), 'throw new Error("模拟导入失败")')
  process.env.META_MIAO_PLUGIN = broken
  const unavailable = await MP.readProfile({ uid: '100000001' }, '胡桃')
  ok('面板模型导入失败只提示稍后重试', !unavailable.ok && unavailable.error === '面板服务暂不可用，请稍后再试')

  process.env.META_MIAO_PLUGIN = path.join(pluginRoot, 'test', 'fixtures', 'miao')
  const unbound = await MP.readProfile(event, '胡桃')
  ok('未绑定时提示扫码登录，不限制会话', !unbound.ok && !unbound.prompted && unbound.error.includes('#扫码登录') && !unbound.error.includes('私聊'))
  const prompted = await MP.readProfile({ ...event, prompted: true }, '胡桃')
  ok('已由绑定服务提示时不重复回复', !prompted.ok && prompted.prompted === true)
  const resolved = await MP.resolveUid({ msg: '#练度查询 胡桃 100000001', boundUid: 100000002 })
  push('忽略消息里的 UID，使用绑定返回的数字 UID', resolved.uid, '100000002')

  const { setupPlayer } = await import('./fixtures/miao/models/index.js')
  const { miaoSource } = await import('../lib/components/presentation.js')
  const { gradeText } = await import('../lib/modules/gradeText.js')
  const channels = ['refreshProfile', 'refresh', 'refreshMysDetail']
  const recovery = '缺少圣遗物明细，请先发送「米游社面板更新」'
  const incomplete = '暂时无法获取完整的角色面板'
  const failed = '面板更新失败，请稍后再试'
  for (const [name, actions, mode, reason, notes] of [
    ['本地完整', [], 'local', undefined, []],
    ['首选成功', ['ok'], 'refreshed', undefined, ['已更新面板']],
    ['第二次成功', ['error', 'ok'], 'refreshed', undefined, ['已更新面板']],
    ['第三次成功', ['partial', 'error', 'ok'], 'refreshed', undefined, ['已更新面板']],
    ['均不完整', ['partial', 'partial', 'partial'], 'local', incomplete, [incomplete, recovery]],
    ['均抛错', ['error', 'error', 'error'], 'local', failed, [failed, recovery]],
    ['联网关闭', [], 'local', CFG.QUERY_NETWORK_OFF_HINT, [CFG.QUERY_NETWORK_OFF_HINT]]
  ]) {
    process.env.META_CONFIG_FILE = path.join(base, name + '.yaml')
    fs.writeFileSync(process.env.META_CONFIG_FILE, 'networkEnabled: ' + (name !== '联网关闭') + '\n')
    const calls = setupPlayer(name === '本地完整', actions)
    const result = await MP.readProfile({ ...event, boundUid: 100000002 }, '胡桃')
    push(name + '：刷新顺序与停止时机', calls, channels.slice(0, actions.length))
    push(name + '：面板读取成功', result.ok || result.error, true)
    if (!result.ok) continue
    const source = miaoSource(result.source, 0)
    push(name + '：面板来源与原因', [result.source.mode, result.source.reason], [mode, reason])
    push(name + '：来源展示', source.modeText, mode === 'refreshed' ? '本次已刷新' : '本地数据')
    const text = gradeText({ charName: '胡桃', notes: result.notes, dims: [], suggestions: [] }, [], '')
    push(name + '：文字回退只保留最终结果', text.split('\n').filter(line => line.startsWith('注：')), notes.map(n => '注：' + n))
  }

  for (const [name, actions, expected] of [
    ['关闭联网', [], '没有找到「胡桃」的本地面板。' + CFG.QUERY_NETWORK_OFF_HINT],
    ['通道均报错', ['error', 'error', 'error'], failed],
    ['通道不可用', ['unavailable', 'partial', 'unavailable'], failed],
    ['查询完成但没有该角色', ['queried', 'partial', 'unavailable'], '没有取到「胡桃」的面板数据，请确认米游社已公开展示该角色'],
    ['刷新取得面板', ['error', 'ok'], 'refreshed']
  ]) {
    process.env.META_CONFIG_FILE = path.join(base, '无面板-' + name + '.yaml')
    fs.writeFileSync(process.env.META_CONFIG_FILE, 'networkEnabled: ' + (actions.length > 0) + '\n')
    const calls = setupPlayer(false, actions, false)
    const result = await MP.readProfile({ ...event, boundUid: 100000002 }, '胡桃')
    push('无面板·' + name + '：调用顺序', calls, channels.slice(0, actions.length))
    push('无面板·' + name + '：结果', result.ok ? result.source.mode : result.error, expected)
  }
}

// ---------- 4. app 与模板 ----------
{
  const src = readText(path.join(pluginRoot, 'src', 'apps', 'grade.ts'))
  ok('app 用 RULES.grade 注册规则', src.includes('reg: RULES.grade'))
  ok('app 元数据取自 COMMANDS', src.includes('COMMANDS.find(') && src.includes('META.priorityOffset'))
  ok('app 首个导出是插件类', /^export class \w+ extends plugin/m.test(src))
  ok('app 用评分器与 miao 桥（不自己算）', src.includes("from '../modules/grade.js'") && src.includes("from '../model/MiaoProfile.js'"))
  ok('app 权重来自选中预设，档位保留配置读取，九档阈值已废弃', src.includes('presetWeights(preset)') && src.includes('getGradePanelTiers()') && !src.includes('getGradeRankThresholds'))
  ok('app 先解析别名再读取攻略', src.indexOf('await resolveCharacterMatch(') < src.indexOf('codexStore.getGuide(charName)'))
  ok('app 面板只读取一次', (src.match(/await readProfile\(/g) || []).length === 1)
  ok('app 先选预设再提取目标', src.indexOf('selectGuidePreset(sourceGuide, preset)') < src.indexOf('extractTargets(view,'))

  const tpl = readText(path.join(pluginRoot, 'resources', 'dps', 'grade.html'))
  ok('模板已就位', fs.existsSync(path.join(pluginRoot, 'resources', 'dps', 'grade.html')))
  ok('模板引用公共样式（含数据区共享组件）与缩放/版权写法',
    tpl.includes('{{_res_path}}/common/base.css') && tpl.includes('{{_res_path}}/common/components.css') &&
    tpl.includes('{{_res_path}}/common/meta-ui.css') &&
    tpl.includes('{{renderScale}}') && tpl.includes('{{copyright}}'))
  /*
   * 2026-10-15 UI 重构（档案批注）：数据区换成 `.mx-*` 组件 —— 三维达成度走 `mx.dims`（未知/不计分不画条），
   * 差距证据与建议走合并后的 `mx.improvements`（建议 + 当前→目标）；**立绘行 `.gd-basic` 必须一字不动**。
   */
  ok('模板用 mx.dims 呈现三维达成度（四态 + 不画零长度条）',
    tpl.includes('{{each mx.dims d}}') && tpl.includes('mx-meter__fill') && tpl.includes('mx-meter--'))
  ok('模板渲染合并后的建议与当前→目标证据',
    tpl.includes('{{each mx.improvements it}}') && tpl.includes('mx-improvement__evidence') && !tpl.includes('mx-evidence-ref'))
  const css = readText(path.join(pluginRoot, 'resources', 'common', 'meta-ui.css')).replace(/\/\*[\s\S]*?\*\//g, '')
  /* 冻结区守卫：共享样式不得给立绘行内部的类写规则（`.gd-elem-*` 是 body 元素标记，放行） */
  ok('冻结立绘行仍在且共享样式不碰它',
    tpl.includes('class="gd-basic"') && tpl.includes('gd-main-pic') &&
    ['.gd-basic', '.gd-main-pic', '.gd-char-', '.gd-talent', '.gd-cons'].every(sel => !css.includes(sel)))
  // 立绘裁剪约束（2026-10-16 用户指定）：裁剪边界 = 英雄区边缘，
// 且取景窗常量必须保持 miao 面板同源值 —— 防止有人"随手裁一刀"改坏构图。
ok('立绘裁剪边界由英雄区决定（overflow:hidden）+ 取景窗常量为 miao 同源值',
  /\.gd-pic-clip \{[^}]*overflow:\s*hidden/.test(tpl) &&
  /\.gd-main-pic \{[^}]*width:\s*1400px[^}]*height:\s*500px[^}]*margin-left:\s*-545px/.test(tpl) &&
  /\.gd-basic::before \{[^}]*top:\s*10px[^}]*bottom:\s*10px[^}]*border-left:\s*1px solid/.test(tpl))
// 立绘圆角与"外圈模糊"约束（2026-10-16 用户指定）：圆角必须与卡片同款 10px；
// 外圈低透明度模糊层必须由 `--gd-art` 复用同一张立绘（禁止换成别的图/改成不透明）。
ok('立绘圆角 10px + 外圈低透明度模糊层（同一张图、同一取景窗）',
  /\.gd-pic-clip \{[^}]*overflow:\s*hidden[^}]*border-radius:\s*10px/.test(tpl) &&
  tpl.includes('class="gd-pic-clip"') &&
  /\.gd-basic::after \{[^}]*width:\s*1400px[^}]*height:\s*500px[^}]*margin-left:\s*-545px/.test(tpl) &&
  /\.gd-basic::after \{[^}]*filter:\s*blur\(/.test(tpl) &&
  /\.gd-basic::after \{[^}]*opacity:\s*0?\.\d+/.test(tpl) &&
  tpl.includes('--gd-art:url({{heroImg}})'))
  ok('未达标与建议合并为 03，05 参考项移除', tpl.includes('未达标与提升建议') && tpl.includes('mx.improvements') && !tpl.includes('mx.references'))
  /* 用户 2026-10-15 定：圣遗物行「套装名独占一行、评分与词条次行右对齐」——换组件后仍要守住 */
  ok('圣遗物行：套装名与评分/词条分行、次行右对齐',
    tpl.includes('mx-equipment') && tpl.includes('mx-meta-line') &&
    /\.mx-meta-line \{[^}]*text-align: right/.test(css) && /\.mx-meta-line \{[^}]*white-space: nowrap/.test(css))
}

// ---------- 5. 帮助页收录 ----------
{
  const help = readText(path.join(pluginRoot, 'resources', 'help', 'help-cfg.js'))
  ok('帮助页收录 #练度查询 胡桃', /#练度查询 胡桃/.test(help))
}

const bad = report()
process.exit(bad ? 1 : 0)
