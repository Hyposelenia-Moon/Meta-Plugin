import assert from 'node:assert/strict'
import { sendAndExpect } from './_helper.mjs'

export const meta = { name: '攻略列表与状态页收录数一致' }

export default async function (ctx) {
  const list = await sendAndExpect(ctx, '#攻略列表', /【Meta 攻略收录】/)
  const status = await sendAndExpect(ctx, '#攻略状态', /【Meta 攻略状态】/)
  const counts = list.text.match(/【Meta 攻略收录】(\d+)\/(\d+) 名角色/)
  const stats = status.text.match(/收录：(\d+) 条（有内容 (\d+) \/ 空档 (\d+)）/)
  assert.ok(counts && stats, '攻略列表或状态缺少收录数')
  const [, filled, total] = counts.map(Number)
  assert.ok(filled > 0, '本地攻略数据未载入')
  assert.deepEqual(stats.slice(1).map(Number), [total, filled, total - filled])
  const names = list.text.trim().split('\n').slice(1, -1).filter(Boolean).flatMap(line => line.split('、'))
  assert.equal(names.length, filled, '列表条目数与有内容的角色数不一致')
  assert.equal(new Set(names).size, filled, '列表存在重复角色')
}
