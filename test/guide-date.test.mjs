/**
 * 攻略数据「最后更新时间」口径（`src/model/guideDate.ts`）
 *
 * 用户 2026-10-17 定：这个时间必须是**攻略数据本身**的修改时间，
 * 不能因为 UI/图片/样式变化或 `git pull` 刷新 mtime 而变。
 * 因此实现取的是 git 里该数据文件的最后提交日期；mtime 变化必须**不影响**结果。
 *
 * ⚠ 本套件需要 `.git`：
 *   实现读的是 `git log`，而 Yunzai-Plugin-CI 的 `copyPlugin` 会把插件复制进
 *   `<bot>/plugins/<包名>` 并**排除 `.git`**（`runner/lib/framework.mjs` 的 exclude 列表）。
 *   那种安装副本里没有版本历史，取不到日期是**设计内的降级**（`guideDate.ts` 注释写明
 *   「不在 git 仓库里 → 返回空串，页面写未提供，绝不猜一个日期」）。
 *   所以这里的分叉是：有 `.git` 才验日期，没有就记为**可见跳过**（`⏭`），
 *   不把它判成失败——否则 CI 上这条永远是红的，而那并不是代码错。
 */
import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { pathToFileURL } from 'node:url'
import { createChecks, pluginRoot, recordSkip } from './_helper.mjs'

const { ok, push, report } = createChecks('攻略数据更新时间（git 提交日期）')
const dataDir = path.join(pluginRoot, 'data', 'gi')
const mod = await import(pathToFileURL(path.join(pluginRoot, 'lib', 'model', 'guideDate.js')).href)

/**
 * 本插件的攻略数据在 git 里是否**真有历史**
 *
 * ⚠ 不能只判断「插件目录是不是 git 工作树」：CI 里插件被复制到
 *   `<框架>/plugins/meta-plugin`，而框架根自己是个 git 仓库，`git -C <插件目录>`
 *   会**向上**命中框架的 `.git`，于是 `rev-parse --is-inside-work-tree` 返回 true，
 *   但那里的历史里根本没有本插件的数据文件 —— 实测就是这么误判的。
 *
 * 所以改成直接问真正要问的问题：`data/gi/胡桃.json` 在这份仓库里有没有提交记录。
 * 有才验日期取值；没有则走降级分支。
 */
function hasGuideHistory () {
  try {
    const out = execFileSync('git', ['-C', pluginRoot, 'log', '-1', '--format=%cd', '--', 'data/gi/胡桃.json'], {
      encoding: 'utf8', timeout: 4000, windowsHide: true, stdio: ['ignore', 'pipe', 'ignore']
    })
    return String(out || '').trim().length > 0
  } catch {
    return false
  }
}

/* ---------- 0. 无本插件 git 历史：验降级口径，日期断言记为跳过 ---------- */
if (!hasGuideHistory()) {
  // 降级本身仍要验：取不到日期必须是空串，不能是猜的日期、也不能抛错
  push('无 git 历史时降级为空串（不猜日期）', mod.guideUpdatedDate(dataDir, '胡桃'), '')
  recordSkip('插件目录没有本插件数据的提交历史（CI 的安装副本不会带上），日期取值断言未执行')
  report()
  process.exit(process.exitCode || 0)
}

/* ---------- 1. 正常取到 `YYYY.MM.DD` ---------- */
const date = mod.guideUpdatedDate(dataDir, '胡桃')
ok('已提交的数据文件 → 返回 YYYY.MM.DD', /^\d{4}\.\d{2}\.\d{2}$/.test(date), date)

/* ---------- 2. 与文件 mtime 解耦：动 mtime 不影响结果 ---------- */
const file = path.join(dataDir, '胡桃.json')
const before = fs.statSync(file).mtime
const next = new Date(Date.now() - 86400 * 1000)   // 昨天（与提交日期不同，便于观察）
fs.utimesSync(file, next, next)
const afterTouch = mod.guideUpdatedDate(dataDir, '胡桃')
push('改 mtime 不改日期（说明与 UI/检出时间无关）', afterTouch, date)
fs.utimesSync(file, before, before)

/* ---------- 3. 名字不存在 / 空名 → 空串（页面写「未提供」） ---------- */
push('不存在的角色 → 空串', mod.guideUpdatedDate(dataDir, '不存在的角色XYZ'), '')
push('空名字 → 空串', mod.guideUpdatedDate(dataDir, '   '), '')
push('数据目录不存在 → 空串', mod.guideUpdatedDate(path.join(dataDir, 'no-such-dir'), '胡桃'), '')

/* ---------- 4. 日期只随「数据文件」的提交变，跟模板/样式无关 ---------- */
const tplDate = mod.guideUpdatedDate(path.join(pluginRoot, 'resources', 'codex'), 'codex.html')
push('非数据文件路径不会被误当成攻略数据（codex.html 取不到数据日期）', tplDate, '')

/* ---------- 5. 数据目录结论一致：同一份数据缓存后结果稳定 ---------- */
push('连续两次调用结果一致（缓存不改变语义）',
  [mod.guideUpdatedDate(dataDir, '胡桃'), mod.guideUpdatedDate(dataDir, '胡桃')],
  [date, date])

report()
