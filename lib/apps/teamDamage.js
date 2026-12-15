/**
 * `#队伍伤害` —— 直接回复队伍伤害计算站的链接
 *
 * 2026-12-15 用户定：旧的整队伤害模拟（`#队伍伤害<N> 胡桃 行秋 夜兰 钟离 [暴击+20 …]`，
 * 实现在已删除的 `src/modules/teamDamage.ts`）不再由本插件承担，入口只做**跳板**：
 * 回一条 `https://cs.gensri.wiki/`，把算队伍的事交给站点。
 *
 * ⚠ 只认**裸命令**（`RULES.teamDamage` = `^#队伍伤害$`）：带参数的旧写法不接，
 *   免得让人以为"算了其实没算"。
 *
 * ⚠ 本文件只导出插件类：`src/index.ts` 的加载器取「模块首个导出」当插件类。
 */
import { COMMANDS, RULES } from '../components/constants.js';
import { getPluginConfig } from '../components/config.js';
import { moduleGateReply } from '../modules/moduleGate.js';
// @ts-expect-error 框架文件不在 tsc 解析范围，运行时相对 lib/ 解析（见 components/render.ts 文件头 T1 / T2）
import plugin from '../../../../lib/plugins/plugin.js';
const META = COMMANDS.find(c => c.rules.includes('teamDamage'));
/** 队伍伤害计算站 */
export const TEAM_DAMAGE_SITE = 'https://cs.gensri.wiki/';
export class MetaTeamDamage extends plugin {
    constructor() {
        super({
            name: META.name,
            dsc: META.dsc,
            event: 'message',
            priority: getPluginConfig()?.priority
                ? Number(getPluginConfig().priority) + META.priorityOffset
                : 8000 + META.priorityOffset,
            rule: [
                { reg: RULES.teamDamage, fnc: 'handleTeamDamage', permission: META.permission }
            ]
        });
    }
    /** `#队伍伤害` — 回计算站链接（不联网、不算伤害） */
    async handleTeamDamage(e) {
        if (await moduleGateReply('teamDamage', e))
            return true;
        await e.reply(TEAM_DAMAGE_SITE);
        return true;
    }
}
//# sourceMappingURL=teamDamage.js.map