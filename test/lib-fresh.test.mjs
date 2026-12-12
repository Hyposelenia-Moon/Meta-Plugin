/**
 * 门禁：编译产物 `lib/` 不得落后于源码 `src/`（设计文档 §4.1 第 2 条）
 *
 * 背景：bot 侧只加载 `lib/`（编译产物，随仓库入库）。若改了 `src/` 忘了 `pnpm build`，
 * bot 跑的还是旧代码，表现为"改了没生效"——这条套件专门拦住它。
 *
 * 判定：`src` 下的每个 `.ts`（`.d.ts` 除外，它不产出 JS）都要有对应的 `lib` 侧 `.js`，
 *       与同版本 TypeScript 按 tsconfig 编译的结果一致。
 */
import fs from 'node:fs'
import path from 'node:path'
import { createChecks, libDir, srcDir, walkFiles } from './_helper.mjs'
import ts from 'typescript'
import { pluginRoot } from './_helper.mjs'
const { push, ok, report } = createChecks('编译产物新鲜度（lib vs src）')

// `lib/` 入库（bot 侧只允许 git pull），所以"目录不存在"本身就是异常：直接失败，不做跳过
if (!fs.existsSync(libDir)) {
  console.log('✗ lib/ 不存在：编译产物必须入库（先跑 `pnpm build`，再把 lib/ 一起提交）')
  process.exit(1)
}

const srcFiles = walkFiles(srcDir, f => f.endsWith('.ts') && !f.endsWith('.d.ts'))
const missing = []
const stale = []
const project = ts.getParsedCommandLineOfConfigFile(path.join(pluginRoot, 'tsconfig.json'), {}, ts.sys)
const program = ts.createProgram(project.fileNames, project.options)
const output = new Map()
const result = program.emit(undefined, (file, data) => output.set(path.resolve(file), data))
if (result.emitSkipped) throw new Error('无法生成编译产物，请运行 pnpm build 查看错误')

for (const src of srcFiles) {
  const rel = path.relative(srcDir, src).replace(/\.ts$/, '.js')
  const lib = path.join(libDir, rel)
  if (!fs.existsSync(lib)) {
    missing.push(rel)
    continue
  }
  const normalized = text => text.replace(/\r\n/g, '\n')
  if (normalized(fs.readFileSync(lib, 'utf8')) !== normalized(output.get(path.resolve(lib)))) stale.push(rel)
}

push('src 下的 TS 文件数 > 0', srcFiles.length > 0, true)
push('每个 src 都有对应的 lib 产物', missing, [])
push('lib 内容与源码编译结果一致', stale, [])
ok('lib/index.js 存在', fs.existsSync(path.join(libDir, 'index.js')))

const bad = report()
if (bad) console.log('提示：先跑 `pnpm build` 再跑套件（或把 lib/ 一起提交）')
process.exit(bad ? 1 : 0)
