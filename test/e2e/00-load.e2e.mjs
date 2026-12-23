/**
 * 插件加载冒烟：8 个命令模块全部注册，且启动没有「载入失败」
 *
 * 这一条是后续所有场景的前置——插件没装好时，其余场景会以各种难懂的方式失败，
 * 先在这里给一个明确的失败点。harness 按文件名排序执行场景，所以文件名用 `00-` 前缀
 * 保证它排在其他 `*.e2e.mjs` 之前（2026-12-23 审核修复）。
 *
 * 判据取 bot.log 里的 `[Meta] 载入: <app>` 行：每行一个模块，比「发命令看回复」直接，
 * 也不会被 TRSS 的启动欢迎语、权限提示等噪声消息带偏。
 */
export const meta = {
  name: '插件加载',
  timeout: 60000,
}

/** 期望注册的 app（对应 `src/apps/*.ts`，`index.ts` 逐个 import） */
const EXPECTED_APPS = ['admin', 'codex', 'grade', 'help', 'raidTiers', 'rank', 'status', 'teamDamage']

export default async function ({ framework }) {
  // 等启动日志走完：`startup.ts` 打印完攻略数据、各 app 逐个载入后才有「载入完成」
  await framework.waitForLog(/\[Meta\] 攻略数据就位/, 60000)
  await framework.waitForLog(/\[Meta\] 载入完成/, 30000)

  // `waitForLog` 只返回 true（超时抛错），日志内容要另外取
  const log = framework.logs()

  const loadError = log.split('\n').find(l => /\[Meta\] 载入失败/.test(l))
  if (loadError) throw new Error(`插件载入失败：${loadError.trim()}`)

  const loaded = new Set(
    log.split('\n')
      .map(l => /\[Meta\] 载入: (\S+)/.exec(l)?.[1])
      .filter(Boolean)
  )
  const missing = EXPECTED_APPS.filter(app => !loaded.has(app))
  if (missing.length) {
    throw new Error(`以下 app 未注册：${missing.join('、')}（已注册：${[...loaded].join('、') || '无'}）`)
  }
}
