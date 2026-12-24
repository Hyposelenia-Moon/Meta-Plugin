import assert from 'node:assert/strict'
import { setTimeout as delay } from 'node:timers/promises'

export const meta = { name: '私聊队伍伤害只返回计算站地址' }

export default async function ({ peer }) {
  const user = peer.identity.friends[0].id
  const start = peer.frames().length
  await peer.sendPrivateMessage({ user, text: '#队伍伤害' })
  await peer.expectPrivateReply({ user, match: /cs\.gensri\.wiki/ })

  // expect 会跳过不匹配的消息。再观察一秒，从发送前的记录位置核对地址前后的全部私聊。
  await delay(1000)
  const replies = peer.frames().slice(start).filter(({ kind, message }) =>
    kind === 'message' && message.message_type === 'private' && String(message.user_id) === user
  )
  assert.equal(replies.length, 1, '#队伍伤害 应只收到一条私聊回复')
  const { segments, text } = replies[0].message
  assert.deepEqual(segments.map(segment => segment.type), ['text'])
  assert.equal(text, 'https://cs.gensri.wiki/')
}
