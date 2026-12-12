/**
 * 插件加载冒烟：8 个命令模块全部注册，且启动没有「载入失败」
 *
 * 这一条是后续所有场景的前置——插件没装好时，其余场景会以各种难懂的方式失败，
 * 先在这里给一个明确的失败点。
 */
export const meta = {
  name: '插件加载',
  timeout: 60000,
}

export default async function ({ framework, peer }) {
  // 等启动日志走完：`startup.ts` 会打印攻略数据条数，出现它说明 plugins 已注册
  await framework.waitForLog(/\[Meta\] 攻略数据就位/, 60000)

  const log = await framework.logs()
  const loadError = /\[Meta\] 载入失败/.exec(log)
  if (loadError) {
    throw new Error(`插件载入失败：${loadError[0]}\n${log.split('\n').filter(l => /载入失败/.test(l)).join('\n')}`)
  }

  // `#meta状态` 能回，说明 app 注册成功、闸门放行、回复通道通
  await peer.sendGroupMessage({ group: '200000001', user: '10000003', text: '#meta状态' })
  const reply = await peer.expectGroupReply({ group: '200000001', match: /Meta|状态|数据/ })
  if (!reply) throw new Error('#meta状态 没有回复：插件未加载或规则未注册')
}
