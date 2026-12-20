/**
 * 攻略数据仓库（**只读**）
 *
 * 数据来源（全部在 `data/` 下，随插件分发）：
 *   `gi/_order.json`         角色展示顺序（131 条，含空档）
 *   `gi/<角色>.json`         单个角色攻略（`v2` 为结构化六模块；`sections` 是旧文本层，暂不使用）
 *   `gi/_signature.json`     专武表：`{ 角色: { 专武: '名' | ['名', …], 实际: … } }`
 *   `gi/_weapon-tags.json`   武器标签：`{ 活动: ['名', …] }`
 *   `_index.json`            权威清单与覆盖统计（`characters/weapons/artifacts` 均为名字数组）
 *
 * 约定：
 *   1. **只读**：本模块绝不写 `data/`（`data/` 是 tracked，写入会被 `#强制更新` 抹掉，见设计文档 §13.2 C7）；
 *   2. 数据根可注入（测试用临时目录），默认取 `dir.ts` 的 `dataDir`；
 *   3. 读取带缓存：以 `(mtimeMs, size)` 作签名，文件一变即失效；
 *   4. 空档角色（`meta` 全空，如 米提亚 / 瓦列里）：**不进列表**，但 `isFilled()` 为 false 供调用方回「攻略待补充」（§13.1 B12）。
 */
import fs from 'node:fs';
import path from 'node:path';
import { dataDir } from '../dir.js';
import { listGuidePresets } from '../modules/guidePresets.js';
export class CodexStore {
    /** 数据根（`data/gi`） */
    root;
    /** 角色顺序（惰性载入，文件变更后由 `invalidate()` 清掉） */
    order = null;
    signatures = null;
    weaponTags = null;
    index = null;
    cache = new Map();
    constructor(root = path.join(dataDir, 'gi')) {
        this.root = root;
    }
    /** 数据根（套件与状态页展示用） */
    get dataRoot() {
        return this.root;
    }
    fileOf(name) {
        return path.join(this.root, `${name}.json`);
    }
    /** 文件签名：`mtime:size`；不存在返回 `missing` */
    sigOf(file) {
        try {
            const st = fs.statSync(file);
            return `${st.mtimeMs}:${st.size}`;
        }
        catch {
            return 'missing';
        }
    }
    readJson(file, fallback) {
        try {
            return JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
        }
        catch (err) {
            logger?.warn?.(`[Meta] 读取 ${path.basename(file)} 失败：${err?.message || err}`);
            return fallback;
        }
    }
    /** 清空所有缓存（更新数据后调用；`getGuide` 也会按签名自行失效） */
    invalidate() {
        this.order = null;
        this.signatures = null;
        this.weaponTags = null;
        this.index = null;
        this.cache.clear();
    }
    /** `_order.json` 的全部角色名（含空档），保持文件顺序 */
    listAll() {
        if (!this.order) {
            const raw = this.readJson(path.join(this.root, '_order.json'), []);
            this.order = Array.isArray(raw) ? raw.map(n => String(n ?? '').trim()).filter(Boolean) : [];
        }
        return this.order;
    }
    /**
     * 有攻略内容的角色（不含空档），保持 `_order.json` 顺序
     * 列表类命令用这个（§13.1 B12）
     */
    listCharacters() {
        return this.listAll().filter(name => this.isFilled(name));
    }
    /** 单个角色攻略（带签名缓存）；不存在或解析失败返回 null */
    getGuide(name) {
        const key = String(name ?? '').trim();
        if (!key)
            return null;
        const file = this.fileOf(key);
        const sig = this.sigOf(file);
        const hit = this.cache.get(key);
        if (hit && hit.sig === sig)
            return hit.guide;
        const guide = sig === 'missing' ? null : this.readJson(file, null);
        this.cache.set(key, { sig, guide });
        return guide;
    }
    /** 角色是否有攻略内容：`meta` 任一字段非空即视为有（与维护者流水线同一口径） */
    isFilled(nameOrGuide) {
        const guide = typeof nameOrGuide === 'string' ? this.getGuide(nameOrGuide) : nameOrGuide;
        if (!guide)
            return false;
        return listGuidePresets(guide).some(preset => Object.values(preset.meta).some(v => String(v ?? '').trim().length > 0));
    }
    /** 某角色的专武表（`{ 专武, 实际 }`）；无记录返回 null */
    getSignature(name) {
        const key = String(name ?? '').trim();
        if (!key)
            return null;
        const all = this.allSignatures();
        const hit = all[key];
        return (hit && typeof hit === 'object') ? hit : null;
    }
    /** 全量专武表（`gi/_signature.json`） */
    allSignatures() {
        if (!this.signatures) {
            this.signatures = this.readJson(path.join(this.root, '_signature.json'), {});
        }
        return this.signatures;
    }
    /** 武器标签表（`gi/_weapon-tags.json`，如 `{ 活动: [...] }`） */
    getWeaponTags() {
        if (!this.weaponTags) {
            this.weaponTags = this.readJson(path.join(this.root, '_weapon-tags.json'), {});
        }
        return this.weaponTags;
    }
    /** 索引（`data/_index.json`，在数据根的上一级） */
    getIndex() {
        if (!this.index) {
            this.index = this.readJson(path.join(this.root, '..', '_index.json'), {});
        }
        return this.index;
    }
    /** 数据现状（状态页 / 套件） */
    stats() {
        const all = this.listAll();
        const empty = all.filter(name => !this.isFilled(name));
        return {
            total: all.length,
            filled: all.length - empty.length,
            empty,
            generatedAt: this.getIndex().generatedAt ?? null
        };
    }
    /**
     * 关键词 → 标准角色名（**只做精确 / 去空白 / 包含**；别名解析不在这里，
     * 统一走 Atlas 别名门面 `AliasRes`，见 `modules/characterResolver.ts`）
     *
     * 匹配顺序：精确 → 去掉空格后的精确 → 唯一包含命中 → null
     * 多个包含命中（歧义）同样返回 null，由调用方回「匹配到多个角色」
     */
    findCharacter(keyword) {
        const raw = String(keyword ?? '').trim();
        if (!raw)
            return null;
        const all = this.listAll();
        if (all.includes(raw))
            return raw;
        const squeeze = (s) => s.replace(/\s+/g, '');
        const key = squeeze(raw);
        const exact = all.find(name => squeeze(name) === key);
        if (exact)
            return exact;
        const hit = all.filter(name => squeeze(name).includes(key));
        return hit.length === 1 ? hit[0] : null;
    }
}
/** 插件运行期共用的实例（数据根取 `data/gi`） */
export const codexStore = new CodexStore();
//# sourceMappingURL=CodexStore.js.map