# 橙风跑腿 · 校园跑腿小程序（前端）

实验四「校园跑腿小程序（前端）」交付工程。主交付是**原生微信小程序**（WXML / WXSS / JS，无构建依赖），同时提供一套共享同一份接口契约的 **H5 调试版** 和一个无第三方依赖的 **Node Mock API**，方便在本机做联调、自动化测试和截图。

> 本项目的页面结构、配色语言、tabBar / H5 预览与工程组织复用了之前的半成品「橙意外卖」；外卖购物车、店铺优惠等业务代码没有搬过来，而是按校园跑腿场景重写。详见 [`docs/橙意外卖复用说明.md`](docs/橙意外卖复用说明.md)。

## 先看成果

- 实验报告（含插图）：[`提交材料/实验报告-阅读版.md`](提交材料/实验报告-阅读版.md)
- 平台提交正文：[`提交材料/实验报告-提交正文.txt`](提交材料/实验报告-提交正文.txt)
- 结果分析与心得：[`提交材料/结果分析与心得.txt`](提交材料/结果分析与心得.txt)
- 提交步骤与图片顺序：[`提交材料/提交步骤.txt`](提交材料/提交步骤.txt)
- 接口文档：[`docs/API.md`](docs/API.md)
- 联调与测试证据：[`docs/evidence/`](docs/evidence/)
- 真机验证记录：[`docs/evidence/真机验证记录.md`](docs/evidence/真机验证记录.md)

## 快速开始

环境：Node.js 18+（本机验证版本为 24.12.0）、npm；截图脚本另需本机 Chrome 或 Edge。Python + Pillow 只在重新生成示例图片/报告示意图时需要。

```powershell
# 在项目根目录执行
npm install         # 只安装 playwright-core，供截图与 E2E 使用；运行时不需要
npm start           # 启动 Mock API 并同时托管 H5 调试版
```

启动后访问：

- H5 调试版：<http://127.0.0.1:3000/web/>
- 健康检查：<http://127.0.0.1:3000/api/health>

启动时会自动生成演示数据 `server/data/store.json`（已在 `.gitignore` 中）。想回到初始状态：停止服务，删除 `server/data/store.json` 与 `server/data/uploads/`，再执行 `npm start`。

## 导入微信开发者工具

1. 打开微信开发者工具，选择「导入项目」，目录选择本项目根目录（包含 `project.config.json` 这一层）。
2. `project.config.json` 已设置 `miniprogramRoot: "miniprogram/"`，当前保留真机验证使用的微信测试号 AppID；如果只想本地模拟器编译，可以改回 `touristappid` 或换成自己的 AppID。
3. 在「详情 → 本地设置」勾选**不校验合法域名、web-view（业务域名）、TLS 版本以及 HTTPS 证书**。
4. 先在本机启动 `npm start`，再编译项目。`miniprogram/config.js` 默认请求 `http://127.0.0.1:3000/api`。
5. 真机预览时，把 `miniprogram/config.js` 的 `API_BASE`、`FILE_BASE` 改成电脑的局域网 IP（例如 `http://192.168.1.20:3000`），并用 `HOST=0.0.0.0` 启动 Mock API。正式发布需要使用 HTTPS 域名并在微信公众平台配置 request / uploadFile 合法域名。

> 本项目已用微信开发者工具 2.02.2612010 完成项目导入、编译和**微信测试号真机预览**，并在 Android 真机上走通首页、接单、完成、发布者评价和发布需求；真机发现并修复了订单进度时间线与评价权限两个缺陷，截图和复测记录见 [`docs/evidence/真机验证记录.md`](docs/evidence/真机验证记录.md)。Gitee / GitHub 远程仓库推送需本人账号完成。

## 功能清单

- 自动登录（`wx.login` 换 token）与演示账号；普通用户 / 跑腿员即时切换。
- 首页：四个需求类型入口、进行中订单概览、接单大厅入口、发布入口。
- 发布需求：类型、取件地、送达地、酬劳、备注、图片上传（最多 3 张、单张 5MB）、联系方式；实时草稿；前端 + 服务端双重校验；重复提交与上传中拦截。
- 接单大厅：只展示他人待接单；跑腿员可接单；普通用户看到身份切换引导。
- 我的订单：我发布的 / 我接的单，按状态筛选，分页加载，下拉刷新，触底加载更多，列表内按角色与状态显示操作按钮。
- 需求详情：状态时间线、路线、图片、联系方式可见性（未接单隐藏）、角色动作栏、评价弹窗。
- 评价：订单完成后仅**发布者**可评价跑腿员一次，评分 1~5，最多 200 字；跑腿员不能评价发布者。
- 消息通知：接单、完成、评价通知；进入消息中心自动标为已读，全局未读数联动。
- 统一请求封装：Bearer Token、12 秒超时、loading、错误归一化、401 自动重登并重放一次请求。
- 自定义组件：`status-tag`、`order-card`、`empty-state`、`action-bar`。
- 全局状态：`store` 维护 user、isLoggedIn、role、summary、unreadCount。

## 页面与角色

页面：首页、发布需求、接单大厅、我的订单、需求详情、个人中心、消息通知。  
订单状态：`PENDING` → `ONGOING` → `COMPLETED`，`PENDING` → `CANCELLED`（仅发布者在待接单阶段）。  
接单、完成等动作由「当前角色 + 订单状态 + 参与关系」共同决定；**评价只由是否为发布者决定，跑腿员不能评价发布者**。规则集中放在 `miniprogram/utils/domain.js` 的 `getOrderActions()`。

| 身份 / 关系 | 待接单 | 进行中 | 已完成 | 已取消 |
| --- | --- | --- | --- | --- |
| 普通用户 / 发布者 | 取消订单 | 无 | 未评价时「评价跑腿员」 | 无 |
| 跑腿员 / 发布者 | 无 | 无 | 未评价时「评价跑腿员」 | 无 |
| 跑腿员 / 接单者 | 无 | 标记完成 | 无（不能评价发布者） | 无 |

## 目录

```text
实验4-校园跑腿小程序-前端/
├─ project.config.json          # 微信开发者工具配置，miniprogramRoot = miniprogram/
├─ miniprogram/                 # 原生小程序源码
│  ├─ app.js / app.json / app.wxss
│  ├─ config.js                 # 本地 Mock API 地址
│  ├─ pages/                    # 首页、发布、大厅、订单、详情、我的、消息
│  ├─ components/               # order-card / status-tag / empty-state / action-bar
│  ├─ services/                 # auth / orders / notifications
│  ├─ store/                    # 全局状态
│  ├─ utils/                    # domain / request / upload / draft
│  └─ assets/icons/             # tabBar 图标
├─ server/                      # Node Mock API（无依赖）
│  ├─ app.js / index.js / store.js / multipart.js / seed.js
│  ├─ seed/                     # 四张脚本绘制的演示图片
│  └─ test/                     # API、领域测试
├─ web/                         # H5 调试版（原生 JS + CSS）
├─ scripts/                     # 静态检查、素材/示意图生成、报告正文生成
├─ tools/e2e.mjs                # Playwright E2E + 报告截图
├─ docs/                        # API、复用说明、测试证据
├─ 提交材料/                    # 报告、提交正文、心得、截图
└─ README.md
```

## 测试与检查

```powershell
npm test                 # Node 领域 + API 测试，21 项
npm run check            # 小程序静态检查，221 个检查项
npm run e2e              # H5 端到端 48 项断言 + 生成 11 张页面截图
npm run report           # 从阅读版 Markdown 生成平台提交正文并检查 2 万字上限
```

`npm run e2e` 会自己启动一个使用临时数据目录的 Mock API，不会污染本机演示数据；需要本机已安装 Chrome 或 Edge，可通过 `CHROME_PATH` 指定浏览器路径。报告用的三张结构图由 `npm run diagrams` 生成，四张演示图片和 tabBar 图标由 `npm run assets` 生成。

静态检查覆盖：页面四件套、`app.json` 路由、tabBar 图标、JSON 解析、JS 语法、`require` 路径、页面跳转路径、WXML 标签与插值、WXML 事件处理器是否存在、组件引用、WXSS 花括号。它不能完全替代微信开发者工具的真实编译，但可以在没有 DevTools 的环境提前发现绝大多数拼写和结构错误。

## 与实验五的衔接

- 类型、状态、角色动作和表单校验都在 `miniprogram/utils/domain.js`；Mock API 直接 `require` 同一份文件，H5 调试版通过 `/shared/domain.js` 引用，避免三处各写一套契约。
- 实验五可以把 `server/` 替换为真实后端（数据库、正式鉴权、上传存储、消息通知），前端只需要改 `config.js` 的地址，以及按新的 JWT 刷新策略调整 `request.js`。
- 当前 Mock API 的登录是演示映射（默认 `u_chen`），token 存在内存，服务重启后前端会自动重新登录；它不是实验五的最终认证方案。

## 已知边界

- 不接真实支付、真实地图定位、商家端、骑手端、后台审核。
- 图片使用本地文件存储，`/uploads/` 通过 Mock API 托管；正式发布需接对象存储 / 云存储。
- 未做真实微信订阅消息推送，消息通知为站内列表。
- 搜索只提供后端接口支持并在接口测试中使用，H5 / 小程序页面未放搜索框（本实验页面规划以类型入口和状态筛选为主）。
- Gitee / GitHub 仓库推送需要本人用仓库凭据完成；测试号真机预览已经完成。
