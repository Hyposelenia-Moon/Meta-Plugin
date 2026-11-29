/**
 * HTML 转纯文本（`scripts/lib/html-text.mjs` 的 `stripTags`）
 *
 * 为什么单独立一套：CodeQL 报过 9 条 `js/incomplete-multi-character-sanitization`，
 * 全是 `.replace(/<[^>]*>/g, '')` 这种正则去标签。换成逐字符扫描后需要一个**不依赖
 * CodeQL** 的本地守卫，把「普通标签、带属性、嵌套、裸 `<`、实体、非字符串」都钉住，
 * 免得以后又被改回正则。
 */
import { checker } from './_helper.mjs'

const { stripTags } = await import(new URL('../scripts/lib/html-text.mjs', import.meta.url).href)

const { check, finish } = checker()

check('普通标签被剥掉', stripTags('<b>暴击率</b>') === '暴击率')
check('带属性的标签被剥掉、正文保留', stripTags('<span class="x">攻击力</span> + 12') === '攻击力 + 12')
check('多层嵌套只留内层文本', stripTags('<div><span>内层</span></div>') === '内层')
check('自闭合与无属性混写', stripTags('<br/>第一行<br>第二行') === '第一行第二行')
check('实体不当作标签（留给 decodeEntities）', stripTags('a &lt; b') === 'a &lt; b')
check('裸小于号不被吃掉', stripTags('1 < 2') === '1 < 2')
check('嵌套尖括号不会漏出标签名', !stripTags('<<script>>alert(1)').includes('script'))
check('嵌套尖括号的正文保留', stripTags('<<script>>alert(1)').includes('alert(1)'))
check('未闭合标签只丢标签本身', stripTags('未闭合 <b 标签') === '未闭合 ')
check('空值与非字符串安全', stripTags('') === '' && stripTags(null) === '' && stripTags(12) === '12')

finish()