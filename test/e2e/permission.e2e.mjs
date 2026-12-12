/**
 * 权限边界：`#榜单刷新` 只允许主人触发
 *
 * 这条是「写操作 + 权限」的组合验证，不依赖外网：
 *   - 普通群员发 → 框架按 `permission: 'master'` 拦下，插件不应有任何回复；
 *   - 主人发 → 插件接住并立刻回一条「正在拉取」。
 *
 * 不断言拉取结果：联网开关与上游可用性都不在 CI 的控制范围内。
 * 但要验证「接住了」，所以主分支只等那条固定前缀的回复。
 */
export const meta = {
  name: '权限：#榜单刷新',
  timeout: 60000,
}

export default async function ({ peer }) {
  const group = peer.identity.groups[0].id
  const member = peer.identity.groups[0].members.find(m => m.role === 'member')?.id
  // `peer` 上没有 masterId（只在 profile 里），这里与 ci/profile.mjs 的 identity.masterId 保持一致
  const master = '10000002'

  /* ---------- 普通群员：应被权限拦下，插件不回复 ---------- */
  await peer.sendGroupMessage({ group, user: member, text: '#榜单刷新' })
  try {
    const wrong = await peer.expectGroupReply({ group, match: /\[Meta\]/, timeout: 5000 })
    throw new Error(`普通群员不该收到刷新回复，却收到了：${wrong?.text ?? ''}`)
  } catch (error) {
    /*
     * 期望的失败只有一种：等到超时（peer 抛 `等待群 X 回复超时（5000ms）`）。
     * 其它错误必须继续冒泡——包括上面我自己抛的那条——不能把「真接到了回复」
     * 当成通过，否则这条权限断言就形同虚设。
     */
    const message = String(error?.message || error)
    if (!/^等待.*超时（\d+ms）/.test(message)) throw error
  }

  /* ---------- 主人：应被接住并立刻回一条 ---------- */
  await peer.sendGroupMessage({ group, user: master, text: '#榜单刷新' })
  const reply = await peer.expectGroupReply({ group, match: /\[Meta\]/, timeout: 60000 })
  if (!reply) throw new Error('主人执行 #榜单刷新 没有回复：规则或权限配置有问题')
}
