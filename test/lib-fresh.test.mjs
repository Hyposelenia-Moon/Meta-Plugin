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
import { createChecks, libDir, pluginRoot, srcDir, walkFiles } from './_helper.mjs'

const { push, ok, report } = createChecks('编译产物新鲜度（lib vs src）')

function fail (message) {
  console.log(`✗ ${message}`)
  process.exit(1)
}

if (!fs.existsSync(libDir)) fail('lib/ 不存在：编译产物必须入库（先跑 `pnpm build`，再把 lib/ 一起提交）')

const { default: ts } = await import('typescript').catch(error => {
  if (error.code === 'ERR_MODULE_NOT_FOUND') fail('缺少开发依赖 typescript，请先执行 pnpm install')
  fail(`无法加载 typescript：${error.message}`)
})

// TypeScript 5.7 在 Windows 上解析有语法错误的配置时，诊断路径必须使用正斜杠。
const configPath = path.join(pluginRoot, 'tsconfig.json').replaceAll('\\', '/')
const project = ts.getParsedCommandLineOfConfigFile(configPath, {}, {
  ...ts.sys,
  onUnRecoverableConfigFileDiagnostic: () => fail('无法读取 tsconfig.json，请检查插件根目录下的配置文件是否存在且可读')
})
const [diagnostic] = ts.getConfigFileParsingDiagnostics(project)
if (diagnostic) fail(`无法解析 tsconfig.json：${ts.flattenDiagnosticMessageText(diagnostic.messageText, ' ')}`)

const srcFiles = walkFiles(srcDir, f => f.endsWith('.ts') && !f.endsWith('.d.ts'))
const missing = []
const stale = []
const program = ts.createProgram(project.fileNames, project.options)
const output = new Map()
const result = program.emit(undefined, (file, data) => output.set(path.resolve(file), data))
if (result.emitSkipped) fail('无法生成编译产物，请运行 pnpm build 查看错误')

const normalized = text => text.replace(/\r\n/g, '\n')
for (const src of srcFiles) {
  const rel = path.relative(srcDir, src).replace(/\.ts$/, '.js')
  const lib = path.join(libDir, rel)
  if (!fs.existsSync(lib)) {
    missing.push(rel)
    continue
  }
  const expected = output.get(lib)
  if (expected === undefined) fail(`未生成 ${path.join('lib', rel)}，请检查 tsconfig.json`)
  if (normalized(fs.readFileSync(lib, 'utf8')) !== normalized(expected)) stale.push(rel)
}

push('src 下的 TS 文件数 > 0', srcFiles.length > 0, true)
push('每个 src 都有对应的 lib 产物', missing, [])
push('lib 内容与源码编译结果一致', stale, [])
ok('lib/index.js 存在', fs.existsSync(path.join(libDir, 'index.js')))

const bad = report()
if (bad) console.log('提示：先跑 `pnpm build` 再跑套件（或把 lib/ 一起提交）')
process.exit(bad ? 1 : 0)
