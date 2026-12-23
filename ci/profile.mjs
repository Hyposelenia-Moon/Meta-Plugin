/**
 * Yunzai-Plugin-CI 的插件侧配置（契约见 Yunzai-Plugin-CI 的 `docs/契约.md`，schema 固定为 1）
 *
 * 这里只声明「环境怎么搭」，不承载业务断言——断言都在 `test/e2e/`，单测仍在 `test/*.test.mjs`。
 */
export default {
  schema: 1,

  /*
   * companion 插件（会被装进 `<bot>/plugins/<dir>`）
   *
   * - miao-plugin：`#练度查询` 的面板数据来源，`MiaoProfile.ts` 找不到它就直接回
   *   「面板功能需要配套插件」。分支是 `master`（上游不是 `main`），跟最新、不固定 SHA。
   * - Atlas-Plugin：图鉴实体与图标兜底。它的 `tool/Hesperides/Hesperides` 是 git **子模块**
   *   （`.gitmodules` 里指向 `AxiuCN/Hesperides.git`），必须 `submodules: true`，
   *   否则 `AtlasRes` 读到空目录，图鉴相关断言只能跳过。
   */
  companions: [
    { repo: 'https://github.com/yoimiya-kokomi/miao-plugin', ref: 'master', dir: 'miao-plugin' },
    { repo: 'https://github.com/AxiuCN/Atlas-Plugin', ref: 'master', dir: 'Atlas-Plugin', submodules: true },
  ],

  /*
   * 显式固定插件运行配置：所有 e2e 场景都断言「联网关闭」的行为，不能依赖
   * config/config.yaml.example 的默认值（将来默认值或 CI 配置调整都会让离线场景静默失真）。
   */
  pluginConfig: 'ci/config',

  /*
   * 本插件不读框架 `config/config/`，目录靠环境变量定位（`miaoPaths.ts` / `AtlasRes.ts` 的探测顺序里
   * 这两个变量优先级最高），所以用 `env` 而不是 `config`。占位符由 runner 替换。
   */
  env: {
    META_MIAO_DIR: '${APP_ROOT}/plugins/miao-plugin',
    META_ATLAS_DIR: '${APP_ROOT}/plugins/Atlas-Plugin',
  },

  /*
   * 合成测试身份。练度查询的账号走 miao 绑定，CI 里没有真实米游社账号，
   * 因此相关场景只验证「未绑定时给什么提示」，不碰真实数据。
   */
  identity: {
    selfId: '10000001',
    masterId: '10000002',
    groups: [
      {
        id: '200000001',
        name: 'CI 测试群',
        members: [
          { id: '10000002', nickname: '主人', role: 'owner' },
          { id: '10000003', nickname: '测试用户', role: 'member' },
        ],
      },
    ],
    friends: [{ id: '10000003', nickname: '测试用户' }],
  },

  e2e: {
    dirs: ['test/e2e'],
    /*
     * 攻略页出图要起 puppeteer 截图，比纯文本命令慢得多：Windows 上冷启动一次常在 10 秒以上。
     * 默认 60s/10s 对渲染场景偏紧，这里放宽到 90s/30s。
     */
    timeouts: { scenario: 90000, expect: 30000 },
  },
}
