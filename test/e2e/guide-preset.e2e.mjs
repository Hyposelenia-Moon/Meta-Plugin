import assert from 'node:assert/strict'
import { sendAndExpect } from './_helper.mjs'

export const meta = { name: '多预设攻略与错误预设纠正' }

export default async function (ctx) {
  const menu = await sendAndExpect(ctx, '#芙宁娜攻略', /\[Meta\] 芙宁娜/)
  const choices = menu.text.trim().split('\n').slice(1)
  assert.ok(choices.includes('#芙宁娜攻略 输出'))
  assert.ok(choices.includes('#芙宁娜攻略 辅助'))

  const invalid = await sendAndExpect(ctx, '#芙宁娜指南 不存在的预设', /没有「不存在的预设」预设/)
  assert.match(invalid.text, /用法：#芙宁娜攻略 <预设>/)
  const hints = invalid.text.trim().split('\n').filter(line => line.startsWith('#芙宁娜攻略 '))
  assert.deepEqual(hints, choices, '指南别名的纠错提示应给出与攻略菜单一致的命令')
}
