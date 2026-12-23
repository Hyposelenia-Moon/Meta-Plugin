import assert from 'node:assert/strict'

export const meta = { name: '私聊队伍伤害只返回计算站地址' }

export default async function ({ peer }) {
  const user = peer.identity.friends[0].id
  await peer.sendPrivateMessage({ user, text: '#队伍伤害' })
  const reply = await peer.expectPrivateReply({ user, match: /cs\.gensri\.wiki/ })
  assert.equal(reply.text.trim(), 'https://cs.gensri.wiki/')
  assert.ok(!reply.segments.some(segment => segment.type === 'image'))
}
