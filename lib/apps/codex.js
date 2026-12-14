/**
 * 攻略命令（**抢占式接管**，设计文档 §5）
 *
 * 接管范围（与 `isCodexCommand()` 一致）：
 *   1. 后缀式 `#胡桃攻略` / `#芙宁娜攻略 辅助` / `#胡桃指南`
 *   2. `#攻略列表` / `#攻略状态`
 * 前缀式与反查入口已移除，不认领；角色解析与练度共用 characterResolver。
 *
 * 优先级 `PREEMPT_PRIORITY`（-100000，写死不可配置）：早于 Atlas 快捷入口（-99999）与
 * genshin「米游社攻略」（50）。`accept()` 认领同一批消息以 break 框架的 accept 循环
 * （否则 miao 的 accept 可能 `return` 掉整条消息）；`accept` 内**只做纯正则判定**。
 *
 * 处理函数返回 `true` = 已处理（框架随后结束全部规则匹配），返回 `false` = 放行。
 *
 * ⚠ 本文件只导出插件类（`src/index.ts` 的加载器取「模块首个导出」）。
 */
import { CODEX_META_RULE, CODEX_SUFFIX_RULE, COPYRIGHT, PREEMPT_PRIORITY, isCodexCommand } from '../components/constants.js';
import { getRenderScale } from '../components/config.js';
import { renderPage } from '../components/render.js';
import { atlasRes } from '../model/AtlasRes.js';
import { codexStore } from '../model/CodexStore.js';
import { miaoRes } from '../model/MiaoRes.js';
import { cropCfg, imageDataUrl, pickPagePortrait } from '../model/ProfileImgRes.js';
import { genshinFontFile } from '../model/genshinFont.js';
import { guideUpdatedDate } from '../model/guideDate.js';
import { filterView, isViewEmpty, parseSuffixQuery } from '../modules/branches.js';
import { moduleOff } from '../modules/moduleGate.js';
import { resolveCharacterMatch } from '../modules/characterResolver.js';
import { listGuidePresets, selectGuidePreset } from '../modules/guidePresets.js';
import { buildCodexView, toPageData, viewToText, withIcons } from '../modules/subViews.js';
// @ts-expect-error 框架文件不在 tsc 解析范围，运行时相对 lib/ 解析（见 components/render.ts 文件头 T1 / T2）
import plugin from '../../../../lib/plugins/plugin.js';
export class MetaCodex extends plugin {
    constructor() {
        super({
            name: 'Meta攻略',
            dsc: '#〈角色或别名〉攻略 [预设] · #攻略列表 / #攻略状态',
            event: 'message',
            // 抢占优先级：早于 Atlas 快捷入口(-99999) 与 genshin「米游社攻略」(50)；写死不可配置
            priority: PREEMPT_PRIORITY,
            rule: [
                { reg: CODEX_SUFFIX_RULE, fnc: 'handleSuffix', permission: 'all' },
                { reg: CODEX_META_RULE, fnc: 'handleMeta', permission: 'all' },
            ]
        });
    }
    /** 抢占：认领攻略类消息（纯正则，无 I/O） */
    async accept(e) {
        // 模块关闭时不认领：放行给 genshin「米游社攻略」/ Atlas 的原有入口（见 modules/moduleGate.ts）
        if (moduleOff('codex'))
            return false;
        return isCodexCommand(e.msg);
    }
    /** `#胡桃攻略` / `#胡桃攻略2` / `#胡桃指南` */
    async handleSuffix(e) {
        // 框架的 accept 不跳过自己的 rule 匹配，所以 handler 也要放行（返回 false = 继续匹配后续规则）
        if (moduleOff('codex'))
            return false;
        const query = parseSuffixQuery(e.msg);
        if (!query)
            return false;
        return await this.replyCharacter(e, query.character, { setIndex: query.setIndex, panelIndex: query.panelIndex, preset: query.preset });
    }
    /** `#攻略列表` / `#攻略状态` */
    async handleMeta(e) {
        if (moduleOff('codex'))
            return false;
        const hit = String(e.msg ?? '').match(CODEX_META_RULE);
        if (!hit)
            return false;
        return hit[1] === '列表' ? await this.replyList(e) : await this.replyStatus(e);
    }
    /** `#攻略 …`（角色分支 / 反查 / 列表 / 状态） */
    // ---------------- 具体回复 ----------------
    /** 角色攻略页（可带模块 / 档位收窄） */
    async replyCharacter(e, keyword, opts) {
        const match = await resolveCharacterMatch(keyword);
        const name = match.name;
        if (!name) {
            await e.reply(match.candidates.length > 1
                ? `[Meta] 「${keyword}」匹配到多个角色：${match.candidates.join('、')}，请使用完整角色名`
                : `[Meta] 没有「${keyword}」的攻略数据`);
            return true;
        }
        const source = codexStore.getGuide(name);
        if (!source) {
            await e.reply(`[Meta] ${name} 的攻略待补充`);
            return true;
        }
        const presets = listGuidePresets(source);
        const requested = opts.preset ?? (opts.setIndex ? String(opts.setIndex) : '');
        const hits = requested
            ? presets.filter((preset, index) => preset.id === requested || preset.name === requested || String(index + 1) === requested)
            : presets.length === 1 ? presets : [];
        if (hits.length !== 1) {
            // 没有指定预设时给普通用户看的话术：先说是谁，再列可直接发送的命令
            // 指定了预设却没命中（不唯一/不存在）时保留原有诊断信息，不在此处改动
            await e.reply(requested
                ? [
                    `[Meta] ${name} ${hits.length > 1 ? '预设匹配不唯一' : `没有「${requested}」预设`}`,
                    `用法：#${name}攻略 <预设>`,
                    `可选预设：${presets.map(preset => `${preset.name}（${preset.id}）`).join('、') || '暂无'}`,
                    ...presets.map(preset => `#${name}攻略 ${preset.name}`)
                ].join('\n')
                : [
                    `[Meta] ${name}`,
                    ...presets.map(preset => `#${name}攻略 ${preset.name}`)
                ].join('\n'));
            return true;
        }
        const guide = selectGuidePreset(source, hits[0]);
        if (!codexStore.isFilled(guide)) {
            await e.reply(`[Meta] ${name} 的攻略待补充`);
            return true;
        }
        let view = buildCodexView(guide, {
            signature: codexStore.getSignature(name),
            weaponTags: codexStore.getWeaponTags()
        });
        if (!view) {
            await e.reply(`[Meta] ${name} 的攻略数据读取失败`);
            return true;
        }
        view = withIcons(view, { character: name });
        if (opts.module || opts.tier) {
            view = filterView(view, { module: opts.module, tier: opts.tier });
            if (isViewEmpty(view)) {
                const what = opts.tier || opts.module || '';
                await e.reply(`[Meta] ${name} 没有「${what}」的内容`);
                return true;
            }
        }
        const notes = [];
        if (presets.length > 1 || requested)
            notes.push(`预设：${hits[0].name}`);
        if (opts.tier)
            notes.push(`仅显示「${opts.tier}」档`);
        return await this.replyPage(e, view, notes, opts.panelIndex ?? null);
    }
    /** 出攻略图；失败回落同源文本 */
    async replyPage(e, view, notes, panelIndex = null) {
        try {
            /*
             * 立绘：**图库优先**，#xx攻略 面板图N 指定了序号就取该张（练度页同口径）。
             * 未指定时：随机取一张「不小于默认立绘」的图；`ratio` 是默认立绘的宽高比，
             * 攻略页与账号无关，只走普通层（不碰 `super-character` 彩蛋层）。
             */
            const hero = pickPagePortrait(view.name, { index: panelIndex ?? undefined, renderScale: getRenderScale() });
            // 来源区「最后更新时间」：取**攻略数据文件在 git 里的最后提交日期**（改 UI/图片不会动它）
            const guideUpdatedAt = guideUpdatedDate(codexStore.dataRoot, view.name);
            const sent = await renderPage(e, 'codex', toPageData(view, {
                copyright: COPYRIGHT,
                renderScale: getRenderScale(),
                portraitSrc: hero.src,
                portraitData: hero.file ? imageDataUrl(hero.file) : '',
                cropCfg,
                genshinFont: genshinFontFile() ?? undefined,
                guideUpdatedAt,
                portraitRatio: hero.ratio,
                portraitBox: hero.box,
                // 元素决定 miao 布局套哪张底图（`elem-pyro` 等）；取不到就交给布局默认
                element: miaoRes.characterElement(view.name) ?? String(atlasRes.entityOf('character', view.name)?.element ?? ''),
                subTitle: notes.length ? notes.join(' · ') : '角色攻略'
            }));
            // 框架的 runtime.render 默认自己把图发出去并返回 true（retType=default）
            if (sent)
                return true;
            throw new Error('渲染结果为空');
        }
        catch (err) {
            logger?.error?.(`[Meta] 攻略图渲染失败：${err?.message ?? err}`);
        }
        await e.reply(viewToText(view));
        return true;
    }
    /** `#攻略 武器 <武器名>` —— 谁推荐了这把武器 */
    /** `#攻略 配队 <角色…>` —— 同时含这些角色的配队 */
    /** `#攻略列表` */
    async replyList(e) {
        const stats = codexStore.stats();
        const names = codexStore.listCharacters();
        const lines = [];
        for (let i = 0; i < names.length; i += 8)
            lines.push(names.slice(i, i + 8).join('、'));
        await e.reply([
            `【Meta 攻略收录】${stats.filled}/${stats.total} 名角色${stats.empty.length ? `（空档：${stats.empty.join('、')}）` : ''}`,
            ...lines,
            '',
            '写法：#〈角色〉攻略（如 #胡桃攻略）'
        ].join('\n'));
        return true;
    }
    /** `#攻略状态` */
    async replyStatus(e) {
        const stats = codexStore.stats();
        const miao = miaoRes.status();
        const atlas = atlasRes.status();
        let miaoLine = `miao：${miao.ok ? '✔' : '✖'} ${miao.root}`;
        if (miao.ok) {
            const c = miaoRes.counts();
            miaoLine += `（立绘 ${c.character} / 武器 ${c.weapon} / 圣遗物 ${c.artifact}）`;
        }
        else {
            miaoLine += `（缺：${miao.missing.join('、')}）`;
        }
        await e.reply([
            '【Meta 攻略状态】',
            `数据版本：${stats.generatedAt ?? '未知'}`,
            `收录：${stats.total} 条（有内容 ${stats.filled} / 空档 ${stats.empty.length}）`,
            miaoLine,
            `Atlas：${atlas.present ? '✔' : '✖'} ${atlas.note}`
        ].join('\n'));
        return true;
    }
    /** 纯文本回复 */
    async replyText(e, text) {
        await e.reply(text);
        return true;
    }
}
//# sourceMappingURL=codex.js.map