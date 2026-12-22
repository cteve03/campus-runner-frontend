# 测试与联调证据索引

本目录记录实验四实际跑出来的结果，不含手写或虚构的数据。

| 文件 | 内容 | 结果 |
| --- | --- | --- |
| `api-tests.txt` | `npm test`（`node --test server/test/domain.test.js server/test/api.test.js`）完整输出 | 21 项通过，0 失败 |
| `static-check.txt` | `npm run check`（`node scripts/check-miniprogram.mjs`）完整输出 | 221 个检查项，全部通过 |
| `e2e-output.txt` | `npm run e2e`（`node tools/e2e.mjs`）操作与截图日志 | 48 项断言通过，0 页面脚本错误，0 失败请求 |
| `e2e-result.json` | 同一次 E2E 的结构化结果 | 48 项 checks 全部 ok |
| `environment.txt` | 操作系统、Node、npm、Python、Git、Chrome、playwright-core、微信开发者工具与测试号 | 已安装开发者工具并完成真机预览 |
| `真机验证记录.md` | 测试号真机验证过程、发现并修复的缺陷 | 开发者工具编译与测试号真机预览通过 |
| `真机验证截图/` | 16 张手机截图：健康检查、测试号预览、接单/完成、修复前后对比、发布者评价、发布需求 | 全流程证据 |
| `橙意外卖备份核对.txt` | 旧项目桌面原文与 D 盘备份的文件数、字节数、逐文件 SHA-256 比对 | 各 45 个文件，0 差异 |

复现方式：

```powershell
# 在项目根目录
npm test
npm run check
npm run e2e
```

`npm run e2e` 会自己启动使用临时数据目录的 Mock API，不会污染本机 `server/data`；它会重写 `提交材料/images/图4...图14`。

说明：

- 图 4 ~ 图 14 是 H5 调试版（390×844，DPR 2）的真实页面截图。
- 图 1 ~ 图 3 是由 `scripts/make_diagrams.py` 生成的页面流程、架构和状态机图。
- 图 15 ~ 图 18 是微信测试号在 Android 真机上扫码预览时截取的画面，已开启调试，图中可见 vConsole；对应原图及更多过程截图在 `真机验证截图/`。
