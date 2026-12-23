import assert from 'node:assert/strict'
import { sendAndExpect } from './_helper.mjs'

export const meta = { name: '未知角色不误命中真实攻略' }

export default async function (ctx) {
  const reply = await sendAndExpect(ctx, '#测试不存在角色攻略', /\[Meta\] 没有「测试不存在角色」/)
  assert.equal(reply.text.trim(), '[Meta] 没有「测试不存在角色」的攻略数据')
}
