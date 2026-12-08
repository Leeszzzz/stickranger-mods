# Stick Ranger 模组合集

把 20 个 Stick Ranger 模组整合成一个可直接游玩的站点：统一入口、自动存档、全屏、右侧存档修改器。

游戏版权归 **ha55ii / DAN-BALL** 所有，请支持 [dan-ball.jp](http://dan-ball.jp)。

---

## 目录结构

```
20261208SRMods/
├── app/                    Vue 3 + Vite 应用（源码）
│   ├── index.html          入口页
│   ├── launcher.html       启动器页
│   ├── vite.config.js
│   └── src/
│       ├── App.vue               入口页（模组列表 / 搜索 / 筛选）
│       ├── views/Launcher.vue    启动器（iframe + 全屏 + 工具栏）
│       ├── components/SaveInspector.vue   存档修改器
│       ├── lib/game-host.js      iframe 驱动 + 自动存档调度
│       ├── lib/autosave.js       localStorage 读写
│       ├── bridge/sr-bridge.js   存档编解码适配层（注入游戏页）
│       └── mods.js               模组清单
│
├── mods/                   原模组文件（只读，不改动）
├── dist/                   build 产物（自包含，可直接部署）
├── tools/                  分析脚本
│   ├── fetch_data.py       从服务器批量抓取模组素材
│   └── extract_fn.py       从压缩 JS 里提取函数体
├── backup/                 mods 原始压缩包备份
└── downloads/              备用空目录
```

---

## 开发

```bash
cd app
npm install
npm run dev          # http://localhost:5173
```

`mods/` 通过 Vite 中间件挂在 `/mods/` 下，不参与打包扫描（119MB 目录如果进 `publicDir` 会拖慢 dev server）。

## 构建

```bash
cd app
npm run build        # 输出到 ../dist，并把 mods/ 复制进 dist/mods
```

## 部署

`dist/` 是**完全自包含**的，拷到任何静态服务器根目录即可：

```bash
scp -r dist/* user@server:/var/www/sr/
```

nginx 最小配置：

```nginx
server {
    listen 80;
    server_name sr.example.com;
    root /var/www/sr;
    index index.html;

    # 模组文件夹名含空格、撇号、括号，必须保留原始编码
    location / {
        try_files $uri $uri/ =404;
    }

    # 音频与图片较多，给个长缓存
    location ~* \.(gif|png|mp3|ogg|wav)$ {
        expires 30d;
        add_header Cache-Control "public, immutable";
    }
}
```

> **不要**给 `/mods/` 加 `autoindex on`。素材量大，目录列表会让爬虫和浏览器卡顿。

---

## 关键设计

### 为什么用 iframe

游戏是 classic script，会占用 `window` 上的全局变量（`f`、`k`、`D`、`E`……）。直接嵌进 Vue 页面会污染应用作用域，且切换模组必须整页重载。iframe 给每个模组干净的全局空间，父页面仍能通过同源访问侵入。

### 存档适配层为什么不是硬编码

各模组的存档格式**互不兼容**，实测至少四套：

| 布局 | 金币位宽 | 独有字段 | 代表 |
|---|---|---|---|
| 原版 18.9 | 4 位 | — | Vanilla、Offline 18.9、Stick Fell |
| Book Mod 系 | 4 位（17.4）/ 5 位（7.1） | `DDB`/`FPSSW`/`MISTSW` | RHC、Moon、Cavern |
| 16.8 系 | 4 位 | — | RHC 16.8、Offline 16.8 |
| 4CAS 系 | 0 | — | RadiantDarkBlaze |

变量名也全不相同（`Kb`/`Mb`/`Jb`、`Ja`/`Ka`/`La`）。所以 `sr-bridge.js` 在**运行时**按行为特征定位编码器/解码器，再从编码器源码里解析出「字段 → 变量名」映射。这样换任何模组都无需改代码。

### 反作弊约束

游戏每帧执行一次校验，违反就把渲染缓冲置 `null`，表现为**卡死**。修改器必须维护的不变量：

| 约束 | 形式 |
|---|---|
| 等级 1–99 | 范围 |
| 经验 ∈ `[floor(L), floor(L)+1000L]` | 区间 |
| 等级 ≤ 已解锁最高怪 Lv + 12 | 上界 |
| `Σ(技能点 + VIT+STR+DEX+MAG)` == `8×(L1-1)+8×(L2-1)` | **严格等式** |
| 武器 job == 角色职业 | 严格等式 |

`applyPatch()` 会自动补齐/回收点数并钳制等级与经验，所以从 UI 改出来的存档不会非法。

### 自动存档

- 每 4 秒轮询，直接调编码器取**实时**状态（`GameSave()` 返回的是缓存串，只在商店/升级时刷新，不能用）
- 每个模组独立键 `sr.save.<id>`，互不覆盖
- 载入时先 `GameLoad(str)` 暂存，再 `GameLoad('')` 真正执行——这是原版 Get/Set 两步的组合
- 编码器每次调用都会换盐，字符串必然不同，所以判重比对的是解码后的 `level|gold|exp|stage`

---

## 验证状态

- **桥接层回归**：19 个可玩版本 × 7 项检查（定位、字段映射、关卡上限、金币写入、等级+守恒、经验区间、未冻结）全部通过
- **端到端**：入口页 → 启动器 → 游戏加载 → 改档 → 刷新 → 存档自动恢复，全链路在 `dist/` 产物上实测通过
- **全屏**：按 F11（或点工具栏按钮）进入原生全屏，游戏等比放大到**占满高度或宽度**（先触边的那个维度），另一维居中留黑边。缩放只作用于 `<iframe>` 元素，其内部视口始终保持 512×384，因此游戏 `getBoundingClientRect()` 的鼠标映射零偏差（四角实测 0px 误差）。
- **游戏页裁剪**：启动时向 mod 页面注入样式，隐藏 Get/Set 工具栏，把 canvas 钉在 (0,0) 且尺寸固定 512×384。这既去掉了冗余 UI，也是鼠标坐标正确的前提——原页面会把 canvas 往下推，导致偏移。

## 已知限制

- 修改器只覆盖**安全档**：等级、金币、经验、属性、技能点。关卡解锁 / 职业切换 / 强制装备未开放，因为它们会踩到上面的等式校验。
- Vanilla 18.9 不带 HTML，由启动器现场合成宿主页。
- 存档在浏览器 localStorage 里，清理浏览器数据会一并删除。需要备份请用工具栏的「导出」。
