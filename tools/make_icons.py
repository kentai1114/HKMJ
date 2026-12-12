# 產生 app 圖示（要 macOS 內置字體同 Pillow）：python3 tools/make_icons.py icons
import sys, math, random
from PIL import Image, ImageDraw, ImageFont, ImageFilter, ImageChops

S = 2048  # 大畫布，最後縮細（抗鋸齒）
FONT = ImageFont.truetype('/System/Library/Fonts/Supplemental/Songti.ttc', 10, index=2)  # Songti TC Bold

def font(sz, fav=False, ch=''):
    if ch == '發': return ImageFont.truetype('/System/Library/Fonts/Supplemental/Songti.ttc', int(sz * 1.02), index=2)  # 繁體
    if fav: return ImageFont.truetype('/System/Library/Fonts/STHeiti Medium.ttc', sz, index=0)
    return ImageFont.truetype('/System/Library/Fonts/Supplemental/Songti.ttc', sz, index=0)  # Songti Black

def felt(size):
    # 綠絨枱：放射漸變 + 細紋理
    im = Image.new('RGB', (size, size))
    px = im.load()
    c0, c1 = (34, 120, 88), (9, 48, 36)
    cx, cy = size * 0.5, size * 0.42
    R = size * 0.78
    for y in range(size):
        for x in range(0, size):
            d = min(1, math.hypot(x - cx, y - cy) / R)
            d = d ** 1.3
            px[x, y] = tuple(int(c0[i] + (c1[i] - c0[i]) * d) for i in range(3))
    random.seed(7)
    noise = Image.effect_noise((size, size), 18).convert('L')
    noise = noise.filter(ImageFilter.GaussianBlur(1.2))
    im = Image.blend(im, Image.merge('RGB', (noise, noise, noise)), 0.05)
    return im

def tile(w, h, ch, color, back=(22, 110, 84), fav=False):
    """一隻立體麻雀牌：象牙面 + 綠色牌背（底部厚度）"""
    pad = int(w * 0.12)
    depth = int(h * 0.075)
    im = Image.new('RGBA', (w + pad * 2, h + depth + pad * 2), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    r = int(w * 0.16)
    x0, y0 = pad, pad
    # 牌背（綠）厚度
    d.rounded_rectangle((x0, y0 + depth, x0 + w, y0 + h + depth), r, fill=back)
    d.rounded_rectangle((x0, y0 + depth * 0.55, x0 + w, y0 + h + depth * 0.55), r, fill=(240, 233, 212))
    # 牌面：上光下暗漸變
    face = Image.new('RGBA', (w, h))
    fd = ImageDraw.Draw(face)
    for yy in range(h):
        t = yy / h
        c = (int(255 - 10 * t), int(252 - 14 * t), int(242 - 22 * t), 255)
        fd.line([(0, yy), (w, yy)], fill=c)
    mask = Image.new('L', (w, h), 0)
    ImageDraw.Draw(mask).rounded_rectangle((0, 0, w - 1, h - 1), r, fill=255)
    im.paste(face, (x0, y0), mask)
    # 牌面高光邊
    d.rounded_rectangle((x0 + 3, y0 + 3, x0 + w - 3, y0 + h - 3), r - 3, outline=(255, 255, 255, 140), width=max(2, w // 90))
    # 字
    f = font(int(h * 0.62), fav, ch)
    bb = d.textbbox((0, 0), ch, font=f)
    tx = x0 + (w - (bb[2] - bb[0])) / 2 - bb[0]
    ty = y0 + (h - (bb[3] - bb[1])) / 2 - bb[1] - h * 0.01
    # 字嘅淡陰影（刻字感）
    d.text((tx + w * 0.006, ty + w * 0.01), ch, font=f, fill=(0, 0, 0, 40))
    d.text((tx, ty), ch, font=f, fill=color)
    return im

def shadow_of(im, blur, alpha=0.45, offset=(0, 0)):
    a = im.split()[-1].point(lambda v: int(v * alpha))
    sh = Image.new('RGBA', im.size, (0, 0, 0, 0))
    sh.putalpha(a)
    sh = sh.filter(ImageFilter.GaussianBlur(blur))
    return sh

def sparkle(d, cx, cy, r, color):
    # 四角星（代表 AI）
    pts = []
    for k in range(8):
        ang = math.pi / 4 * k - math.pi / 2
        rr = r if k % 2 == 0 else r * 0.28
        pts.append((cx + rr * math.cos(ang), cy + rr * math.sin(ang)))
    d.polygon(pts, fill=color)

def make(scale=1.0, bg=True):
    base = felt(S // 4).resize((S, S), Image.BICUBIC) if bg else Image.new('RGB', (S, S), (15, 61, 46))
    canvas = base.convert('RGBA')
    tw, th = int(S * 0.36 * scale), int(S * 0.48 * scale)
    back_t = tile(tw, th, '發', (22, 120, 60))
    front_t = tile(tw, th, '中', (200, 32, 40))
    cx, cy = S / 2, S / 2 + S * 0.02 * scale
    def place(t, ang, dx, dy):
        rt = t.rotate(ang, resample=Image.BICUBIC, expand=True)
        pos = (int(cx + dx - rt.width / 2), int(cy + dy - rt.height / 2))
        sh = shadow_of(rt, S * 0.018, 0.55)
        canvas.alpha_composite(sh, (pos[0] + int(S * 0.012), pos[1] + int(S * 0.03)))
        canvas.alpha_composite(rt, pos)
    place(back_t, 14, -S * 0.11 * scale, -S * 0.015 * scale)
    place(front_t, -8, S * 0.09 * scale, S * 0.02 * scale)
    # AI 星星（金色）
    glow = Image.new('RGBA', (S, S), (0, 0, 0, 0))
    gd = ImageDraw.Draw(glow)
    sx, sy = S / 2 + S * 0.27 * scale, S / 2 - S * 0.27 * scale
    sparkle(gd, sx, sy, S * 0.075 * scale, (255, 214, 102, 255))
    sparkle(gd, sx - S * 0.1 * scale, sy - S * 0.03 * scale, S * 0.03 * scale, (255, 232, 160, 255))
    halo = glow.filter(ImageFilter.GaussianBlur(S * 0.02))
    canvas.alpha_composite(halo)
    canvas.alpha_composite(halo)
    canvas.alpha_composite(glow)
    return canvas.convert('RGB')

out = sys.argv[1] if len(sys.argv) > 1 else 'icons'
full = make(1.0)
safe = make(0.8)   # maskable：內容縮入安全區
full.resize((512, 512), Image.LANCZOS).save(out + '/icon-512.png', optimize=True)
full.resize((192, 192), Image.LANCZOS).save(out + '/icon-192.png', optimize=True)
full.resize((180, 180), Image.LANCZOS).save(out + '/apple-touch-icon.png', optimize=True)
safe.resize((512, 512), Image.LANCZOS).save(out + '/icon-maskable-512.png', optimize=True)
# favicon：細圖只用一隻中，清楚啲
fav = Image.new('RGBA', (S, S), (15, 61, 46, 255))
ft = tile(int(S * 0.62), int(S * 0.82), '中', (200, 32, 40), fav=True)
fav.alpha_composite(ft, ((S - ft.width) // 2, (S - ft.height) // 2 - int(S * 0.02)))
fav.convert('RGB').resize((32, 32), Image.LANCZOS).save(out + '/favicon-32.png', optimize=True)
