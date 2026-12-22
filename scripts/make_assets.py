# -*- coding: utf-8 -*-
"""生成本地演示素材：TabBar 图标与四张示例图片（全部为脚本绘制的原创扁平插画）。"""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
ICON_DIRS = [ROOT / "miniprogram" / "assets" / "icons", ROOT / "web" / "assets" / "icons"]
SEED_DIR = ROOT / "server" / "seed"
FONT_BOLD = r"C:\Windows\Fonts\msyhbd.ttc"
FONT_REGULAR = r"C:\Windows\Fonts\msyh.ttc"
FONT_LIGHT = r"C:\Windows\Fonts\msyhl.ttc"

GRAY = (169, 155, 145, 255)
ORANGE = (255, 107, 53, 255)
ORANGE_DEEP = (233, 85, 36, 255)
CREAM = (255, 250, 244, 255)


def font(size, bold=True):
    path = FONT_BOLD if bold else FONT_REGULAR
    return ImageFont.truetype(path, size)


def rounded(draw, box, radius, fill=None, outline=None, width=1):
    draw.rounded_rectangle(box, radius=radius, fill=fill, outline=outline, width=width)


# ---------- 图标 ----------

def make_icon(kind, active):
    ss = 4
    size = 81
    canvas = Image.new("RGBA", (size * ss, size * ss), (0, 0, 0, 0))
    draw = ImageDraw.Draw(canvas)
    color = ORANGE if active else GRAY
    stroke = 5 * ss

    def pt(x, y):
        return (x * ss, y * ss)

    def line(points, fill=color, width=stroke):
        draw.line([pt(x, y) for x, y in points], fill=fill, width=width, joint="curve")
        # round caps
        r = width // 2
        for x, y in (points[0], points[-1]):
            cx, cy = pt(x, y)
            draw.ellipse((cx - r, cy - r, cx + r, cy + r), fill=fill)

    if kind == "home":
        if active:
            draw.polygon([pt(12, 40), pt(40.5, 15), pt(69, 40)], fill=color)
            rounded(draw, [pt(20, 38)[0], pt(20, 38)[1], pt(61, 67)[0], pt(61, 67)[1]], 5 * ss, fill=color)
            rounded(draw, [pt(35, 48)[0], pt(35, 48)[1], pt(46, 67)[0], pt(46, 67)[1]], 3 * ss, fill=(255, 255, 255, 235))
        else:
            line([(13, 40), (40.5, 15), (68, 40)], color, stroke)
            line([(22, 37), (22, 66), (59, 66), (59, 37)], color, stroke)
            line([(35, 66), (35, 49), (46, 49), (46, 66)], color, stroke)
    elif kind == "orders":
        if active:
            rounded(draw, [pt(16, 17)[0], pt(16, 17)[1], pt(65, 71)[0], pt(65, 71)[1]], 8 * ss, fill=color)
            rounded(draw, [pt(26, 12)[0], pt(26, 12)[1], pt(55, 24)[0], pt(55, 24)[1]], 5 * ss, fill=ORANGE_DEEP)
            for y, w in [(33, 24), (43, 19), (53, 23)]:
                line([(30, y), (30 + w, y)], (255, 255, 255, 240), 4 * ss)
        else:
            rounded(draw, [pt(17, 18)[0], pt(17, 18)[1], pt(64, 70)[0], pt(64, 70)[1]], 8 * ss, outline=color, width=stroke)
            rounded(draw, [pt(27, 12)[0], pt(27, 12)[1], pt(54, 24)[0], pt(54, 24)[1]], 4 * ss, fill=CREAM, outline=color, width=stroke)
            for y, w in [(34, 21), (44, 16), (54, 20)]:
                line([(29, y), (29 + w, y)], color, 4 * ss)
    elif kind == "profile":
        if active:
            draw.ellipse([pt(29, 13)[0], pt(29, 13)[1], pt(52, 36)[0], pt(52, 36)[1]], fill=color)
            draw.pieslice([pt(15, 39)[0], pt(15, 39)[1], pt(66, 86)[0], pt(66, 86)[1]], 180, 360, fill=color)
        else:
            draw.ellipse([pt(29, 13)[0], pt(29, 13)[1], pt(52, 36)[0], pt(52, 36)[1]], outline=color, width=stroke)
            draw.arc([pt(16, 40)[0], pt(16, 40)[1], pt(65, 86)[0], pt(65, 86)[1]], 185, 355, fill=color, width=stroke)

    result = canvas.resize((size, size), Image.LANCZOS)
    for directory in ICON_DIRS:
        directory.mkdir(parents=True, exist_ok=True)
        suffix = "-active" if active else ""
        result.save(directory / f"{kind}{suffix}.png")


# ---------- 插画 ----------

SIZE = 640


def gradient_background(top, bottom):
    image = Image.new("RGB", (SIZE, SIZE), top)
    pixels = image.load()
    for y in range(SIZE):
        ratio = y / (SIZE - 1)
        color = tuple(int(top[i] + (bottom[i] - top[i]) * ratio) for i in range(3))
        for x in range(SIZE):
            pixels[x, y] = color
    return image.convert("RGBA")


def soft_shadow(image, box, blur=26, alpha=70):
    layer = Image.new("RGBA", image.size, (0, 0, 0, 0))
    draw = ImageDraw.Draw(layer)
    draw.ellipse(box, fill=(103, 65, 36, alpha))
    layer = layer.filter(ImageFilter.GaussianBlur(blur))
    image.alpha_composite(layer)


def parcel_image():
    image = gradient_background((255, 244, 226), (255, 218, 186))
    draw = ImageDraw.Draw(image)
    # 装饰
    draw.ellipse((450, -90, 760, 220), fill=(255, 205, 151, 150))
    draw.ellipse((-130, 430, 200, 760), fill=(255, 229, 199, 180))
    for x, y, r in [(90, 110, 7), (125, 168, 4), (555, 355, 5), (508, 70, 6)]:
        draw.ellipse((x - r, y - r, x + r, y + r), fill=(255, 255, 255, 190))
    soft_shadow(image, (125, 492, 520, 568), 24, 60)
    # 箱子 3D
    draw.polygon([(150, 250), (360, 190), (515, 250), (305, 315)], fill=(236, 187, 134, 255))
    draw.polygon([(150, 250), (305, 315), (305, 525), (150, 450)], fill=(214, 154, 104, 255))
    draw.polygon([(305, 315), (515, 250), (515, 450), (305, 525)], fill=(246, 202, 153, 255))
    # 封箱胶带
    draw.polygon([(230, 278), (380, 223), (440, 249), (291, 304)], fill=(255, 224, 168, 190))
    draw.polygon([(291, 304), (440, 249), (440, 268), (291, 324)], fill=(238, 194, 129, 180))
    # 运单
    label = Image.new("RGBA", (154, 122), (255, 255, 255, 245))
    ldraw = ImageDraw.Draw(label)
    ldraw.rounded_rectangle((0, 0, 153, 121), radius=8, fill=(255, 255, 255, 245))
    ldraw.rectangle((9, 9, 50, 35), fill=(48, 37, 29, 255))
    ldraw.rectangle((17, 16, 42, 28), fill=(255, 255, 255, 255))
    ldraw.rectangle((60, 14, 138, 24), fill=(219, 202, 183, 255))
    ldraw.rectangle((60, 32, 118, 40), fill=(232, 217, 201, 255))
    for i in range(4):
        for j in range(4):
            ldraw.rectangle((20 + i * 12, 54 + j * 12, 28 + i * 12, 62 + j * 12), fill=(58, 44, 35, 255))
    ldraw.rectangle((82, 64, 138, 72), fill=(215, 197, 177, 255))
    ldraw.rectangle((82, 82, 122, 90), fill=(226, 211, 194, 255))
    image.alpha_composite(label, (360, 363))
    # 贴纸
    draw.rounded_rectangle((168, 330, 284, 366), radius=18, fill=(255, 107, 53, 235))
    draw.text((226, 346), "橙风跑腿", font=font(21), fill=(255, 255, 255, 255), anchor="mm")
    # 顶部小文字
    draw.rounded_rectangle((38, 40, 196, 83), radius=21, fill=(255, 255, 255, 175))
    draw.text((117, 61), "东区菜鸟驿站", font=font(19), fill=(147, 93, 46, 255), anchor="mm")
    return image


def drinks_image():
    image = gradient_background((255, 242, 246), (255, 221, 228))
    draw = ImageDraw.Draw(image)
    draw.ellipse((390, -80, 720, 250), fill=(255, 203, 214, 160))
    draw.ellipse((-130, 420, 210, 760), fill=(255, 229, 235, 200))
    soft_shadow(image, (120, 512, 540, 574), 24, 55)
    # 左杯：柠檬水
    cup_left = [(162, 235), (312, 235), (290, 540), (184, 540)]
    draw.polygon(cup_left, fill=(255, 250, 205, 235))
    draw.rectangle((184, 300, 290, 540), fill=(255, 231, 139, 150))
    draw.ellipse((154, 204, 320, 262), fill=(255, 255, 255, 240))
    draw.ellipse((164, 212, 310, 252), fill=(255, 246, 197, 255))
    draw.ellipse((202, 218, 272, 252), fill=(255, 228, 120, 255))
    draw.line([(252, 164), (228, 434)], fill=(255, 145, 145, 255), width=13)
    draw.ellipse((243, 151, 267, 175), fill=(255, 145, 145, 255))
    # 柠檬片
    draw.ellipse((207, 320, 283, 396), fill=(255, 205, 88, 230))
    draw.ellipse((219, 332, 271, 384), fill=(255, 238, 158, 235))
    for angle in range(0, 360, 60):
        import math
        x = 245 + 15 * math.cos(math.radians(angle))
        y = 358 + 15 * math.sin(math.radians(angle))
        draw.ellipse((x - 2, y - 2, x + 2, y + 2), fill=(255, 255, 255, 170))
    # 冰块
    for box in [(198, 423, 234, 456), (250, 452, 286, 486), (210, 482, 240, 510)]:
        draw.rounded_rectangle(box, radius=8, fill=(255, 255, 255, 135), outline=(255, 255, 255, 180), width=2)
    # 右杯：莓果茶
    cup_right = [(352, 264), (500, 264), (480, 541), (372, 541)]
    draw.polygon(cup_right, fill=(255, 190, 202, 220))
    draw.rectangle((370, 330, 482, 541), fill=(229, 104, 128, 135))
    draw.ellipse((344, 233, 508, 291), fill=(255, 255, 255, 245))
    draw.ellipse((355, 241, 497, 280), fill=(248, 176, 187, 255))
    draw.line([(455, 188), (430, 450)], fill=(120, 204, 178, 255), width=13)
    draw.ellipse((446, 175, 470, 199), fill=(120, 204, 178, 255))
    for x, y, r in [(400, 420, 8), (448, 470, 10), (414, 500, 6), (452, 388, 6)]:
        draw.ellipse((x - r, y - r, x + r, y + r), fill=(255, 255, 255, 95))
    # 标签与装饰
    draw.rounded_rectangle((38, 40, 180, 83), radius=21, fill=(255, 255, 255, 180))
    draw.text((109, 61), "少冰 · 少糖", font=font(19), fill=(177, 87, 108, 255), anchor="mm")
    draw.text((102, 592), "校门口蜜雪冰城", font=font(19), fill=(170, 105, 112, 255), anchor="mm")
    for x, y, color in [(445, 140, (255, 151, 172, 190)), (90, 340, (255, 255, 255, 190)), (520, 385, (255, 255, 255, 180))]:
        draw.ellipse((x - 6, y - 6, x + 6, y + 6), fill=color)
    return image


def docs_image():
    image = gradient_background((238, 245, 255), (208, 225, 252))
    draw = ImageDraw.Draw(image)
    draw.ellipse((410, -100, 760, 235), fill=(185, 209, 253, 160))
    draw.ellipse((-130, 430, 230, 800), fill=(226, 238, 255, 200))
    soft_shadow(image, (110, 494, 530, 574), 24, 55)
    # 文件夹背面
    draw.rounded_rectangle((134, 320, 506, 548), radius=22, fill=(74, 122, 220, 255))
    draw.polygon([(134, 330), (238, 258), (310, 258), (350, 330)], fill=(61, 105, 206, 255))
    # 纸张
    draw.rounded_rectangle((194, 240, 450, 496), radius=10, fill=(255, 255, 255, 250))
    for y, w in [(286, 205), (322, 185), (358, 210), (394, 160)]:
        draw.rectangle((228, y, 228 + w, y + 9), fill=(212, 222, 242, 255))
    draw.rounded_rectangle((228, 426, 370, 462), radius=8, fill=(231, 238, 250, 255))
    # 印章
    draw.ellipse((348, 268, 442, 362), outline=(230, 83, 82, 255), width=9)
    draw.text((395, 315), "已阅", font=font(29), fill=(230, 83, 82, 255), anchor="mm")
    # 文件夹前盖
    draw.polygon([(134, 386), (506, 386), (506, 548), (134, 548)], fill=(92, 140, 236, 255))
    draw.rounded_rectangle((134, 374, 506, 560), radius=22, fill=(83, 131, 229, 255))
    draw.arc((286, 452, 402, 552), 200, 340, fill=(49, 91, 187, 255), width=12)
    # 回形针
    draw.arc((426, 290, 480, 366), 200, 355, fill=(255, 255, 255, 205), width=7)
    draw.arc((420, 280, 474, 356), 195, 360, fill=(255, 255, 255, 190), width=7)
    draw.rounded_rectangle((38, 40, 160, 83), radius=21, fill=(255, 255, 255, 190))
    draw.text((99, 61), "盖章材料", font=font(19), fill=(64, 101, 182, 255), anchor="mm")
    for x, y in [(520, 170), (84, 280), (556, 330)]:
        draw.ellipse((x - 6, y - 6, x + 6, y + 6), fill=(255, 255, 255, 195))
    return image


def coffee_image():
    image = gradient_background((255, 248, 237), (244, 222, 193))
    draw = ImageDraw.Draw(image)
    draw.ellipse((410, -110, 780, 250), fill=(255, 221, 179, 160))
    draw.ellipse((-150, 470, 220, 780), fill=(255, 238, 211, 200))
    soft_shadow(image, (160, 510, 500, 574), 24, 55)
    # 杯盖
    draw.rounded_rectangle((214, 206, 434, 254), radius=20, fill=(91, 67, 51, 255))
    draw.rounded_rectangle((232, 190, 416, 230), radius=18, fill=(120, 90, 68, 255))
    # 杯身
    draw.polygon([(226, 250), (422, 250), (392, 540), (256, 540)], fill=(255, 252, 246, 250))
    draw.polygon([(236, 320), (412, 320), (392, 540), (256, 540)], fill=(217, 160, 112, 255))
    draw.polygon([(242, 330), (406, 330), (390, 500), (258, 500)], fill=(232, 182, 137, 255))
    draw.ellipse((238, 244, 410, 274), fill=(247, 232, 213, 255))
    draw.text((324, 409), "冰美式", font=font(27), fill=(255, 248, 238, 255), anchor="mm")
    draw.text((324, 448), "少冰 · 不加糖", font=font(15), fill=(255, 241, 223, 235), anchor="mm")
    # 吸管和杯套装饰
    draw.line([(374, 138), (350, 290)], fill=(113, 195, 166, 255), width=15)
    draw.ellipse((363, 127, 389, 153), fill=(113, 195, 166, 255))
    draw.ellipse((252, 516, 392, 554), fill=(70, 48, 35, 210))
    # 蒸汽
    for x in (280, 324, 368):
        draw.arc((x - 24, 70, x + 24, 170), 240, 60, fill=(255, 255, 255, 165), width=10)
    # 咖啡豆
    for x, y, angle in [(114, 480, -25), (520, 458, 30), (490, 528, -12)]:
        bean = Image.new("RGBA", (70, 46), (0, 0, 0, 0))
        bdraw = ImageDraw.Draw(bean)
        bdraw.ellipse((5, 5, 65, 41), fill=(111, 73, 45, 230))
        bdraw.arc((18, 11, 54, 35), 250, 80, fill=(232, 198, 163, 220), width=4)
        bean = bean.rotate(angle, expand=True, resample=Image.BICUBIC)
        image.alpha_composite(bean, (x - 35, y - 23))
    draw.rounded_rectangle((38, 40, 160, 83), radius=21, fill=(255, 255, 255, 190))
    draw.text((99, 61), "一食堂瑞幸", font=font(19), fill=(110, 80, 55, 255), anchor="mm")
    return image


def main():
    for kind in ("home", "orders", "profile"):
        make_icon(kind, False)
        make_icon(kind, True)

    SEED_DIR.mkdir(parents=True, exist_ok=True)
    parcel_image().convert("RGB").save(SEED_DIR / "parcel.png", quality=95)
    drinks_image().convert("RGB").save(SEED_DIR / "drinks.png", quality=95)
    docs_image().convert("RGB").save(SEED_DIR / "docs.png", quality=95)
    coffee_image().convert("RGB").save(SEED_DIR / "coffee.png", quality=95)

    print("TabBar icons ->", ", ".join(str(d) for d in ICON_DIRS))
    print("Seed images ->", SEED_DIR)


if __name__ == "__main__":
    main()
