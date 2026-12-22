# -*- coding: utf-8 -*-
"""生成实验四报告用的页面流程图、架构/请求流程图与订单状态机图。"""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "提交材料" / "images"
OUT.mkdir(parents=True, exist_ok=True)

FONT_BOLD = r"C:\Windows\Fonts\msyhbd.ttc"
FONT_REGULAR = r"C:\Windows\Fonts\msyh.ttc"

BG = (255, 248, 242)
INK = (44, 33, 27)
MUTED = (155, 140, 129)
MUTED_2 = (184, 171, 161)
LINE = (243, 231, 221)
BRAND = (255, 107, 53)
BRAND_DEEP = (233, 85, 36)
BRAND_SOFT = (255, 240, 231)
GREEN = (41, 155, 115)
GREEN_SOFT = (232, 247, 240)
BLUE = (53, 104, 232)
BLUE_SOFT = (234, 242, 255)
AMBER = (180, 106, 11)
AMBER_SOFT = (255, 243, 222)
RED = (201, 71, 58)
RED_SOFT = (255, 234, 231)
PURPLE = (119, 88, 217)
PURPLE_SOFT = (241, 235, 255)
WHITE = (255, 255, 255)


def font(size, bold=False):
    return ImageFont.truetype(FONT_BOLD if bold else FONT_REGULAR, size)


def text(draw, xy, content, size=26, color=INK, bold=False, anchor="la"):
    draw.text(xy, content, font=font(size, bold), fill=color, anchor=anchor)


def fit_size(draw, content, max_size, max_width, bold=False, min_size=13):
    for size in range(int(max_size), int(min_size) - 1, -1):
        if draw.textlength(content, font=font(size, bold)) <= max_width:
            return size
    return int(min_size)


def fitted_text(draw, xy, content, max_size, max_width, color=INK, bold=False, anchor="ma", min_size=13):
    size = fit_size(draw, content, max_size, max_width, bold, min_size)
    text(draw, xy, content, size, color, bold, anchor)


def rounded(draw, box, radius, fill=WHITE, outline=LINE, width=2):
    x1, y1, x2, y2 = box
    draw.rounded_rectangle((x1 + 6, y1 + 10, x2 + 6, y2 + 10), radius=radius, fill=(250, 240, 232))
    draw.rounded_rectangle(box, radius=radius, fill=fill, outline=outline, width=width)


def pill(draw, xy, label, fill, color, size=22, pad_x=20, height=46, bold=True, outline=None):
    x, y = xy
    width = draw.textlength(label, font=font(size, bold)) + pad_x * 2
    draw.rounded_rectangle((x, y, x + width, y + height), radius=height // 2, fill=fill, outline=outline, width=2 if outline else 0)
    draw.text((x + width / 2, y + height / 2 - 1), label, font=font(size, bold), fill=color, anchor="mm")
    return x + width


def arrow_head(draw, tip, tail, color, size=20):
    import math
    angle = math.atan2(tip[1] - tail[1], tip[0] - tail[0])
    left = (tip[0] - size * math.cos(angle - math.pi / 6), tip[1] - size * math.sin(angle - math.pi / 6))
    right = (tip[0] - size * math.cos(angle + math.pi / 6), tip[1] - size * math.sin(angle + math.pi / 6))
    draw.polygon([tip, left, right], fill=color)


def dashed_line(draw, start, end, color, width=4, dash=16, gap=12):
    import math
    dx, dy = end[0] - start[0], end[1] - start[1]
    length = math.hypot(dx, dy)
    if length == 0:
        return
    ux, uy = dx / length, dy / length
    pos = 0
    while pos < length:
        a = (start[0] + ux * pos, start[1] + uy * pos)
        b = (start[0] + ux * min(pos + dash, length), start[1] + uy * min(pos + dash, length))
        draw.line([a, b], fill=color, width=width)
        pos += dash + gap


def arrow(draw, start, end, color=BRAND, width=5, dashed=False, label=None, label_pos=None, label_size=22, both=False, label_color=None):
    if dashed:
        dashed_line(draw, start, end, color, width)
    else:
        draw.line([start, end], fill=color, width=width)
    arrow_head(draw, end, start, color, 18)
    if both:
        arrow_head(draw, start, end, color, 18)
    if label:
        if label_pos is None:
            label_pos = ((start[0] + end[0]) / 2, (start[1] + end[1]) / 2)
        lf = font(label_size, True)
        tw = draw.textlength(label, font=lf)
        x, y = label_pos
        box = (x - tw / 2 - 12, y - 20, x + tw / 2 + 12, y + 20)
        draw.rounded_rectangle(box, radius=18, fill=BG, outline=LINE, width=1)
        draw.text((x, y - 1), label, font=lf, fill=label_color or color, anchor="mm")


def background(title, subtitle, width, height):
    image = Image.new("RGB", (width, height), BG)
    draw = ImageDraw.Draw(image)
    # 顶部装饰与标题
    draw.rectangle((0, 0, width, 10), fill=BRAND)
    draw.ellipse((width - 260, -160, width + 120, 220), fill=(255, 233, 215))
    draw.ellipse((-160, height - 260, 200, height + 80), fill=(255, 238, 222))
    text(draw, (90, 56), title, 42, INK, True)
    if subtitle:
        text(draw, (92, 116), subtitle, 22, MUTED, False)
    return image, draw


# ---------------- 图 1 页面流程图 ----------------

def page_flow():
    W, H = 1800, 1160
    image, draw = background(
        "橙风跑腿 · 页面流程与角色路径",
        "实线 = 页面跳转（箭头标注路由参数）；底部 tabBar 切换一级页面；消息、大厅、发布、详情使用 navigateTo。",
        W, H
    )

    # 角色说明
    x = 92
    x = pill(draw, (x, 160), "普通用户 USER", BLUE_SOFT, BLUE)
    x += 14
    x = pill(draw, (x, 160), "跑腿员 RUNNER", GREEN_SOFT, GREEN)
    x += 14
    pill(draw, (x, 160), "可在「个人中心」即时切换身份", BRAND_SOFT, BRAND_DEEP)

    nodes = {
        "home": (750, 245, 300, 120, "首页", "类型入口 · 进行中订单"),
        "publish": (1370, 245, 300, 120, "发布需求", "表单 · 图片 · 草稿"),
        "hall": (130, 245, 300, 120, "接单大厅", "PENDING · 跑腿员接单"),
        "detail": (750, 520, 300, 120, "需求详情", "角色 + 状态 → 操作"),
        "orders": (130, 520, 300, 120, "我的订单", "published / accepted"),
        "profile": (750, 830, 300, 120, "个人中心", "角色切换 · 消息"),
        "messages": (1370, 520, 300, 120, "消息通知", "点击跳转对应订单"),
    }
    centers = {}
    for key, (x, y, w, h, title, sub) in nodes.items():
        rounded(draw, (x, y, x + w, y + h), 26)
        draw.rounded_rectangle((x + 40, y + 22, x + w - 40, y + 28), radius=3, fill=BRAND_SOFT)
        fitted_text(draw, (x + w / 2, y + 30), title, 29, w - 30, INK, True, "ma", 22)
        fitted_text(draw, (x + w / 2, y + 78), sub, 19, w - 30, MUTED, False, "ma", 13)
        centers[key] = (x, y, w, h)

    hx, hy, hw, hh = centers["home"]
    px, py, pw, ph = centers["publish"]
    lx, ly, lw, lh = centers["hall"]
    dx, dy, dw, dh = centers["detail"]
    ox, oy, ow, oh = centers["orders"]
    mx, my, mw, mh = centers["messages"]
    fx, fy, fw, fh = centers["profile"]

    # 首页 → 发布需求 / 接单大厅
    arrow(draw, (hx + hw, hy + 60), (px, py + 60), BRAND, 5, label="选择类型 → ?type=PARCEL", label_pos=((hx + hw + px) / 2, hy + 28))
    arrow(draw, (hx, hy + 60), (lx + lw, ly + 60), BRAND, 5, label="去接单", label_pos=((hx + lx + lw) / 2, hy + 28))

    # 三者 → 需求详情
    arrow(draw, (hx + hw / 2, hy + hh), (dx + dw / 2, dy), BRAND, 5, label="进行中订单 → ?id=&from=home", label_pos=(dx + dw / 2, hy + hh + 46))
    arrow(draw, (lx + lw - 30, ly + lh), (dx + 30, dy), BRAND, 5, label="点击需求 → ?id=&from=hall", label_pos=(lx + lw + 100, ly + lh + 48))
    arrow(draw, (px + 80, py + ph), (dx + dw - 30, dy), BRAND, 5, label="提交成功 → 新订单详情", label_pos=(px - 120, py + ph + 48))

    # 详情与订单列表、消息通知之间
    arrow(draw, (dx, dy + 80), (ox + ow, oy + 80), BRAND, 5, both=True, label="点击卡片 / 返回列表", label_pos=((dx + ox + ow) / 2, dy + 40))
    arrow(draw, (mx, my + 60), (dx + dw, dy + 60), BRAND, 5, label="点击通知 → ?id=&from=messages", label_pos=((dx + dw + mx) / 2, my - 34))

    # 个人中心 → 我的订单 / 消息通知
    arrow(draw, (fx + 40, fy), (ox + ow - 50, oy + oh), BRAND, 5, label="我发布的 / 我接的单 → ?scope=", label_pos=(520, 730))
    arrow(draw, (fx + fw - 40, fy), (mx + 40, my + mh), BRAND, 5, label="消息通知", label_pos=(1200, 730))

    # 底部说明
    draw.rounded_rectangle((90, 1020, 1710, 1096), radius=20, fill=WHITE, outline=LINE, width=2)
    text(draw, (116, 1042), "底部 tabBar：首页 / 我的订单 / 个人中心", 23, BRAND_DEEP, True)
    fitted_text(draw, (660, 1042), "参数：id=订单 ID · type=需求类型 · scope=published|accepted · from=home|hall|orders|messages", 22, 1020, MUTED, False, "la", 14)
    fitted_text(draw, (90, 1108), "说明：跑腿员在「接单大厅」点击需求后进入详情执行接单；普通用户若打开他人待接需求，会在详情页看到身份切换引导；个人中心也可进入接单大厅。", 21, 1620, MUTED, False, "la", 14)

    image.save(OUT / "图1-页面流程图.png", quality=95)


# ---------------- 图 2 架构与请求流程 ----------------

def architecture():
    W, H = 1800, 1340
    image, draw = background(
        "橙风跑腿 · 前端架构与前后端联调流程",
        "页面 / 组件 / 服务 / 请求封装 / Mock API 分层；domain.js 作为类型、状态、动作和校验的单一契约来源。",
        W, H
    )

    layers = [
        {
            "title": "1 页面层（原生微信小程序）",
            "sub": "每个页面由 .js / .json / .wxml / .wxss 组成，页面只负责数据加载与事件转发",
            "y": 180, "h": 176,
            "items": ["首页", "发布需求", "接单大厅", "我的订单", "需求详情", "个人中心", "消息通知"]
        },
        {
            "title": "2 组件层与全局状态",
            "sub": "组件自包含样式，通过 properties 接收数据、triggerEvent 回传事件；store 维护 user / role / unreadCount",
            "y": 386, "h": 166,
            "items": ["order-card", "status-tag", "empty-state", "action-bar", "store 全局状态"]
        },
        {
            "title": "3 服务层与工具层",
            "sub": "services 封装业务接口；request 统一 token、超时、loading、401 重登重放；upload / draft / domain 解耦图片、草稿与共享契约",
            "y": 586, "h": 178,
            "items": ["services/auth", "services/orders", "services/notifications", "utils/request", "utils/upload", "utils/draft", "domain.js 共享契约"]
        },
        {
            "title": "4 本地 Mock API（Node http，无第三方依赖）",
            "sub": "接口统一返回 { code, message, data }；JSON 文件持久化演示数据；越权、状态冲突与参数校验都在服务端再验一次",
            "y": 794, "h": 200,
            "items": ["auth\n/auth/login /me /role", "orders\n列表·发布·流转·评价", "uploads\nmultipart + 魔数校验", "notifications\n列表 / 全部已读", "JSON Store\nserver/data/store.json"]
        },
        {
            "title": "5 调试与自动化验证",
            "sub": "原生小程序由微信开发者工具编译并做测试号真机预览；同接口、同契约的 H5 调试版与 Node 测试负责自动化回归",
            "y": 1026, "h": 190,
            "items": ["H5 调试版\n同一 /api + domain.js", "Playwright E2E\n48 项断言 + 截图", "Node 测试\n21 项 API/领域断言", "静态编译检查\n221 个检查项"]
        }
    ]

    for index, layer in enumerate(layers):
        y = layer["y"]
        h = layer["h"]
        draw.rounded_rectangle((90, y, 1710, y + h), radius=26, fill=WHITE, outline=LINE, width=2)
        text(draw, (118, y + 18), layer["title"], 28, INK, True)
        fitted_text(draw, (118, y + 58), layer["sub"], 19, 1540, MUTED, False, "la", 14)
        items = layer["items"]
        display_y = y + 94
        has_multiline = any("\n" in item for item in items)
        item_h = 80 if has_multiline else 64
        gap = 14
        available = 1500
        width = (available - gap * (len(items) - 1)) / len(items)
        start_x = 118
        for i, item in enumerate(items):
            x = start_x + i * (width + gap)
            box = (x, display_y, x + width, display_y + item_h)
            is_domain = item.startswith("domain.js")
            is_h5 = item.startswith("H5")
            fill = BRAND_SOFT if is_domain else (GREEN_SOFT if is_h5 else (255, 252, 249))
            outline = BRAND if is_domain else (LINE if not is_h5 else (207, 235, 223))
            draw.rounded_rectangle(box, radius=16, fill=fill, outline=outline, width=2)
            if "\n" in item:
                title, sub = item.split("\n", 1)
                fitted_text(draw, (x + width / 2, display_y + 15), title, 22, width - 18, INK, True, "ma", 14)
                fitted_text(draw, (x + width / 2, display_y + 44), sub, 16, width - 18, MUTED, False, "ma", 11)
            else:
                fitted_text(draw, (x + width / 2, display_y + item_h / 2 - 2), item, 22, width - 16, INK, True, "mm", 12)

        if index < len(layers) - 1:
            next_y = layers[index + 1]["y"]
            arrow(draw, (900, y + h), (900, next_y), BRAND, 4)
            draw.rounded_rectangle((916, y + h + 5, 1010, y + h + 31), radius=13, fill=BG, outline=LINE, width=1)
            text(draw, (963, y + h + 18), "调用", 16, BRAND_DEEP, True, anchor="mm")

    draw.rounded_rectangle((90, 1262, 1710, 1322), radius=18, fill=WHITE, outline=LINE, width=2)
    fitted_text(
        draw,
        (114, 1273),
        "联调关键：domain.js 被小程序、H5 调试版、Mock API 共同 require；401 → 清 token → /auth/login → 重放一次；403 / 409 / 400 分别对应越权、状态冲突和表单校验；图片上传后用 /uploads 静态路径回显。",
        20, 1560, (126, 92, 66), False, "la", 13
    )

    image.save(OUT / "图2-架构与请求流程.png", quality=95)


# ---------------- 图 3 订单状态机与角色动作 ----------------

def state_machine():
    W, H = 1800, 1070
    image, draw = background(
        "橙风跑腿 · 订单状态机与角色动作",
        "状态契约：PENDING 待接单 → ONGOING 进行中 → COMPLETED 已完成；PENDING → CANCELLED 已取消。",
        W, H
    )

    # 角色
    x = 92
    x = pill(draw, (x, 160), "普通用户 USER", BLUE_SOFT, BLUE)
    x += 14
    x = pill(draw, (x, 160), "跑腿员 RUNNER", GREEN_SOFT, GREEN)
    x += 14
    pill(draw, (x, 160), "角色可切换，动作由「角色 + 状态」共同决定", BRAND_SOFT, BRAND_DEEP)

    states = {
        "pending": (190, 350, 320, 130, "PENDING", "待接单", "等待跑腿员接单", AMBER_SOFT, AMBER),
        "ongoing": (740, 350, 320, 130, "ONGOING", "进行中", "跑腿员正在处理", BLUE_SOFT, BLUE),
        "completed": (1290, 350, 320, 130, "COMPLETED", "已完成", "可评价", GREEN_SOFT, GREEN),
        "cancelled": (740, 620, 320, 130, "CANCELLED", "已取消", "终态，仅查看", (242, 239, 236), (125, 113, 103)),
    }
    for key, (x, y, w, h, code, label, hint, fill, color) in states.items():
        draw.rounded_rectangle((x + 6, y + 10, x + w + 6, y + h + 10), radius=26, fill=(250, 240, 232))
        draw.rounded_rectangle((x, y, x + w, y + h), radius=26, fill=fill, outline=color, width=2)
        text(draw, (x + w / 2, y + 26), code, 19, color, True, anchor="ma")
        text(draw, (x + w / 2, y + 52), label, 32, INK, True, anchor="ma")
        text(draw, (x + w / 2, y + 96), hint, 19, MUTED, anchor="ma")

    arrow(draw, (510, 415), (740, 415), BRAND, 6, label="跑腿员接单", label_pos=(625, 382))
    text(draw, (625, 438), "非发布者 · 仅 RUNNER", 18, MUTED, anchor="ma")

    arrow(draw, (1060, 415), (1290, 415), BRAND, 6, label="跑腿员标记完成", label_pos=(1175, 382))
    text(draw, (1175, 438), "仅接单跑腿员", 18, MUTED, anchor="ma")

    # 取消：从 PENDING 底部折线到 CANCELLED 左侧
    draw.line([(350, 480), (350, 685), (700, 685)], fill=RED, width=5, joint="curve")
    arrow_head(draw, (740, 685), (700, 685), RED, 18)
    draw.rounded_rectangle((392, 592, 652, 634), radius=16, fill=BG, outline=LINE, width=1)
    text(draw, (522, 613), "发布者取消 · 仅待接单时", 19, RED, True, anchor="mm")

    # 评价说明：评价只是附加记录，不改变 COMPLETED 状态
    draw.line([(1450, 480), (1450, 552)], fill=MUTED, width=3, joint="curve")
    draw.rounded_rectangle((1190, 560, 1710, 640), radius=18, fill=BG, outline=LINE, width=2)
    text(draw, (1220, 578), "评价记录 reviews[]", 22, INK, True)
    text(draw, (1220, 608), "仅发布者评价跑腿员一次；不改变 COMPLETED 状态。", 18, MUTED)

    # 动作矩阵
    draw.rounded_rectangle((90, 830, 1710, 1004), radius=24, fill=WHITE, outline=LINE, width=2)
    text(draw, (118, 850), "驱动底部操作栏的动作映射", 25, INK, True)
    cards = [
        ("待接单", AMBER_SOFT, AMBER, ["发布者：取消订单", "跑腿员（非发布者）：立即接单", "其他普通用户：无动作 / 身份引导"]),
        ("进行中", BLUE_SOFT, BLUE, ["接单跑腿员：标记完成", "发布者：查看进度", "联系方式此时对双方可见"]),
        ("已完成", GREEN_SOFT, GREEN, ["未评价的发布者：评价跑腿员", "评价后：无动作", "状态不可再回退"]),
        ("已取消", (242, 239, 236), (125, 113, 103), ["仅查看", "不允许接单 / 完成 / 评价", "由发布者在待接单阶段触发"]),
    ]
    cw = 365
    gap = 22
    for i, (title, fill, color, items) in enumerate(cards):
        x = 118 + i * (cw + gap)
        y = 890
        draw.rounded_rectangle((x, y, x + cw, y + 94), radius=16, fill=fill, outline=(ceil_outline(fill)), width=1)
        text(draw, (x + 16, y + 12), title, 22, color, True)
        for j, item in enumerate(items):
            text(draw, (x + 16, y + 38 + j * 20), "· " + item, 15, INK if j == 0 else MUTED)

    text(draw, (90, 1026), "服务端对非法流转统一返回 409 ORDER_STATE_CONFLICT；非法角色 / 非参与方返回 403；这类边界由 API 测试与前端动作映射共同保证。", 20, MUTED)

    image.save(OUT / "图3-订单状态与角色动作.png", quality=95)


def ceil_outline(fill):
    return tuple(max(0, c - 18) for c in fill)


if __name__ == "__main__":
    page_flow()
    architecture()
    state_machine()
    print("diagrams ->", OUT)
