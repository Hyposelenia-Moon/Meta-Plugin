/**
 * `#meta状态` —— 不联网也能回，且文案里带版本号与 miao / Atlas 的探测结果
 *
 * 覆盖两件事：
 *   1. 规则 `RULES.status` 与 app 接线正确（只在 bot 里才验得到）；
 *   2. 「资源来源」一行如实反映 companion 是否装上——companion 没装成时这里会明确写「未找到 / 未安装」，
 *      而不是让后续练度场景给出看不懂的失败。
 */
import { replyText } from './_helper.mjs'

export const meta = {
  name: '#meta状态',
  timeout: 60000,
}

export default async function ({ peer }) {
  await peer.sendGroupMessage({ group: '200000001', user: '10000003', text: '#meta状态' })
  const reply = await peer.expectGroupReply({ group: '200000001' })
  const text = replyText(reply)

  if (!text.includes('Meta')) throw new Error(`状态回复里没有插件标识：${text.slice(0, 200)}`)

  // 版本号来自 package.json，格式 x.y.z
  if (!/\d+\.\d+\.\d+/.test(text)) throw new Error(`状态回复里没有版本号：${text.slice(0, 300)}`)

  /*
   * 资源来源：miao 是硬依赖（companion 必装），这里要求它确实被探测到。
   * 万一 harness 的 companion 安装方式变了，失败会发生在这个明确的位置，
   * 而不是等到练度场景报「面板功能需要配套插件」。
   */
  if (/miao\s*未找到/.test(text)) {
    throw new Error(`companion miao-plugin 没装上：${text.split('\n').find(l => /资源来源/.test(l))}`)
  }
}
