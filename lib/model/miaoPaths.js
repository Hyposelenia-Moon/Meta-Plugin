/**
 * miaoPaths — miao-plugin 路径的唯一解析入口（P4，2026-11-29）
 *
 * miao-plugin 是**必需依赖**（面板 / 立绘 / 图标 / 布局 / 字体都来自它），而它可能被装成
 * 别的目录名（阿修 fork / 自定义部署），所以定位按"能力判定"兜底扫描 `plugins/*`。
 * 以前 `MiaoPanel` / `MiaoRes` / `ProfileImgRes` / `render` / `genshinFont` / `apps/grade`
 * 各自拼一套路径，这份文件把口径收到一处：
 *
 *   插件目录优先级：`META_MIAO_PLUGIN` → `META_MIAO_DIR` → 配置 `miaoPluginDir`
 *                  → `<bot>/plugins/miao-plugin` → `<bot>/miao-plugin` → 扫描 `plugins/*`
 *   资源目录 = `<插件目录>/resources`
 *
 * `META_MIAO_DIR` 历史上有两种写法（插件根 / 直接给 resources），这里统一按**插件根**解释，
 * 传 `.../miao-plugin/resources` 时会被还原成插件根。
 */
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { botRoot } from '../dir.js';
import { loadConfig } from '../components/config.js';
/** 渲染 HTML 到 bot 根的层级（`temp/html/<插件名>/<app>/<tpl>/` → 5 层） */
const TEMPLATE_DEPTH = '../../../../../';
/**
 * 目录"像不像 miao-plugin"（能力判定，不看目录名）
 *
 * `models/index.js` 是导入入口；再要一个 miao 特有的资源/应用目录，避免误判其它插件。
 */
function looksLikeMiao(dir) {
    return fs.existsSync(path.join(dir, 'models', 'index.js')) &&
        (fs.existsSync(path.join(dir, 'resources', 'meta-gs')) ||
            fs.existsSync(path.join(dir, 'apps', 'profile')));
}
/** `plugins/*` 里所有目录（扫描用；读不到就返回空数组） */
function pluginDirs() {
    const base = path.join(botRoot, 'plugins');
    try {
        return fs.readdirSync(base, { withFileTypes: true })
            .filter(d => d.isDirectory())
            .map(d => path.join(base, d.name));
    }
    catch {
        return [];
    }
}
/** 环境变量给的是插件根还是 resources 目录，都能落到插件根 */
function toPluginRoot(value) {
    const dir = path.resolve(value);
    return path.basename(dir).toLowerCase() === 'resources' ? path.dirname(dir) : dir;
}
/**
 * 本机 miao-plugin 目录（找不到返回空串）
 *
 * 可用 `META_MIAO_PLUGIN` / `META_MIAO_DIR` 环境变量或配置 `miaoPluginDir` 覆盖。
 */
export function miaoPluginDir() {
    const cfg = loadConfig();
    const candidates = [
        String(process.env.META_MIAO_PLUGIN || ''),
        String(process.env.META_MIAO_DIR || ''),
        String(cfg.miaoPluginDir || '').trim(),
        path.join(botRoot, 'plugins', 'miao-plugin'),
        path.join(botRoot, 'miao-plugin')
    ];
    for (const p of candidates) {
        if (!p)
            continue;
        const dir = toPluginRoot(p);
        if (looksLikeMiao(dir))
            return dir;
    }
    // 兜底：目录名被改过（fork / 自定义）时按能力找
    for (const dir of pluginDirs()) {
        const name = path.basename(dir).toLowerCase();
        if (name.includes('meta') || name.includes('atlas') || name.includes('mhydps'))
            continue;
        if (looksLikeMiao(dir))
            return dir;
    }
    return '';
}
/** miao 的 resources 目录（插件没装时仍是可拼路径，调用方自行判存在） */
export function miaoResourcesDir() {
    return path.join(miaoPluginDir() || path.join(botRoot, 'plugins', 'miao-plugin'), 'resources');
}
/**
 * 模板里可用的 miao 资源 URL 前缀
 *
 * 渲染 HTML 落在 `<bot>/temp/html/<插件名>/<app>/<tpl>/`，到 bot 根是 5 层 `../`；
 * miao 在 bot 根下时返回这种相对前缀，页面按相对路径直接引用（与 miao 自己一致）。
 * miao 不在 bot 根下（开发工作区 / 图库在别的盘）时返回 `file://` 前缀 —— 页面本身是
 * `file://` 打开的，同 scheme 引用可正常显示。
 */
export function miaoResUrlPrefix() {
    const rel = path.relative(botRoot, miaoResourcesDir());
    if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) {
        return pathToFileURL(miaoResourcesDir()).href;
    }
    return `${TEMPLATE_DEPTH}${rel.split(path.sep).join('/')}`;
}
//# sourceMappingURL=miaoPaths.js.map