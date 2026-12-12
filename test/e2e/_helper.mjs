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
 * 身份取自 `peer.identity`（`ctx` 上没有 identity，契约里它是 peer 的字段）。
 *
 * @param {object} ctx        runner 注入的上下文
 * @param {string} text       消息正文
 * @param {RegExp|Function} match 回复匹配条件；不传则只等任意一条
 * @returns {Promise<object>} 收到的回复帧
 */
export async function sendAndExpect (ctx, text, match) {
  const { peer } = ctx
  const group = peer.identity.groups[0].id
  const user = peer.identity.groups[0].members.find(m => m.role === 'member')?.id
    || peer.identity.groups[0].members[0].id
  await peer.sendGroupMessage({ group, user, text })
  return await peer.expectGroupReply(match ? { group, match } : { group })
}

/**
 * 从回复里取出**纯文本**内容（不含图片段的占位符）
 *
 * 出图成功时回复只有图片段，这里返回空串——调用方应先用 `hasImage()` 判断形态，
 * 不要把 `[image]` 这种占位当成正文去跑文案断言。
 *
 * @param {object} reply 回复帧
 * @returns {string}
 */
export function replyText (reply) {
  if (!reply) return ''
  if (typeof reply.text === 'string' && reply.text) return reply.text
  const segments = Array.isArray(reply.segments) ? reply.segments : []
  return segments
    .filter(s => s?.type === 'text' && typeof s.data?.text === 'string')
    .map(s => s.data.text)
    .join('')
}

/** 回复里有没有图片段（判「出图成功」用，不看图片内容） */
export function hasImage (reply) {
  const segments = Array.isArray(reply?.segments) ? reply.segments : []
  return segments.some(s => s?.type === 'image')
}
