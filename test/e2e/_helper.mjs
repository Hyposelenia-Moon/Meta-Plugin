/**
 * e2e 场景的共享小工具。
 *
 * 只做「发一条消息 + 等一条回复」这类不含业务判断的样板活；
 * 判定标准仍在各场景文件里，公共侧不承载业务断言。
 */

/** 命令前缀（`RULES` 里的规则都带 `#`） */
export const PREFIX = '#'

/**
 * 发一条群消息并等回复
 *
 * @param {object} ctx        runner 注入的上下文
 * @param {string} text       消息正文
 * @param {RegExp|Function} match 回复匹配条件；不传则只等任意一条
 * @returns {Promise<object>} 收到的回复帧
 */
export async function sendAndExpect (ctx, text, match) {
  const { peer, identity } = ctx
  const group = identity.groups[0].id
  const user = identity.groups[0].members.find(m => m.role === 'member')?.id
    || identity.groups[0].members[0].id
  await peer.sendGroupMessage({ group, user, text })
  return await peer.expectGroupReply(match ? { group, match } : { group })
}

/**
 * 从回复里取出可读文本（图片段没有 text，按段类型给占位）
 *
 * @param {object} reply 回复帧
 * @returns {string}
 */
export function replyText (reply) {
  if (!reply) return ''
  if (typeof reply.text === 'string' && reply.text) return reply.text
  const segments = Array.isArray(reply.segments) ? reply.segments : []
  return segments.map(s => (typeof s?.data?.text === 'string' ? s.data.text : `[${s?.type || 'unknown'}]`)).join('')
}

/** 回复里有没有图片段（判「出图成功」用，不看图片内容） */
export function hasImage (reply) {
  const segments = Array.isArray(reply?.segments) ? reply.segments : []
  return segments.some(s => s?.type === 'image')
}
