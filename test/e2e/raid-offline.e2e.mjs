import assert from 'node:assert/strict'
import { sendAndExpect } from './_helper.mjs'

export const meta = { name: '危战档位查询区分联网关闭与没有记录' }

export default async function (ctx) {
  const reply = await sendAndExpect(ctx, '#危战 n7', /\[Meta\] 实时拉取危战数据失败/)
  assert.match(reply.text, /当前未开启联网查询，无法获取最新数据/)
  assert.doesNotMatch(reply.text, /没有符合条件的危战记录/)
}
