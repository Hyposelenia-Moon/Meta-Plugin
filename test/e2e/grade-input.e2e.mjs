import assert from 'node:assert/strict'
import { sendAndExpect } from './_helper.mjs'

export const meta = { name: '练度查询剥离面板图参数并拒绝旧 UID 写法' }

export default async function (ctx) {
  const missing = await sendAndExpect(ctx, '#练度查询 面板图2', /\[Meta\] 用法：#练度查询/)
  assert.match(missing.text, /#练度查询 胡桃 \[面板图N\]/)

  const legacy = await sendAndExpect(ctx, '#练度查询 胡桃 123456789 面板图2', /不写 UID/)
  assert.match(legacy.text, /使用已绑定的米游社账号/)
  assert.equal(legacy.text.trim().split('\n').at(-1), '例：#练度查询 胡桃')
  assert.doesNotMatch(legacy.text, /123456789|面板图2/)
}
