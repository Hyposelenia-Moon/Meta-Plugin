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

export default async function ({ peer, identity }) {
  const group = identity.groups[0].id
  const member = identity.groups[0].members.find(m => m.role === 'member')?.id
  const master = identity.masterId

  /* ---------- 普通群员：应被权限拦下，插件不回复 ---------- */
  await peer.sendGroupMessage({ group, user: member, text: '#榜单刷新' })
  try {
    const wrong = await peer.expectGroupReply({ group, match: /榜单|拉取|刷新/, timeout: 5000 })
    throw new Error(`普通群员不该收到刷新回复，却收到了：${wrong?.text ?? ''}`)
  } catch (error) {
    // 期望的失败是「超时没等到」；其它错误要继续冒泡，不能把真问题当成通过
    if (!/超时|timeout/i.test(String(error?.message || error))) throw error
  }

  /* ---------- 主人：应被接住并立刻回一条 ---------- */
  await peer.sendGroupMessage({ group, user: master, text: '#榜单刷新' })
  const reply = await peer.expectGroupReply({ group, match: /\[Meta\]/, timeout: 60000 })
  if (!reply) throw new Error('主人执行 #榜单刷新 没有回复：规则或权限配置有问题')
}
