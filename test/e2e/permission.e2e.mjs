/**
 * 权限边界：`#榜单刷新` 只允许主人触发
 *
 * 这是「写操作 + 权限」的组合验证，不依赖外网：
 *   - 普通群员发 → 框架按 `permission: 'master'` 拦下并回「暂无权限，只有主人才能操作」；
 *   - 主人发 → 插件接住并回一条 `[Meta] …`。
 *
 * ⚠ 两个坑都是 CI 实测踩出来的：
 *   1. 普通群员的拒绝提示**会真的发出来**（TRSS 自带文案），所以不能靠「等超时」判断，
 *      那既慢（无谓等 5 秒）又会把主人的回复留在队列里污染后面的场景。
 *      这里改成正面等那条拒绝提示。
 *   2. 不断言刷新结果：`networkEnabled` 默认关，主人那条必然是 `[Meta] 更新失败：…`。
 *      本场景只验权限边界，验结果会绑死在一个与权限无关的行为上。
 */
export const meta = {
  name: '权限：#榜单刷新',
  timeout: 90000,
}

export default async function ({ peer }) {
  const group = peer.identity.groups[0].id
  const member = peer.identity.groups[0].members.find(m => m.role === 'member')?.id
  // `peer` 上没有 masterId（只在 ci/profile.mjs 里），这里与 profile 的 identity.masterId 保持一致
  const master = '10000002'

  /* ---------- 普通群员：被权限拦下，且拒绝提示要真的发出来 ---------- */
  await peer.sendGroupMessage({ group, user: member, text: '#榜单刷新' })
  /*
   * 用精确文案，不要用 `/权限|主人/` 这类宽匹配：TRSS 的启动欢迎语里有
   * 「【#设置主人】设置主人账号」，会被它命中（CI 实测踩过）。
   */
  const denied = await peer.expectGroupReply({ group, match: /暂无权限/ })
  if (!denied) throw new Error('普通群员执行 #榜单刷新 没有收到权限拒绝提示：permission 配置可能被改成了 all')

  /* ---------- 主人：被接住并回一条 Meta 自己的提示 ---------- */
  await peer.sendGroupMessage({ group, user: master, text: '#榜单刷新' })
  const accepted = await peer.expectGroupReply({ group, match: /\[Meta\]/ })
  if (!accepted) throw new Error('主人执行 #榜单刷新 没有回复：规则或权限配置有问题')

  /*
   * 把本场景自己引发的后续消息收干净。
   *
   * `#榜单刷新` 会先回「正在拉取」，联网关闭时再回一条「更新失败」；只领第一条会把
   * 第二条留在队列里，后面的场景（无匹配条件时）可能领走它 —— CI 上就是这么串掉的。
   * 场景之间共享同一个 bot 进程，契约要求场景自己清理影响。
   */
  try {
    await peer.expectGroupReply({ group, match: /\[Meta\] 更新/, timeout: 30000 })
  } catch {
    // 刷新成功（有网/有缓存）就不会有「更新失败」这条，属正常；这里只做清理，不作断言
  }
}
