<div align="center">

# PUBG Squad Stats

**面向好友小队的 PUBG（Steam）战绩仪表盘**

零前端框架 · 原生 ES Modules · Vercel Serverless + Blob 自动归档

[在线预览](https://pubg.huopijiu.com) · [功能特性](#功能特性) · [界面预览](#界面预览) · [本地运行与部署](#本地运行与部署)

![Node.js](https://img.shields.io/badge/Node.js-ESM-339933?logo=node.js&logoColor=white)
![Vercel](https://img.shields.io/badge/Deploy-Vercel-000000?logo=vercel&logoColor=white)
![PUBG API](https://img.shields.io/badge/Data-PUBG_API-FFBC27)

</div>

---

## 界面预览

### 战绩总览 & 好友排行榜

![战绩总览](docs/home.png)

![好友排行榜与能力雷达](docs/leaderboard.png)

### 好友 1v1 对比 & 对局事件详情

| 好友对比与共同对局 | 对局战绩与关键事件时间线 |
| :---: | :---: |
| ![好友对比](docs/compare.png) | ![对局详情](docs/detail.png) |

---

## 功能特性

- **战绩总览与排行榜**：汇总场次、胜场、胜率、K/D、场均击杀、场均伤害与**分均伤害**，点击任意表头即可排序。
- **六维能力雷达**：按当前筛选范围内的小队最高值归一化。默认对比有对局成员的均值（含当前玩家）。展开「好友平均」可叠加多位好友的雷达图，或只对比所选好友的均值。
- **玩家档案**：查看个人在各地图上的停留热力、首次落点和转移路线，按使用率、击杀、伤害或命中率查看常用枪械排行。支持双人枪械、指标、雷达对比和共同对局查询。
- **单局详情**：独立页面展示成绩、小队路线和战斗记录。可按好友、武器、交火、伤害、淘汰、击倒和救援筛选，点选有位置的事件可在地图和列表间联动。展开交火或关联的伤害、击倒、淘汰事件可查看双方枪械、开火、命中、中头与伤害。
- **战术地图**：支持分层查看密室、滑翔机、固定车点、地下通道等点位。点位来自 [PUBGIntel](https://www.pubgintel.com/pubg-maps) 与 [ziphow](https://github.com/ziphow/pubg-map-toolkit)，快照日期为 2026-12-27，刷新情况随游戏版本和规则变化。艾伦格、米拉玛、泰戈和荣都附带 10m/50m 等高线图层与高程数据，来自 [pubgtopo](https://github.com/withfinesse/pubg-topographic-maps)（MIT）。开启「迫击炮测距」后选择 A、B 两点，可拖动端点查看方位角、平面距离、高低差及基于抛物线的高差修正射程。
- **小队路线**：标准匹配和排位的单局详情使用 [PUBG 官方地图](https://github.com/pubg/api-assets/tree/master/Assets/Maps) 展示同队玩家的落地后位置采样，召回后分段。点击队员查看个人路线，支持拖动、滚轮和双指缩放。里程取步行、载具和游泳距离之和。旧对局首次查看时按需补存仍可获取的路线。
- **团队淘汰赛（TDM）真实死亡数**：根据淘汰事件逐次累计死亡次数，补齐接口默认缺少的 TDM 死亡统计。
- **多维筛选与可分享链接**：默认合并统计标准匹配与排位，自定义房间与街机独立统计；支持按地图和北京时间日期（全部、今天、昨天、近 7 天、近 14 天、单日或自定义区间）筛选，筛选条件会写入 URL 参数。
- **借号单局归属**：支持通过 `matchAccounts` 将借用账号在指定对局中的战绩与事件归属到已有小队成员。
- **只读预览环境**：Vercel Preview 部署（`VERCEL_ENV=preview`）自动从线上接口只读拉取数据，无需配置生产密钥。

## 指标口径

| 指标 | 计算方式 |
| --- | --- |
| 胜率 | `胜场 / 对局数 × 100%` |
| K/D | `总击杀 / 死亡次数`（无死亡时显示击杀数；TDM 按事件统计，缺失时显示 `—`） |
| 场均伤害 | `总伤害 / 对局数` |
| **分均伤害** | `总伤害 / (总生存秒数 / 60)`（按生存时长加权，避免提前阵亡拉低或拉高均值；零时长显示 `—`） |
| 爆头率 | `总爆头击杀 / 总击杀 × 100%` |
| 枪械使用率 | 当前筛选范围内使用该枪的对局数 / 有枪械档案的对局数。开火、命中、击倒或淘汰均可计入，同一把枪每局只计一次 |
| 枪械命中率 | 命中敌人的发数 / 开火发数。按玩家、枪械和 attackId 关联开火与伤害事件，同一发命中多颗弹丸只计一次。含打中倒地敌人的补枪，排除友伤和自伤。跨局仅累计有完整逐发记录的枪械数据 |
| 单次交火 | 以两人之间至少一次有效枪伤为依据，相邻命中间隔达到 8 秒就分段。首尾各纳入 2 秒内的开火，遇击倒、淘汰、救起截断。命中率为命中对方的发数 / 该时段全部开火发数。多人混战的时段可能重叠，打空的子弹无法判定目标。延迟淘汰关联原击倒时段 |
| 停留热力 | 按落地后相邻位置采样的时间差加权，召回和超过 30 秒的采样中断分段统计 |

---

## 目录结构

```text
.
├── api/
│   └── sync.js          # Vercel Serverless 接口（读写、按需同步、预览代理）
├── lib/
│   ├── pubg.js          # PUBG Steam API 请求与对局解析
│   ├── replay.js        # Telemetry 事件提取与 TDM 死亡统计
│   ├── members.js       # 成员匹配与借号单局归属
│   └── store.js         # Vercel Blob 压缩存档与增量补齐
├── web/
│   ├── index.html       # 页面结构
│   ├── app.js           # 导航、榜单、对比与单局详情
│   ├── radar.js         # 多人能力雷达
│   ├── profile.js       # 个人热力图与枪械排行
│   ├── combat.js        # 战斗筛选与地图联动
│   ├── map.js           # 米制坐标、缩放与触控
│   ├── routes.js        # 小队路线
│   ├── tactical.js      # 战术图层与测距
│   ├── locations.js     # 点位数据与来源
│   ├── stats.js         # 过滤、日期范围、聚合与指标计算
│   └── style.css        # 深色主题与响应式布局
├── tests/
│   ├── analysis.test.js # 枪械、停留时间、点位和测距测试
│   └── stats.test.js    # 战绩统计与归属测试
├── docs/                # README 截图
├── local.js             # 本地静态资源与 API 开发服务
└── vercel.json          # Vercel 部署、区域、定时任务与 CSP 配置
```

---

## 本地运行与部署

### 环境变量

| 变量名 | 说明 |
| --- | --- |
| `PUBG_API_KEY` | [PUBG Developer Portal](https://developer.pubg.com/) 申请的 API Key |
| `SQUAD_ADMIN` | 管理好友名单（添加 / 移除）的口令 |
| `R2_ACCOUNT_ID` | Cloudflare R2 Account ID |
| `R2_BUCKET` | Cloudflare R2 Bucket 名称（存储 `squad-v1.gz`、`profiles-v1.gz` 与合并后的 `replays/*.gz`） |
| `R2_ACCESS_KEY_ID` | Cloudflare R2 API Token Access Key ID（Object Read & Write） |
| `R2_SECRET_ACCESS_KEY` | Cloudflare R2 API Token Secret Access Key |
| `STEAM_API_KEY` | 可选：Steam Web API Key（用于显示已绑定成员的在线 / 正在玩 PUBG 状态） |
| `VERCEL_ENV` | 设为 `preview` 时启用只读预览模式 |

### 本地开发与测试

```bash
npm install
npm test      # 运行单元测试（node --test）
npm start     # 启动本地服务：http://127.0.0.1:4271
```

### Vercel 部署与自动刷新

无需配置任何定时任务或额外 Secret，部署 `vercel.json` 即可：

- 静态资源输出目录：`web`
- 函数区域：`hnd1`（东京）
- **打开即刷 + 停留每 10 分钟自动刷新**：访问页面时先秒开缓存数据，若距上次更新超过 10 分钟则在后台静默同步；停留在页面或切回标签页时同样每 10 分钟检查一次。
- **按需写入**：仅在有新对局、成员改名、赛季变更或补齐 TDM 死亡数时才写入 Cloudflare R2，无新数据时不消耗写入额度；每场对局合并为单个 `replays/*.gz` 文件，大幅降低请求次数；手动点击「同步战绩」可随时强制检查（15 秒防抖）。
- 响应头已配置 `Content-Security-Policy`、`X-Content-Type-Options` 与 `Referrer-Policy`

---

> 数据来自 PUBG 官方 API，本项目为非官方网站。如果这个小工具对你的开黑小队有帮助，欢迎点个 Star ⭐
