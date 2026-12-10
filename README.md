# Stick Ranger Mod Hub

**Stick Ranger 模组整合平台** —— 将多个 Stick Ranger 模组整合为单一可游玩站点，提供统一入口、存档持久化、全屏显示、存档编辑、物品浏览与关卡地图等功能。

[![Vue](https://img.shields.io/badge/Vue-3.5-42b883?logo=vue.js&logoColor=white)](https://vuejs.org/)
[![Vite](https://img.shields.io/badge/Vite-6.4-646cff?logo=vite&logoColor=white)](https://vitejs.dev/)
[![License](https://img.shields.io/badge/License-See%20Notice-lightgrey)](#license--disclaimer)

---

## 目录

- [免责声明](#免责声明)
- [功能概览](#功能概览)
- [快速开始](#快速开始)
- [目录结构](#目录结构)
- [核心设计](#核心设计)
- [验证状态](#验证状态)
- [已知限制](#已知限制)
- [权限与致谢](#权限与致谢)

---

## 免责声明

**版权归属。** Stick Ranger 及其游戏引擎的一切权利归 [ha55ii / DAN-BALL](https://dan-ball.jp) 所有。本仓库不包含任何原版引擎代码。`mods/` 目录下的文件为各模组作者公开发布的第三方作品，著作权归其各自作者，本项目仅作原样收录，未作任何修改、反编译或再分发性编辑。

**项目性质。** 本项目为非官方、非营利的爱好者技术整理项目，与 ha55ii、DAN-BALL 及各模组作者无隶属关系，亦未获其授权、背书或认可。项目的原创部分仅限于本仓库自行实现的打包器、存档适配层与用户界面。

**支持原作者。** 若您喜爱该作品，请前往 [dan-ball.jp](https://dan-ball.jp) 游玩原版 Stick Ranger 及 ha55ii 的其他作品。本项目不构成对原版游戏的替代，也不提供任何官方下载源的镜像。

**移除请求。** 若您是某模组的著作权人且不希望作品出现在本仓库中，请通过文末联系方式沟通，本项目将在确认后移除相应内容。

**使用风险。** 本项目按「现状」提供，不附带任何明示或默示担保。使用存档编辑功能可能降低游戏体验，并可能在 VS 模式或存档分享场景下产生争议。是否使用由使用者自行判断并承担相应后果。**建议在修改前通过工具栏的「导出」功能备份存档。**

---

## 功能概览

| 模块 | 说明 |
|---|---|
| **统一入口** | 全部模组集中于单一页面，支持按名称、版本、作者检索 |
| **自动存档** | 每 4 秒轮询游戏实时状态并持久化至 `localStorage`，进入模组自动恢复 |
| **全屏显示** | 支持原生全屏（F11），等比缩放至占满可用区域，指针映射零偏差 |
| **存档编辑** | 等级、金币、经验、属性、技能点、一键洗点；自动维护游戏内置合法性约束 |
| **物品浏览** | 从运行中的模组实时读取物品表，两级分类检索，支持精灵图渲染与批量导入 |
| **关卡地图** | 基于游戏自身地图数据渲染的拓扑图，支持按需/全量两种解锁模式 |

---

## 快速开始

### 环境要求

- Node.js ≥ 18
- npm ≥ 9

### 开发

```bash
cd app
npm install
npm run dev
```

开发服务器默认监听 `http://localhost:5173`。`mods/` 目录通过 Vite 中间件挂载于 `/mods/`，不参与打包扫描——该目录体量约 90 MB，若纳入 `publicDir` 将显著拖慢启动。

### 构建

```bash
cd app
npm run build
```

产物输出至 `../dist`，同时将 `mods/` 复制至 `dist/mods`，形成**完全自包含**的部署包。

### 部署

`dist/` 可直接部署于任意静态服务器根目录：

```bash
scp -r dist/* user@server:/var/www/sr/
```

Nginx 最小配置：

```nginx
server {
    listen 80;
    server_name sr.example.com;
    root /var/www/sr;
    index index.html;

    location / {
        try_files $uri $uri/ = 404;
    }

    # 静态资源长期缓存
    location ~* \.(gif|png|mp3|ogg|wav|js|css)$ {
        expires 30d;
        add_header Cache-Control "public, immutable";
    }
}
```

> **注意**：请勿为 `/mods/` 启用 `autoindex`。该目录文件量大，目录列举将显著影响浏览器与爬虫性能。

---

## 目录结构

```
.
├── app/                          Vue 3 + Vite 应用源码
│   ├── index.html                入口页
│   ├── launcher.html             启动器页
│   ├── vite.config.js            构建配置（含 mods 中间件与产物复制）
│   └── src/
│       ├── App.vue                   模组列表页面
│       ├── views/Launcher.vue        启动器（iframe 宿主、全屏、工具栏）
│       ├── components/
│       │   ├── SaveInspector.vue     存档编辑器
│       │   ├── ItemBrowser.vue       物品浏览器
│       │   ├── ItemIcon.vue          物品精灵图渲染
│       │   ├── StageUnlocker.vue     关卡解锁面板
│       │   ├── StageMap.vue          关卡地图渲染
│       │   └── NumField.vue          数值输入组件
│       ├── lib/
│       │   ├── game-host.js          iframe 生命周期与自动存档调度
│       │   └── autosave.js           localStorage 读写
│       ├── bridge/
│       │   ├── sr-bridge.js          存档编解码适配层（注入游戏页执行）
│       │   └── sr-items.js           物品表读取与分类（注入游戏页执行）
│       └── mods.js                   模组清单
│
├── mods/                         模组文件（第三方，只读）
├── tools/                        构建期分析脚本
│   ├── extract_stage_names.py         提取关卡名称与地图拓扑
│   ├── fetch_data.py                  批量抓取模组资源
│   └── extract_fn.py                  从压缩代码中提取函数体
└── dist/                         构建产物（自包含，可直接部署）
```

---

## 核心设计

### iframe 隔离

游戏为传统脚本实现，直接操作 `window` 全局命名空间（`f`、`k`、`D`、`E` 等）。若直接嵌入应用页面，将造成作用域污染，且切换模组必须整页重载。本项目采用 iframe 隔离：每个模组获得独立的全局环境，父页面仍可通过同源访问进行控制。

### 存档适配层

各模组的存档格式互不兼容，实测存在多种布局：

| 布局 | 金币位宽 | 独有字段 | 代表模组 |
|---|---:|---|---|
| 原版 18.9 | 4 | — | Stick Fell |
| Book Mod 系 | 4 | `DDB` / `FPSSW` / `MISTSW` | Moon、Cavern |
| 16.8 系 | 4 | — | RHC 16.8 |
| 4CAS 系 | 0 | — | RDB 4CAS |

编码器与解码器的标识符在各模组中亦不相同（`Kb` / `Mb` / `Jb`、`Ja` / `Ka` / `La`）。因此适配层采用**行为特征定位**：运行时识别编解码函数，再从编码器源码中解析字段映射。新增模组无需修改代码。

### 合法性约束

游戏每帧执行一次完整性校验，校验失败即将渲染缓冲置空，表现为画面冻结。编辑器必须维护以下不变量：

| 约束 | 形式 |
|---|---|
| 等级范围 | 各模组不同（99 / 141 / 151 / 500） |
| 经验区间 | `[floor(L), floor(L) + 1000L]` |
| 等级上限 | ≤ 已通关最高怪物等级 + 12 |
| 点数守恒 | `Σ(技能点 + VIT + STR + DEX + MAG) == 8×(L₁−1) + 8×(L₂−1)` |
| 武器适性 | 武器职业标识 == 角色职业 |

上述上限值均为各模组守卫函数中的字面量，适配层于运行时解析，而非硬编码。所有写操作均经过重算与钳制，确保产物合法。

### 自动存档机制

- **轮询周期**：4 秒。直接调用编码器获取实时状态（`GameSave()` 返回的是缓存串，仅在商店与升级时刷新，不可使用）。
- **存储隔离**：每个模组使用独立键 `sr.save.<id>`，互不覆盖。
- **载入时序**：先 `GameLoad(str)` 暂存，再 `GameLoad('')` 实际执行——与原版 Get/Set 的两步操作一致。
- **变更检测**：编码器每次调用使用不同盐值，字符串必然不同，因此判重基于解码后状态（含关卡位图摘要）。

---

## 验证状态

- **适配层回归**：13 个可玩版本 × 7 项检查（定位、字段映射、关卡上限、金币写入、等级与守恒、经验区间、冻结检测）全部通过。
- **端到端**：入口 → 启动器 → 游戏加载 → 编辑存档 → 刷新 → 自动恢复，全链路于 `dist/` 产物实测通过。
- **全屏指针精度**：缩放仅作用于 `<iframe>` 元素，内部视口恒为 512×384，游戏基于 `getBoundingClientRect()` 的指针映射四角实测误差 0 px。
- **页面裁剪**：启动时注入样式隐藏 Get/Set 工具栏，将 canvas 定位于 (0,0) 且尺寸固定——既去除冗余界面，也是指针坐标正确性的前提。

---

## 已知限制

- 存档编辑器仅覆盖安全问题域（等级、金币、经验、属性、技能点）。职业切换与强制装备未开放，因其触及前述等式约束。
- 部分模组的关卡表短于关卡总数（如 Moon Mod 100 关仅 4 项地图数据），此类模组无法标记全部关卡为已通关；面板会明确提示并以「仅解锁」处理。
- 存档保存于浏览器 `localStorage`，清除浏览器数据将一并丢失。如需备份请使用工具栏的「导出」功能。
- 部分模组音频资源较大（数十 MB），不同浏览器加载策略存在差异。若加载停滞，建议改用 Chrome。

---

## 权限与致谢

**游戏原作**：[ha55ii](https://dan-ball.jp) / DAN-BALL

**模组作者**：Ivan247、Eashy、Poisonshot、Searchie、Hachi1、RedHardcore、Marcossanches131、RandomMcSomethin、RadiantDarkBlaze、JTF98、ZoshiX、Lime Green

**联系方式**

- 邮箱：leesszz@163.com
- Bilibili：[space.bilibili.com/622550948](https://space.bilibili.com/622550948)

如有问题、建议或移除请求，请通过上述方式联系。
