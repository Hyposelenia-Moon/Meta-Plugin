import assert from 'node:assert/strict'
import { sendAndExpect } from './_helper.mjs'

export const meta = { name: '危战档位查询区分联网关闭与没有记录' }

export default async function (ctx) {
  const match = /\[Meta\] 实时拉取危战数据失败/
  const reply = await sendAndExpect(ctx, '#危战 n7', match)
  assert.equal(reply.text.trim(), '[Meta] 实时拉取危战数据失败')
  assert.doesNotMatch(reply.text, /没有符合条件的危战记录/)
}
