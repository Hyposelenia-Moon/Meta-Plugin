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
 *   2. CI 使用默认关闭联网的配置。主人会收到进度和失败两条消息，逐条核对，
 *      避免只收到第一条就把刷新视为完成，也避免剩余回执干扰后续场景。
 */
import assert from 'node:assert/strict'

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
  await peer.expectGroupReply({ group, match: /\[Meta\] 正在从 mhydps\.cn 实时拉取榜单数据/ })
  const result = await peer.expectGroupReply({ group, match: /\[Meta\] 拉取(?:失败|完成)/ })
  assert.match(result.text, /拉取失败：当前未开启联网查询，无法获取最新数据/)
}
