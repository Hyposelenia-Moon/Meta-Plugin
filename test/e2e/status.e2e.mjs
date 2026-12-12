/**
 * `#meta状态` —— 无榜单缓存时给「稍后再查」提示
 *
 * ⚠ 这个断言是按 CI 的真实状态写的：`handleStatus` 在 `hasData` 为 false 时**早退**，
 *   回一句 `[Meta] 暂时没有榜单数据，请稍后再查。`（非主人），根本不会渲染状态页。
 *   CI 里没有 `data/_cache` 之类的榜单缓存，`#榜单刷新` 又因为 `networkEnabled` 默认关而失败，
 *   所以走早退是**必然路径**，不是异常。
 *
 * 这里就验这条路径：命令被注册、闸门放行、给出可读提示。
 * 状态页本身的排版由 `render-templates` 等单测覆盖，不需要在 CI 里等一个出图。
 */
export const meta = {
  name: '#meta状态',
  timeout: 60000,
}

export default async function ({ peer }) {
  await peer.sendGroupMessage({ group: '200000001', user: '10000003', text: '#meta状态' })
  /*
   * 匹配条件要精确：
   *   - 无匹配条件会领走队列里任意一条旧消息（CI 实测领到过 `[Meta] 更新失败…`）；
   *   - 只写 `/\[Meta\]/` 也不够，`#榜单刷新` 的两条提示同样以它开头。
   * 这里按「早退提示」和「状态页首行」两种合法结果各给一个明确模式。
   */
  const reply = await peer.expectGroupReply({
    group: '200000001',
    match: /暂时没有榜单数据|还没有本地数据|#meta状态/,
  })
  const text = reply?.text ?? ''

  const earlyReturn = /暂时没有榜单数据|还没有本地数据/.test(text)
  const rendered = Boolean(reply?.segments?.some(s => s?.type === 'image')) || /#meta状态/.test(text)

  if (!earlyReturn && !rendered) {
    throw new Error(`#meta状态 既没有早退提示也没有状态页：${text.slice(0, 200)}`)
  }
}
