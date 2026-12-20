/**
 * 启动编排（只读磁盘、不发网络）
 *
 * 只做一件事：`CodexStore`（攻略数据）就位检查 —— `data/gi` 的角色顺序、`_index.json` 的清单。
 *
 * 2026-12-20 用户定：DPS / 危战榜单数据改为**完全实时云端**（不再读写本地缓存），
 * 所以启动时**不再读 `out/teams*.json`**；首次查询会直接向 mhydps.cn 拉取。
 * 这样启动阶段依旧只读本地文件、不发网络，不会拖慢插件加载。
 *
 * **入口只有一个 `initStore(deps)`**：`deps.log` 可注入（套件用），默认全局 `logger`；
 * 任何环节失败只告警不抛错，不阻断插件加载。
 */
import { codexStore } from './CodexStore.js';
/**
 * 启动编排：检查攻略数据并打印状态（**不抛错** —— 任一环节失败都不阻断插件加载）
 *
 * ⚠ **同步函数**（与合并前的 `startup.js` 一致：只读本地文件）；
 *   入口 `index.ts` 里的 `await` 也照样成立。
 *
 * @param deps 依赖（供测试注入）：`log` 默认全局 `logger`
 */
export function initStore(deps = {}) {
    const { log = logger } = deps;
    // 攻略数据（只读磁盘；`listAll()` / `stats()` 都是惰性读，失败各自降级为空）
    let codexTotal = 0;
    let codexFilled = 0;
    try {
        codexTotal = codexStore.listAll().length;
        codexFilled = codexStore.stats().filled;
        log?.info?.(`[Meta] 攻略数据就位：${codexFilled}/${codexTotal} 个角色有内容`);
    }
    catch (err) {
        // 攻略数据读不动只影响攻略内容，不该阻断插件加载
        log?.warn?.(`[Meta] 攻略数据载入失败：${err?.message || err}`);
    }
    // 榜单数据：实时云端模式，启动阶段不读盘也不发网络
    log?.info?.('[Meta] 榜单数据：实时云端模式（不缓存；查询时实时拉取）');
    return { codex: true, codexTotal, codexFilled, loaded: false, dpsLoaded: false, teams: 0, teams2: 0, fetchedAt: 0 };
}
//# sourceMappingURL=startup.js.map