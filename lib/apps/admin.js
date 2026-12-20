/**
 * `#榜单刷新` —— 手动实时拉取 DPS 榜 + 危战榜（仅主人）
 *
 * 2026-12-20 起查询本身已是实时云端（不缓存）；本命令保留为手动拉取 / 测速与排障，
 * `TeamStore.refresh()` 会同时拉两个接口（并发共享，不会重复打站点）。
 *
 * ⚠ 本文件只导出插件类：`src/index.ts` 的加载器取「模块首个导出」当插件类。
 */
import { getPluginConfig, getProxy } from '../components/config.js';
import { COMMANDS, RULES, formatTime } from '../components/constants.js';
import { refresh } from '../model/TeamStore.js';
// @ts-expect-error 框架文件不在 tsc 解析范围，运行时相对 lib/ 解析（见 components/render.ts 文件头 T1 / T2）
import plugin from '../../../../lib/plugins/plugin.js';
import { moduleGateReply } from '../modules/moduleGate.js';
const META = COMMANDS.find(c => c.rules.includes('admin'));
export class MetaAdmin extends plugin {
    constructor() {
        super({
            name: META.name,
            dsc: META.dsc,
            event: 'message',
            priority: getPluginConfig()?.priority
                ? Number(getPluginConfig().priority) + META.priorityOffset
                : 8000 + META.priorityOffset,
            rule: [
                { reg: RULES.admin, fnc: 'handleUpdate', permission: META.permission }
            ]
        });
    }
    /**
     * `#榜单刷新` — 手动实时拉取两份榜单数据
     */
    async handleUpdate(e) {
        if (await moduleGateReply('admin', e))
            return true;
        await e.reply('[Meta] 正在从 mhydps.cn 实时拉取榜单数据...', true);
        const ret = await refresh({ proxy: getProxy() });
        if (!ret.ok) {
            await e.reply(`[Meta] 拉取失败：${ret.error}`, true);
            return true;
        }
        const sec = ((ret.ms || 0) / 1000).toFixed(1);
        await e.reply('[Meta] 拉取完成\n' +
            `DPS ${ret.counts?.teams} 条 · 危战榜 ${ret.counts?.teams2} 条\n` +
            `耗时 ${sec}s · 数据时间 ${formatTime(ret.fetchedAt)}`, true);
        return true;
    }
}
//# sourceMappingURL=admin.js.map