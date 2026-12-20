/**
 * TeamStore — 榜单数据的实时拉取（2026-12-20 用户定：改为完全实时，移除本地缓存）
 *
 * 数据源（见 components/constants.ts 的 API_PATH）：
 *   /api/teams   —— DPS 数据库配队收录
 *   /api/teams2  —— 危战榜单
 * 两个接口都是「一次返回全量」。现在的策略是：
 *   · **每次查询都实时向云端拉取**（只拉当前查询需要的那一个接口：DPS 拉 teams，危战拉 teams2）；
 *   · **不落盘、不读盘、不做 TTL 缓存**：`out/teams.json` / `out/teams2.json` / `out/meta.json` 不再读写；
 *   · 拉取失败直接返回错误（不再回退旧快照）—— 状态页 / 失败文案由调用方展示；
 *   · 同一次进程内同一接口的**并发**请求共享一个 inflight promise（只是避免同时重复打站点，
 *     不是缓存；下一次查询仍会重新拉取）；
 *   · 拉到的数据只留在内存快照里给当次查询用（`getSnapshot()`），进程重启即空。
 *
 * 立绘缓存仍保留在 `AvatarStore`（`out/avatar/`），`dataDir` 继续由它派生。
 * `META_DATA_DIR` 仅用于把 `dataDir` 重定向到套件临时目录（回归套件用）。
 */
import path from 'node:path';
import { getDpsTimeoutMs } from '../components/config.js';
import { API_PATH, SITE_ORIGIN } from '../components/constants.js';
import { outDir } from '../dir.js';
import { fetchJson } from './MhydpsClient.js';
/**
 * 运行时数据目录（**未跟踪的 `out/`**）
 *
 * 2026-12-20 起本模块不再在这里落盘（DPS/危战数据改为实时云端）；`dataDir` 仍导出给
 * `AvatarStore`（立绘缓存）派生，`META_DATA_DIR` 仍可重定向（套件用）。
 */
export const dataDir = process.env.META_DATA_DIR
    ? path.resolve(process.env.META_DATA_DIR)
    : outDir;
/** 内存状态（仅保存本进程最近一次实时拉取到的数据） */
const state = {
    teams: [],
    teams2: [],
    meta: { fetchedAt: 0, teams: 0, teams2: 0, source: SITE_ORIGIN }
};
/** 依赖注入的 fetcher（套件用；null = 走真实 fetchJson） */
let fetcherOverride = null;
/** 注入 fetcher（回归套件用）；传 null 恢复真实网络实现 */
export function setFetcher(fn) {
    fetcherOverride = fn;
}
/** 进行中的拉取（同一接口并发共享一次请求；本次请求结束即删除，**不是**缓存） */
const inflight = new Map();
/** 数字兜底 */
function num(value) {
    const n = Number(value);
    return Number.isFinite(n) ? n : 0;
}
/** 单次请求超时（毫秒） */
function timeoutMsFromConfig() {
    return getDpsTimeoutMs();
}
/** 记录是否可用：是对象且有非空 `members`（站点侧偶有半成品记录混在列表里） */
function isTeamLike(t) {
    if (t === null || typeof t !== 'object')
        return false;
    const members = t.members;
    return Array.isArray(members) && members.length > 0;
}
/** 成员列表：只认有 `charId` 的项，命座缺失按 0 */
function membersOf(raw) {
    if (!Array.isArray(raw))
        return [];
    return raw
        .filter((m) => m !== null && typeof m === 'object' && Boolean(m.charId))
        .map(m => ({ charId: String(m.charId).trim(), constellation: num(m.constellation) }));
}
/**
 * 归一化 /api/teams 记录
 * 只保留查询与渲染用得上的字段，剔除站点侧的编辑态字段（user 等）
 */
export function normalizeTeams(raw) {
    if (!Array.isArray(raw))
        throw new Error('/api/teams 返回结构异常：应为数组');
    return raw
        .filter(isTeamLike)
        .map(t => ({
        id: String(t.id ?? ''),
        damage: num(t.damage),
        // 站点口径：cost = limitcost + normalcost（实测 1394/1394 成立）
        cost: num(t.cost),
        limitcost: num(t.limitcost),
        normalcost: num(t.normalcost),
        clean: t.clean === true,
        lvl: t.lvl === true,
        confirm: t.confirm !== false,
        tags: Array.isArray(t.tags) ? t.tags.filter(Boolean).map(v => String(v)) : [],
        // 站点 API 给 `video_url`；兼容历史缓存/夹具里的归一化 `video`（两种都认）
        video: String(t.video_url || t.video || ''),
        info: String(t.info || ''),
        members: membersOf(t.members)
    }));
}
/**
 * 归一化 /api/teams2 记录（危战榜单：多 version / boss / speed 字段）
 */
export function normalizeTeams2(raw) {
    if (!Array.isArray(raw))
        throw new Error('/api/teams2 返回结构异常：应为数组');
    return raw
        .filter(isTeamLike)
        .map(t => ({
        id: String(t.id ?? ''),
        speed: num(t.speed),
        ver: String(t.ver || ''),
        boss: num(t.boss),
        cost: num(t.cost),
        limitcost: num(t.limitcost),
        normalcost: num(t.normalcost),
        clean: t.clean === true,
        lvl: t.lvl === true,
        confirm: t.confirm !== false,
        // 同 normalizeTeams：API 是 `video_url`，归一化/历史缓存里是 `video`，两个都认
        video: String(t.video_url || t.video || ''),
        members: membersOf(t.members)
    }));
}
/** 当前快照（只读语义，调用方不要改数组内容） */
export function getSnapshot() {
    return state;
}
/** 数据条目统计（状态页用；只反映本进程最近一次实时拉取到的条数） */
export function getCounts() {
    return { teams: state.teams.length, teams2: state.teams2.length };
}
/** 数据时间与上次拉取年龄（状态页与查询页脚用） */
export function dataInfo() {
    const fetchedAt = state.meta.fetchedAt;
    return {
        fetchedAt,
        ageMs: fetchedAt ? Date.now() - fetchedAt : NaN,
        source: state.meta.source || SITE_ORIGIN
    };
}
/** 实时拉取一个接口（只更新内存状态，不写盘；失败返回错误、不改动已有内存数据） */
async function fetchOne(kind, opts) {
    const existing = inflight.get(kind);
    if (existing)
        return await existing;
    const task = (async () => {
        const started = Date.now();
        try {
            const timeoutMs = opts.timeoutMs || timeoutMsFromConfig();
            const fetcher = fetcherOverride || ((p, o) => fetchJson(p, o));
            const raw = await fetcher(API_PATH[kind], { proxy: opts.proxy, timeoutMs });
            const normalized = kind === 'teams' ? normalizeTeams(raw) : normalizeTeams2(raw);
            if (kind === 'teams' && !normalized.length) {
                throw new Error('/api/teams 返回空列表，站点可能改版或数据被清空');
            }
            const fetchedAt = Date.now();
            if (kind === 'teams')
                state.teams = normalized;
            else
                state.teams2 = normalized;
            state.meta = {
                fetchedAt,
                teams: state.teams.length,
                teams2: state.teams2.length,
                source: SITE_ORIGIN
            };
            return { ok: true, kind, ms: Date.now() - started, fetchedAt };
        }
        catch (err) {
            const message = err?.message || String(err);
            logger?.warn?.(`[Meta] 实时拉取 ${kind === 'teams' ? 'DPS 榜单' : '危战榜单'} 失败：${message}`);
            return { ok: false, kind, error: message, ms: Date.now() - started };
        }
        finally {
            inflight.delete(kind);
        }
    })();
    inflight.set(kind, task);
    return await task;
}
/**
 * 实时拉取榜单数据（**每次调用都会真实请求云端**，不做任何缓存判断）
 *
 * @param opts.need 只拉需要的一份：`teams`（DPS）/ `teams2`（危战）/ `both`（手动刷新）
 */
export async function ensureFresh(opts = {}) {
    const need = opts.need || 'both';
    const kinds = need === 'both' ? ['teams', 'teams2'] : [need];
    const started = Date.now();
    const results = await Promise.all(kinds.map(kind => fetchOne(kind, opts)));
    const failed = results.find(r => !r.ok);
    return {
        // 实时模式下没有"命中缓存不刷新"的分支；保留字段与旧调用方兼容
        refreshed: true,
        ok: !failed,
        error: failed?.error,
        ms: Date.now() - started
    };
}
/**
 * 手动刷新（`#榜单刷新`）：**同时实时拉取**两份数据并返回条数/耗时
 *
 * 与 `ensureFresh({ need: 'both' })` 等价，只是返回形状沿用旧接口（含 counts / fetchedAt）。
 */
export async function refresh(opts = {}) {
    const started = Date.now();
    const ret = await ensureFresh({ ...opts, need: 'both' });
    if (!ret.ok)
        return { ok: false, error: ret.error, ms: Date.now() - started };
    return {
        ok: true,
        counts: { teams: state.teams.length, teams2: state.teams2.length },
        fetchedAt: state.meta.fetchedAt,
        ms: Date.now() - started
    };
}
/** 清空内存状态（测试用；不写盘、也没有盘可读） */
export function resetStore() {
    state.teams = [];
    state.teams2 = [];
    state.meta = { fetchedAt: 0, teams: 0, teams2: 0, source: SITE_ORIGIN };
    inflight.clear();
}
//# sourceMappingURL=TeamStore.js.map