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
- **六维能力雷达**：围绕伤害、击杀、爆头率、生存、胜率、助攻绘制雷达图，按当前筛选范围内的小队最高值归一化，支持对比好友平均或指定好友。
- **好友 1v1 对比**：并排展示两位成员的全项指标、双人雷达叠加以及共同对局记录。
- **对局记录与事件时间线**：拉取 PUBG Telemetry 归档击倒、淘汰、扶起事件；详情弹窗支持按本局好友多选筛选，并自动汇总击倒 / 淘汰 / 扶人 / 被击倒 / 被淘汰 / 被扶次数。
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

---

## 目录结构

```text
.
├── api/
│   └── sync.js          # Vercel Serverless 接口（读写、同步、定时归档、预览代理）
├── lib/
│   ├── pubg.js          # PUBG Steam API 请求与对局解析
│   ├── replay.js        # Telemetry 事件提取与 TDM 死亡统计
│   ├── members.js       # 成员匹配与借号单局归属
│   └── store.js         # Vercel Blob 压缩存档与增量补齐
├── web/
│   ├── index.html       # 页面结构
│   ├── app.js           # 交互、榜单、雷达图、对比与详情弹窗
│   ├── stats.js         # 过滤、日期范围、聚合与指标计算
│   └── style.css        # 深色主题与响应式布局
├── tests/
│   └── stats.test.js    # Node 内置 test runner 单元测试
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
| `CRON_SECRET` | Vercel Cron 调用 `/api/sync` 时的鉴权密钥 |
| `BLOB_READ_WRITE_TOKEN` | Vercel Blob 私有存储读写令牌（存储 `squad-v1.gz` 与 `events/*.gz`） |
| `VERCEL_ENV` | 设为 `preview` 时启用只读预览模式 |

### 本地开发与测试

```bash
npm install
npm test      # 运行单元测试（node --test）
npm start     # 启动本地服务：http://127.0.0.1:4271
```

### Vercel 部署与自动同步

仓库自带 `vercel.json` 与 `.github/workflows/sync.yml`：

- 静态资源输出目录：`web`
- 函数区域：`hnd1`（东京）
- **按需写入**：仅在有新对局、成员改名、赛季变更或补齐 TDM 死亡数时才写入 Vercel Blob，无新数据时跳过 `put` 与 `list`，控制 Hobby 免费额度消耗
- **高频同步（GitHub Actions）**：北京时间每日 `12:00–02:50` 每 10 分钟请求 `/api/sync`（仅归档新对局事件，不扫描 `list`）；需在 GitHub 仓库 `Settings → Secrets and variables → Actions` 配置与 Vercel 相同的 `CRON_SECRET`
- **每日兜底（Vercel Cron）**：`0 20 * * *`（北京时间每日 `04:00`）请求 `/api/sync?sweep=1`，补齐近 14 天可能遗漏的 Telemetry 归档
- 响应头已配置 `Content-Security-Policy`、`X-Content-Type-Options` 与 `Referrer-Policy`

---

> 数据来自 PUBG 官方 API，本项目为非官方网站。如果这个小工具对你的开黑小队有帮助，欢迎点个 Star ⭐
