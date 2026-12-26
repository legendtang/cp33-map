export const APP_VERSION = 'v3.9';
export const APP_VERSION_STORAGE_KEY = 'cp33_seen_version_v1';

export const APP_CHANGELOG: Array<{ version: string; summary: string; bullets: string[] }> = [
  {
    version: 'v3.9',
    summary: '默认只看 CP33/近期新刊 · 现场购物车预算与已切 · 地图一步打卡去下摊',
    bullets: [
      '2×2 拼图和摊内刊物默认优先只看「CP33 / 近期在售新刊」，自动挡掉古早完售旧本（可一键切「全部历史」并翻页加载超过 30 件）',
      '逛摊购物车支持记预估价格（自动算总预算/已花）、标「已切/售罄」与备注（开摊时间/自证/场取暗号）',
      '地图顶部新增「单手实战导览条」，点一下自动打卡当前站并定位下一站；清空路线加二次确认与一键撤销',
      '新增版本号显示、更新日志提示、以及 Telegram/社交分享大图卡片与 SEO 优化',
    ],
  },
  {
    version: 'v3.8',
    summary: '2×2 拼图轮换 · 实时热度 · 超级长图适宽防重载 · PWA 离线可用',
    bullets: [
      '摊位卡片升级自适应 2×2 拼图，支持单张直开预览、单卡/全局快速轮换与热度优先排序',
      '长图自动适宽阅读并走 OSS WebP 分级缩放，修复 2 万像素长图放大重载问题',
      '支持添加到手机主屏幕（PWA），进馆断网也能离线查 10,745 摊与逛展路线',
    ],
  },
];
