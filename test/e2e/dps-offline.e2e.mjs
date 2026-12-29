import assert from 'node:assert/strict'
import { sendAndExpect } from './_helper.mjs'

export const meta = { name: '联网关闭时 DPS 分档和总榜都明确提示拉取失败' }

export default async function (ctx) {
  // 两条命令的离线文案完全相同。分开群聊和私聊，避免分档的重复回包被总榜领走。
  const match = /\[Meta\] 实时拉取榜单数据失败/
  const expected = '[Meta] 实时拉取榜单数据失败'
  const tiers = await sendAndExpect(ctx, '#DPS', match)
  assert.equal(tiers.text.trim(), expected, '#DPS')

  const { peer } = ctx
  const user = peer.identity.friends[0].id
  await peer.sendPrivateMessage({ user, text: '#DPS 总榜' })
  const ranking = await peer.expectPrivateReply({ user, match })
  assert.equal(ranking.text.trim(), expected, '#DPS 总榜')

  // 先收齐旧写法的用法提示，再确认带 DPS 标签的现行写法确实进入查询。
  await sendAndExpect(ctx, '#胡桃 DPS 12金', /\[Meta\] 用法：#DPS/)
  const filtered = await sendAndExpect(ctx, '#DPS 胡桃 12金 标签:DPS 页2')
  assert.equal(filtered.text.trim(), expected, '标签中的 DPS 不能触发旧写法提示')
}
