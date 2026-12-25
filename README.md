# CP33 人话导览地图（全量 IP 搜刊搜摊 + 黑话翻译 + 虹桥枢纽路线规划）

在线访问：**https://cp33-map.pages.dev**

基于 CP33（COMICUP 33 · 上海国家会展中心，2026.12.26–27，`eventId=7454` / `subEventId=8244`）官方公开场地图数据与 CPP 公开接口构建的高清矢量导览地图，支持 **跟随设备自动切换日间/暗黑模式** 及 **手机 / iPad / PC 三端自适应**。

## 解决官方地图的痛点

1. **全量黑话翻译（535 个专区 100% 实测核对）**：
   - 把官方分区黑话直接翻译成大白话 IP（如「啤酒烧烤」→《世界计划 PJSK》、「百年老店热腾腾」→任天堂宝可梦/喷喷/塞尔达、「蓝色彼岸花」→《鬼灭之刃》、「走近科学」→《石纪元》、「舅舅散步」→《咒术回战》、「凛姐菠萝油」→ADELTA 桥姬/大秽、「肥猫展示录」→《夏目友人帐》、「比例尺」→《死神 BLEACH》等）。
   - 同时内置漫展通用黑话百科（壹贰叁肆伍陆捌、甲乙丙丁、无料、吧唧、自证、切了、街委摊、CP 左右位等）。
2. **搜 IP → 看刊物 → 查铺位 → 定位精图**：
   - 支持直接搜中文原作名、英文简称、角色名、黑话、摊名、社团名，甚至直接搜 `8馆辛78`（自动转 `捌辛78`）。
   - 预置全部 535 个专区的 CPP 实测代表刊物；点击任意摊位通过 Cloudflare Pages Function (`/api/circle-works`) 实时拉取 CPP 公开接口的社团刊物/制品清单（含封面、类型、原作标签与 CPP 直达链接）。
3. **高清矢量四叶草全图 + 单馆 HiDPI 交互地图**：
   - 使用官方 10,745 个摊位精确坐标矢量渲染，缩放再大也不糊；自动标注排号、洗手间、咨询台、更衣室、寄包处、官方集章/NFC 邮票点。
4. **虹桥枢纽方向进离场 + 多目标排线**：
   - 按 CP33 官方分流规则区分 **常服普票（7.1 馆南侧）**、**VIP 票（1/2 馆东北通道免缓冲区）**、**COSER 普票（东登录厅，正对虹桥枢纽）**。
   - 自动优化跨馆顺序与馆内最短步行路径，并内置 15:00 前/后回虹桥枢纽的抄近路方案（1/8 馆东出口步行约 800m 直达虹桥枢纽商圈，或免费「虹桥火车站专线」接驳车）。

## 本地开发与构建

```bash
pnpm install
pnpm run dev
pnpm run build
```

## 部署到 Cloudflare Pages

- **方式 A（推荐，GitHub 直连自动构建）**：在 Cloudflare Dashboard → Workers & Pages → Create → Pages → Connect to Git 选择本仓库：
  - Build command: `pnpm run build`
  - Build output directory: `dist`
  - Pages Functions 目录 `functions/` 会自动随站点部署（提供 `/api/circle-works` 实时刊物接口）。
- **方式 B（CLI / GitHub Actions）**：
  - 本地运行 `pnpm exec wrangler login && pnpm run deploy`，或在仓库 Secrets 中配置 `CLOUDFLARE_API_TOKEN` 与 `CLOUDFLARE_ACCOUNT_ID` 触发 `.github/workflows/deploy.yml`。
