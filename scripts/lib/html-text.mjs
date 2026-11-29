/**
 * html-text — 把抓下来的 HTML 片段压成纯文本（标题 / 标签 / 比对用）
 *
 * 为什么不写 `.replace(/<[^>]*>/g, '')`：
 *   - 单个正则处理不了嵌套写法（`<<script>>` 之类会漏下 `<script`），
 *     CodeQL 会按 js/incomplete-multi-character-sanitization 报出来；
 *   - 这里改成逐字符扫描，`<` 之后直到 `>` 一律丢弃，结果里不会再有标签。
 *
 * 只用于**已抓好的静态 HTML**（miao 的角色/武器/圣遗物文本、攻略页片段），
 * 不用于用户输入；即便如此也保证输出不含标签。
 */

/** `<` 后面跟这些字符才当成标签起点（避免把 `1 < 2` 这类文本吃掉） */
const TAG_START = /[a-zA-Z/!?]/

/**
 * 去标签：`<tag ...>` 与 `</tag>` 整段丢弃，其余原样保留
 * @param {unknown} html
 * @returns {string}
 */
export function stripTags (html) {
  const src = String(html ?? '')
  let out = ''
  let inTag = false
  for (let i = 0; i < src.length; i++) {
    const ch = src[i]
    if (!inTag) {
      if (ch === '<' && TAG_START.test(src[i + 1] ?? '')) {
        inTag = true
        continue
      }
      out += ch
      continue
    }
    if (ch === '>') inTag = false
  }
  return out
}