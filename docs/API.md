# 橙风跑腿 · Mock API 接口文档

实验四前端联调用的本地 Mock API。它实现了完整的状态流转、角色校验、联系方式可见性、图片上传和站内通知，数据保存在 `server/data/store.json`（服务首次启动时自动生成种子数据）。实验五可以把这组接口契约替换为真实后端。

- 基础地址：`http://127.0.0.1:3000/api`
- 默认响应：`Content-Type: application/json; charset=utf-8`
- 除 `/api/health`、`/api/auth/login` 外，都需要请求头 `Authorization: Bearer <token>`
- 统一响应包：成功 `{ "code": 0, "message": "ok", "data": ... }`；失败 `{ "code": "ERROR_CODE", "message": "中文说明" }`
- 前端统一在 `miniprogram/utils/request.js` 中解包 `data`，并把非 2xx 响应转成 `{ code, message, status }` 的错误对象

## 1. 演示账号

`POST /api/auth/login` 收到 `demo:chen`、`demo:lin`、`demo:wang`、`demo:zhao`、`demo:zhou` 时分别登录到对应演示账号；其它 code（包括 `wx.login` 的临时 code）默认映射到 `u_chen`（陈夏新，普通用户）。这是为了让前端在没有真实微信服务端的情况下能完整跑通；不是生产登录方案。

| 用户 | 昵称 | 身份 | 说明 |
| --- | --- | --- | --- |
| `u_chen` | 陈夏新 | USER（可切换） | 默认登录账号，有 4 条发布记录 |
| `u_lin` | 林小雨 | USER | 发布了代取快递需求 |
| `u_wang` | 王浩 | RUNNER | 可在接单大厅接单 |
| `u_zhao` | 赵敏 | RUNNER | 可在接单大厅接单 |
| `u_zhou` | 周子昂 | RUNNER | 已接下陈夏新的一个进行中订单 |

token 保存在服务进程内存中，重启 Mock API 后旧 token 会失效。前端遇到 401 会清除本地 token、重新登录并重放原请求一次。

## 2. 订单状态契约

```text
PENDING 待接单 --跑腿员接单（非发布者）--> ONGOING 进行中 --接单跑腿员完成--> COMPLETED 已完成
PENDING 待接单 --发布者取消--> CANCELLED 已取消
```

- `PENDING` 时：发布者可取消，跑腿员（非发布者）可接单
- `ONGOING` 时：只有接单跑腿员可标记完成
- `COMPLETED` 时：发布者可对跑腿员评价一次；跑腿员不能评价发布者；评价只是追加到 `reviews[]`，不改变状态
- `CANCELLED` 是终态
- 非法状态流转返回 409 `ORDER_STATE_CONFLICT`；角色 / 参与方不匹配返回 403；参数不合法返回 400
- 订单类型：`PARCEL` 代取快递 / `BUY` 代买餐饮 / `DELIVER` 代送物品 / `OTHER` 其他代办

## 3. 接口清单

| 方法 | 路径 | 登录 | 说明 |
| --- | --- | --- | --- |
| GET | `/health` | 否 | 健康检查，返回类型、状态、角色契约 |
| POST | `/auth/login` | 否 | `{ code }` 换 token 与当前用户、summary |
| GET | `/auth/me` | 是 | 当前用户与 summary |
| PATCH | `/auth/role` | 是 | `{ role: "USER" \| "RUNNER" }` 切换当前身份 |
| GET | `/orders` | 是 | 列表：`scope=published\|accepted\|hall`，`status`、`q`、`page`、`pageSize` |
| POST | `/orders` | 是 | 发布需求 |
| GET | `/orders/:id` | 是 | 订单详情，按参与方决定是否返回联系方式 |
| POST | `/orders/:id/accept` | 是 | 接单，仅 RUNNER 且不能接自己的单 |
| POST | `/orders/:id/complete` | 是 | 标记完成，仅接单跑腿员 |
| POST | `/orders/:id/cancel` | 是 | 取消，仅发布者且订单为 PENDING |
| POST | `/orders/:id/review` | 是 | 发布者评价跑腿员：`{ score: 1~5, comment?: string }` |
| GET | `/notifications` | 是 | 消息列表，支持 `page`、`pageSize` |
| POST | `/notifications/read` | 是 | 当前用户全部标为已读 |
| POST | `/uploads` | 是 | 图片上传，`multipart/form-data`，字段名 `file` |

静态资源：

| 路径 | 说明 |
| --- | --- |
| `/web/` | H5 调试版 |
| `/shared/domain.js` | 共享领域契约脚本（H5 引用） |
| `/media/<name>` | 演示种子图片 |
| `/uploads/<name>` | 用户上传的图片 |

## 4. 请求与响应示例

### 4.1 登录

```http
POST /api/auth/login
Content-Type: application/json

{ "code": "demo:chen" }
```

```json
{
  "code": 0,
  "message": "ok",
  "data": {
    "token": "ad1f...",
    "user": {
      "id": "u_chen",
      "nickname": "陈夏新",
      "studentNo": "116902024005",
      "college": "计算机科学与技术",
      "avatarEmoji": "🧑‍💻",
      "role": "USER"
    },
    "summary": {
      "publishedCount": 4,
      "acceptedCount": 0,
      "completedCount": 1,
      "publishedPendingCount": 1,
      "publishedOngoingCount": 1,
      "acceptedOngoingCount": 0,
      "pendingHallCount": 4,
      "unreadCount": 1
    }
  }
}
```

### 4.2 订单对象

以下为详情接口在发布者视角下返回的字段；列表接口的 `contact` 永远为 `""`，`contactHidden` 为 `true`，避免列表页面展示联系方式。详情接口在请求者不是发布者 / 接单跑腿员时同样隐藏联系方式。

```json
{
  "id": "o_5f89d0c2b1a4",
  "orderNo": "PT20261222-0009",
  "type": "DELIVER",
  "typeLabel": "代送物品",
  "typeShort": "送东西",
  "typeEmoji": "🎒",
  "typeTone": "deliver",
  "title": "代送物品｜行政楼一楼 → 教学楼 B203",
  "pickup": "行政楼一楼",
  "destination": "教学楼 B203",
  "reward": 8.5,
  "note": "实验四联调用订单",
  "images": ["http://127.0.0.1:3000/uploads/img_1766498400000_ab12cd34.png"],
  "status": "PENDING",
  "statusLabel": "待接单",
  "statusTone": "pending",
  "publisherId": "u_chen",
  "publisherName": "陈夏新",
  "publisherAvatar": "🧑‍💻",
  "publisherCollege": "计算机科学与技术",
  "runnerId": null,
  "runnerName": "",
  "runnerAvatar": "",
  "createdAt": "2026-12-22T14:40:00.000Z",
  "acceptedAt": null,
  "completedAt": null,
  "cancelledAt": null,
  "reviews": [],
  "contact": "陈夏新 13800000001",
  "contactHidden": false
}
```

评价记录结构：

```json
{
  "id": "r_8a7b6c5d4e",
  "orderId": "o_5f89d0c2b1a4",
  "userId": "u_chen",
  "nickname": "陈夏新",
  "role": "USER",
  "score": 5,
  "comment": "接单快，送达及时，沟通顺利",
  "createdAt": "2026-12-22T15:02:00.000Z"
}
```

### 4.3 列表查询

`GET /api/orders?scope=hall&page=1&pageSize=10&q=快递`

- `scope=hall` 只会返回状态为 PENDING 且发布者不是当前用户的订单；`status` 仍可传，但大厅场景一般不需要
- `scope=published` 返回当前用户发布的全部状态
- `scope=accepted` 返回当前用户接下的订单
- `q` 对标题、取件地、送达地、备注、类型标签和发布者昵称做包含匹配
- `pageSize` 默认 10，最大 50

响应：

```json
{
  "items": [],
  "total": 4,
  "page": 1,
  "pageSize": 10,
  "hasMore": false
}
```

### 4.4 发布需求

```http
POST /api/orders
Authorization: Bearer <token>
Content-Type: application/json

{
  "type": "DELIVER",
  "pickup": "行政楼一楼",
  "destination": "教学楼 B203",
  "reward": "8.5",
  "note": "实验四联调用订单",
  "contact": "陈夏新 13800000001",
  "images": ["http://127.0.0.1:3000/uploads/img_....png"]
}
```

成功返回 HTTP 201，`data` 是带 `id`、`orderNo` 的订单对象，初始状态 `PENDING`。请求体和前端表单共用 `domain.validateDraft()` 校验：

- 类型必须是四个类型之一
- 取件地、送达地 2~40 字
- 酬劳 `0.5 ~ 200`，最多两位小数
- 联系方式 5~30 字
- 备注不超过 120 字
- 图片最多 3 张；每个地址必须指向已存在的 `/uploads/` 或 `/media/` 文件

### 4.5 接单 / 完成 / 取消

```http
POST /api/orders/:id/accept
POST /api/orders/:id/complete
POST /api/orders/:id/cancel
Authorization: Bearer <token>
```

成功均返回更新后的订单对象。

| 接口 | 允许的操作者 | 前置状态 | 失败码 |
| --- | --- | --- | --- |
| accept | RUNNER，且不是发布者 | PENDING | 403 `FORBIDDEN_ROLE` / `OWN_ORDER`，409 `ORDER_STATE_CONFLICT` |
| complete | 接单跑腿员（RUNNER） | ONGOING | 403 `FORBIDDEN_ROLE` / `FORBIDDEN_RUNNER`，409 `ORDER_STATE_CONFLICT` |
| cancel | 发布者 | PENDING | 403 `FORBIDDEN_PUBLISHER`，409 `ORDER_STATE_CONFLICT` |

接单或完成时会分别给发布者写入一条站内通知。

### 4.6 评价

```http
POST /api/orders/:id/review
Authorization: Bearer <token>
Content-Type: application/json

{ "score": 4, "comment": "送得很快，下次还找你" }
```

- 只有已完成订单的**发布者**可以评价跑腿员；跑腿员评价发布者或非参与方尝试评价都会返回 403 `FORBIDDEN_PUBLISHER`
- `score` 为 1~5 的整数，`comment` 最多 200 字
- 同一发布者对同一订单只能评价一次，重复评价返回 409 `ALREADY_REVIEWED`
- 评价后给订单接单跑腿员写入站内通知；订单状态保持 `COMPLETED`

### 4.7 消息

`GET /api/notifications?pageSize=20` 返回：

```json
{
  "items": [
    {
      "id": "n_...",
      "orderId": "o_seed_own_ongoing",
      "type": "ORDER_ACCEPTED",
      "text": "周子昂 接下了你的订单「代取快递｜东区菜鸟驿站 → 3 号宿舍楼 502」。",
      "read": false,
      "createdAt": "2026-12-22T14:00:00.000Z",
      "orderTitle": "代取快递｜东区菜鸟驿站 → 3 号宿舍楼 502",
      "orderStatus": "ONGOING"
    }
  ],
  "total": 2,
  "page": 1,
  "pageSize": 20,
  "hasMore": false,
  "unreadCount": 1
}
```

`POST /api/notifications/read` 返回 `{ "marked": 1, "unreadCount": 0 }`。

### 4.8 图片上传

```http
POST /api/uploads
Authorization: Bearer <token>
Content-Type: multipart/form-data; boundary=...

file=<binary>
```

- 字段名 `file`；支持 JPG、PNG、GIF、WEBP；单张不超过 5MB
- 服务端通过文件头魔数判断真实格式，不信任扩展名和 Content-Type
- 成功返回：

```json
{
  "path": "/uploads/img_1766498400000_ab12cd34.png",
  "url": "http://127.0.0.1:3000/uploads/img_1766498400000_ab12cd34.png",
  "name": "parcel.png",
  "size": 27301,
  "contentType": "image/png"
}
```

前端 `utils/upload.js` 使用 `wx.chooseMedia` 选择图片、`wx.uploadFile` 上传，最多 3 张，上传中禁止再次选图和提交；失败时保留草稿并提示。

## 5. 错误码

| HTTP | code | 含义 |
| --- | --- | --- |
| 400 | `BAD_JSON` | 请求体不是合法 JSON |
| 400 | `VALIDATION_ERROR` | 字段 / 状态 / scope 参数不合法；具体中文说明在 `message` |
| 400 | `UNSUPPORTED_IMAGE` | 上传内容不是允许的图片格式 |
| 401 | `UNAUTHORIZED` | 未登录或 token 失效 |
| 403 | `FORBIDDEN_ROLE` | 当前角色不能执行该动作（如普通用户接单） |
| 403 | `OWN_ORDER` | 不能接自己发布的订单 |
| 403 | `FORBIDDEN_RUNNER` | 不是该订单的接单跑腿员 |
| 403 | `FORBIDDEN_PUBLISHER` | 不是该订单的发布者；评价接口也用它拒绝跑腿员和非参与方 |
| 404 | `ORDER_NOT_FOUND` | 订单不存在 |
| 404 | `API_NOT_FOUND` | 接口不存在 |
| 409 | `ORDER_STATE_CONFLICT` | 状态不允许当前操作（如订单已被别人接走） |
| 409 | `ALREADY_REVIEWED` | 当前用户已经评价过 |
| 413 | `FILE_TOO_LARGE` | 单张图片超过 5MB |
| 413 | `PAYLOAD_TOO_LARGE` | 请求体超过限制 |
| 500 | `INTERNAL_ERROR` | 服务端异常 |

## 6. 客户端请求约定

- `miniprogram/utils/request.js` 自动读取 `store` 中的 token 并设置 Authorization
- 超时 12 秒；网络失败统一映射成 `NETWORK_ERROR`，文案提示“请确认已运行 npm start”
- 请求传入 `loading` 时显示全局加载提示，并在 complete 中关闭
- 401：清掉本地 token，调用 `auth.login()` 后重放原请求一次；用 `noRelogin: true` 避免循环
- `miniprogram/utils/domain.js` 是前端、H5 调试版和 Mock API 共用的契约文件，包含类型、状态、状态机、按钮规则、表单校验、时间线生成和展示字段装饰
