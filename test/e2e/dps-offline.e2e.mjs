import assert from 'node:assert/strict'
import { sendAndExpect } from './_helper.mjs'

export const meta = { name: '联网关闭时 DPS 分档和总榜都明确提示拉取失败' }

export default async function (ctx) {
  for (const command of ['#DPS', '#DPS 总榜']) {
    const reply = await sendAndExpect(ctx, command, /\[Meta\] 实时拉取榜单数据失败/)
    assert.match(reply.text, /当前未开启联网查询，无法获取最新数据/, command)
  }
}
