/**
 * `#meta状态` —— 状态页（实时云端模式；不再要求有本地缓存）
 *
 * 2026-12-20 起榜单数据改为实时云端、移除本地缓存：`handleStatus` 不再「无数据早退」，
 * 每次都会回复状态页（出图成功是图片段，渲染不可用时回落文本；两者的首行/标题都含 `#meta状态`）。
 * 不再断言「无榜单缓存时给稍后再查」——那个分支已经随本地缓存一起移除。
 */
export const meta = {
  name: '#meta状态',
  timeout: 60000,
}

export default async function ({ peer }) {
  await peer.sendGroupMessage({ group: '200000001', user: '10000003', text: '#meta状态' })
  const reply = await peer.expectGroupReply({ group: '200000001' })
  const text = reply?.text ?? ''
  const hasImage = Boolean(reply?.segments?.some(s => s?.type === 'image'))
  const rendered = hasImage || /#meta状态/.test(text)
  if (!rendered) {
    throw new Error(`#meta状态 没有状态页回复：${text.slice(0, 200)}`)
  }
}
