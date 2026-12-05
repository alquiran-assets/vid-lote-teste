"""Animações de apoio (b-roll) feitas por código, sem custo: 1080x1920, 3,2 s, 30 fps, sem áudio.

Uso:  python animacoes_apoio.py <nome> <saida.mp4> [<saida2.mp4> ...]
Nomes: resultado, objetivo, carreira, direcionamento, preco, metodos, sonhos.
O arquivo vai para a biblioteca de apoio do Vid Lote (o nome do arquivo é a etiqueta).
Visual: fundo azul-noturno, formas chapadas em azul-lavanda (mesma família de cor do estilo Flávio Augusto).
"""
import math
import subprocess
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFont

W, H, S, FPS, DUR = 1080, 1920, 2, 30, 3.2
N = int(FPS * DUR)
BG1, BG2 = (11, 16, 32), (30, 38, 88)
ACC, ACC2 = (124, 136, 255), (217, 220, 255)
WHITE, GOLD, GREEN, RED = (255, 255, 255), (246, 196, 92), (80, 220, 160), (255, 99, 110)


def clamp(x):
    return min(max(x, 0.0), 1.0)


def seg(t, a, b):
    return clamp((t - a) / (b - a))


def out(t):      # desacelera
    t = clamp(t)
    return 1 - (1 - t) ** 3


def inn(t):      # acelera
    t = clamp(t)
    return t ** 3


def back(t):     # passa um pouco e volta (entrada com folga)
    t = clamp(t)
    c1, c3 = 1.70158, 2.70158
    return 1 + c3 * (t - 1) ** 3 + c1 * (t - 1) ** 2


def mix(a, b, k):
    return tuple(int(a[i] + (b[i] - a[i]) * k) for i in range(3))


class Pincel:
    """Desenha em coordenadas de 1080x1920 num quadro 2x (suavizado ao reduzir)."""

    def __init__(self):
        self.img = Image.new("RGBA", (W * S, H * S), (0, 0, 0, 0))
        self.d = ImageDraw.Draw(self.img, "RGBA")

    @staticmethod
    def c(cor, a=255):
        return (*cor, int(a))

    def rect(self, x0, y0, x1, y1, cor, a=255, r=0):
        box = [x0 * S, y0 * S, x1 * S, y1 * S]
        if r:
            self.d.rounded_rectangle(box, radius=r * S, fill=self.c(cor, a))
        else:
            self.d.rectangle(box, fill=self.c(cor, a))

    def oval(self, cx, cy, rx, ry, cor=None, a=255, borda=None, w=0):
        self.d.ellipse([(cx - rx) * S, (cy - ry) * S, (cx + rx) * S, (cy + ry) * S],
                       fill=self.c(cor, a) if cor else None, outline=self.c(borda) if borda else None, width=int(w * S))

    def poly(self, pts, cor, a=255):
        self.d.polygon([(x * S, y * S) for x, y in pts], fill=self.c(cor, a))

    def line(self, pts, cor, w, a=255):
        p = [(x * S, y * S) for x, y in pts]
        self.d.line(p, fill=self.c(cor, a), width=int(w * S), joint="curve")
        for x, y in (p[0], p[-1]):   # pontas redondas
            r = w * S / 2
            self.d.ellipse([x - r, y - r, x + r, y + r], fill=self.c(cor, a))

    def texto(self, x, y, s, tam, cor, fonte="arialbd.ttf"):
        f = ImageFont.truetype(f"C:/Windows/Fonts/{fonte}", int(tam * S))
        self.d.text((x * S, y * S), s, font=f, fill=self.c(cor), anchor="mm")

    def pronto(self):
        return self.img.resize((W, H), Image.LANCZOS)


_fundo = None


def fundo_padrao(t):
    global _fundo
    if _fundo is None:
        y = np.linspace(0, 1, H)[:, None, None]
        a, b = np.array(BG1, float), np.array(BG2, float)
        g = a + (b - a) * (y ** 1.3)
        yy, xx = np.mgrid[0:H, 0:W]
        brilho = np.exp(-(((xx - W / 2) / 650) ** 2 + ((yy - H * 0.47) / 700) ** 2))[:, :, None] * 24
        _fundo = Image.fromarray(np.clip(np.broadcast_to(g, (H, W, 3)) + brilho, 0, 255).astype(np.uint8), "RGB")
    return _fundo.copy()


# ---------------------------------------------------------------- animações

def resultado(p, t):
    base = 1280
    for i in range(1, 5):   # linhas de grade
        p.rect(140, base - i * 200, 940, base - i * 200 + 3, ACC2, 22)
    p.rect(140, base, 940, base + 8, ACC2, 200, r=4)
    alt = [230, 360, 320, 540, 790]
    topos = []
    for k, h in enumerate(alt):
        g = out(seg(t, 0.1 + 0.17 * k, 0.75 + 0.17 * k))
        x0 = 180 + k * 152
        hh = h * g
        cor = GREEN if k == len(alt) - 1 else ACC
        p.rect(x0, base - hh, x0 + 112, base, cor, 255, r=14)
        topos.append((x0 + 56, base - h - 70))
    prog = out(seg(t, 1.2, 2.5))
    if prog > 0:   # linha de tendência subindo, com seta
        pts = [(170, base - 120)] + topos
        total = len(pts) - 1
        pos = prog * total
        i = int(min(pos, total - 1))
        f = pos - i
        corte = pts[:i + 1] + [(pts[i][0] + (pts[i + 1][0] - pts[i][0]) * f, pts[i][1] + (pts[i + 1][1] - pts[i][1]) * f)]
        p.line(corte, WHITE, 16)
        ex, ey = corte[-1]
        for q in corte[:-1]:
            p.oval(q[0], q[1], 17, 17, WHITE)
        dx, dy = pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]
        n = math.hypot(dx, dy)
        ux, uy = dx / n, dy / n
        if prog > 0.9:
            k = out(seg(prog, 0.9, 1.0))
            p.poly([(ex + ux * 50 * k, ey + uy * 50 * k), (ex - uy * 34 * k, ey + ux * 34 * k), (ex + uy * 34 * k, ey - ux * 34 * k)], WHITE)


def objetivo(p, t):
    cx, cy = 540, 960
    tremor = 0.0
    if t > 1.35:
        tremor = math.sin((t - 1.35) * 55) * 14 * math.exp(-(t - 1.35) * 7)
    ox, oy = tremor * 0.7, tremor
    raios = [400, 330, 260, 190, 120, 55]
    cores = [ACC2, ACC, ACC2, ACC, ACC2, RED]
    for k, (r, cor) in enumerate(zip(raios, cores)):
        g = back(seg(t, 0.05 + 0.08 * k, 0.55 + 0.08 * k))
        p.oval(cx + ox, cy + oy, r * g, r * g, cor)
    # flecha vinda do canto, cravando no centro
    k = inn(seg(t, 0.85, 1.35))
    dx, dy = 0.7071, -0.7071
    dist = (1 - k) * 1500
    tx, ty = cx + dx * dist + ox, cy + dy * dist + oy
    ax, ay = tx + dx * 430, ty + dy * 430
    p.line([(tx, ty), (ax, ay)], (235, 235, 245), 16)
    p.poly([(tx - dx * 20, ty - dy * 20), (tx + dx * 40 + dy * 30, ty + dy * 40 - dx * 30), (tx + dx * 40 - dy * 30, ty + dy * 40 + dx * 30)], (235, 235, 245))
    for off in (0, 55):   # penas
        bx, by = ax - dx * off, ay - dy * off
        p.poly([(bx, by), (bx + dx * 60 + dy * 55, by + dy * 60 - dx * 55), (bx + dx * 60 - dy * 55, by + dy * 60 + dx * 55)], RED)
    if t > 1.35:   # onda do impacto
        g = out(seg(t, 1.35, 2.2))
        p.oval(cx, cy, 60 + 420 * g, 60 + 420 * g, None, 0, borda=WHITE if g < 1 else None, w=8 * (1 - g) + 1)


def carreira(p, t):
    base, larg, alt, n = 1400, 150, 135, 5
    x0 = 165
    topos = []
    for k in range(n):
        g = out(seg(t, 0.05 + 0.15 * k, 0.55 + 0.15 * k))
        xk = x0 + k * larg
        h = alt * (k + 1)
        cor = mix(mix(BG2, ACC, 0.55), ACC, k / (n - 1))
        p.rect(xk, base - h * g, xk + larg - 6, base, cor, 255, r=10)
        topos.append((xk + larg / 2 - 3, base - h))
    # bolinha subindo degrau por degrau
    inicio = 0.95
    passo = 0.36
    t_pos = (t - inicio) / passo
    if t_pos <= 0:
        i, f = 0, 0.0
    else:
        i = int(min(t_pos, n - 1))
        f = clamp(t_pos - i) if i < n - 1 else 0.0
    ax, ay = topos[i]
    if i < n - 1:
        bx, by = topos[i + 1]
        ax, ay = ax + (bx - ax) * out(f), ay + (by - ay) * out(f) - math.sin(f * math.pi) * 110
    p.oval(ax, ay - 48, 48, 48, WHITE)
    # bandeira no topo
    if t > 2.5:
        k = out(seg(t, 2.5, 3.0))
        fx, fy = topos[-1]
        p.rect(fx + 90, fy - 260 * k, fx + 98, fy, WHITE, 255)
        ond = math.sin(t * 9) * 8
        p.poly([(fx + 98, fy - 260 * k), (fx + 250, fy - 225 * k + ond), (fx + 98, fy - 190 * k)], GOLD)


def direcionamento(p, t):
    cx, cy, R = 540, 960, 340
    g = back(seg(t, 0.0, 0.5))
    p.oval(cx, cy, (R + 40) * g, (R + 40) * g, (22, 30, 70))
    p.oval(cx, cy, R * g, R * g, None, 0, borda=ACC2, w=14)
    p.oval(cx, cy, (R - 40) * g, (R - 40) * g, None, 0, borda=ACC, w=4)
    if g > 0.95:
        for d in range(0, 360, 10):
            a = math.radians(d - 90)
            ln = 46 if d % 90 == 0 else (28 if d % 30 == 0 else 16)
            p.line([(cx + math.cos(a) * (R - 56), cy + math.sin(a) * (R - 56)),
                    (cx + math.cos(a) * (R - 56 - ln), cy + math.sin(a) * (R - 56 - ln))], ACC2, 6 if d % 90 == 0 else 3)
        for d, s in ((0, "N"), (90, "L"), (180, "S"), (270, "O")):
            a = math.radians(d - 90)
            p.texto(cx + math.cos(a) * (R - 135), cy + math.sin(a) * (R - 135), s, 52, WHITE if d == 0 else ACC2)
    alvo = 45.0   # nordeste
    giro = (1 - out(seg(t, 0.35, 1.7))) * 900
    bal = math.exp(-3.2 * max(t - 1.7, 0)) * math.cos(10 * max(t - 1.7, 0)) * 16 if t > 1.7 else 0
    ang = math.radians(alvo + giro + bal - 90)
    ux, uy = math.cos(ang), math.sin(ang)
    nx, ny = -uy, ux
    L = 250 * g
    p.poly([(cx + ux * L, cy + uy * L), (cx + nx * 42, cy + ny * 42), (cx - nx * 42, cy - ny * 42)], RED)
    p.poly([(cx - ux * L, cy - uy * L), (cx + nx * 42, cy + ny * 42), (cx - nx * 42, cy - ny * 42)], (235, 235, 245))
    p.oval(cx, cy, 24, 24, (22, 30, 70), borda=WHITE, w=6)


def _moeda(p, cx, y, rx=150, ry=46, esp=30):
    lado, topo, borda = (190, 140, 40), GOLD, (255, 226, 140)
    p.oval(cx, y + esp, rx, ry, lado)
    p.rect(cx - rx, y, cx + rx, y + esp, lado)
    p.oval(cx, y, rx, ry, topo)
    p.oval(cx, y, rx - 22, ry - 12, None, 0, borda=borda, w=4)
    p.texto(cx, y, "$", 54, (160, 110, 20))


def preco(p, t):
    chao, n = 1330, 8
    p.oval(540, chao + 40, 330, 70, (0, 0, 0), 70)
    for k in range(n):
        t0 = 0.1 + 0.3 * k
        y_final = chao - 32 * k
        dur = 0.38
        s = (t - t0) / dur
        if s < 0:
            continue
        if s < 1:
            y = y_final - (1 - inn(s)) * 1400
        else:   # quica pouquinho ao pousar
            q = t - t0 - dur
            y = y_final - abs(math.sin(q * 14)) * 26 * math.exp(-q * 9)
        _moeda(p, 540 + (6 if k % 2 else -6), y)


def metodos(p, t):
    p.rect(120, 520, 960, 1400, (255, 255, 255), 26, r=46)
    larguras = [520, 430, 560, 380]
    for k in range(4):
        y = 620 + k * 190
        s = out(seg(t, 0.1 + 0.12 * k, 0.5 + 0.12 * k))
        p.rect(180 + (1 - s) * 80, y - 4, 180 + (1 - s) * 80 + 110, y + 106, ACC2, int(60 * s), r=22)
        p.rect(330 + (1 - s) * 80, y + 28, 330 + (1 - s) * 80 + larguras[k] * s, y + 74, ACC2, int(120 * s), r=23)
        marca = out(seg(t, 0.8 + 0.5 * k, 1.1 + 0.5 * k))
        if marca > 0:
            p.rect(180, y - 4, 290, y + 106, ACC if marca < 1 else GREEN, 255, r=22)
            pts = [(206, y + 52), (228, y + 76), (268, y + 28)]
            f = marca * 2
            seg1 = pts[:2] if f <= 1 else pts
            if f <= 1:
                q = (pts[0][0] + (pts[1][0] - pts[0][0]) * f, pts[0][1] + (pts[1][1] - pts[0][1]) * f)
                p.line([pts[0], q], WHITE, 14)
            else:
                f2 = f - 1
                q = (pts[1][0] + (pts[2][0] - pts[1][0]) * f2, pts[1][1] + (pts[2][1] - pts[1][1]) * f2)
                p.line([pts[0], pts[1], q], WHITE, 14)


def fundo_sonhos(t):
    topo = mix((10, 14, 38), (70, 70, 150), out(seg(t, 0.2, 2.8)))
    meio = mix((30, 38, 88), (255, 138, 112), out(seg(t, 0.3, 2.9)))
    base = mix((38, 44, 100), (255, 204, 130), out(seg(t, 0.4, 3.0)))
    y = np.linspace(0, 1, H)[:, None, None]
    a, b, c = np.array(topo, float), np.array(meio, float), np.array(base, float)
    g = np.where(y < 0.65, a + (b - a) * (y / 0.65), b + (c - b) * ((y - 0.65) / 0.35))
    return Image.fromarray(np.broadcast_to(g, (H, W, 3)).astype(np.uint8), "RGB")


def sonhos(p, t):
    rnd = np.random.default_rng(3)
    for _ in range(40):   # estrelas somem com o amanhecer
        x, y, r = rnd.uniform(40, 1040), rnd.uniform(60, 1000), rnd.uniform(2, 5)
        a = int(220 * (1 - out(seg(t, 0.3, 1.8))) * (0.6 + 0.4 * math.sin(t * 5 + x)))
        if a > 0:
            p.oval(x, y, r, r, WHITE, max(a, 0))
    sy = 1330 - 560 * out(seg(t, 0.15, 2.8))
    for k, (r, a) in enumerate(((330, 28), (260, 40), (200, 60))):   # brilho em volta do sol
        p.oval(540, sy, r, r, (255, 230, 170), a)
    p.oval(540, sy, 150, 150, (255, 244, 205))
    p.poly([(0, 1450), (180, 1250), (330, 1380), (520, 1180), (720, 1400), (900, 1270), (1080, 1400), (1080, 1920), (0, 1920)], (40, 40, 110))
    p.poly([(0, 1600), (240, 1450), (430, 1570), (650, 1410), (860, 1560), (1080, 1470), (1080, 1920), (0, 1920)], (18, 20, 56))


ANIMS = {"resultado": resultado, "objetivo": objetivo, "carreira": carreira, "direcionamento": direcionamento,
         "preco": preco, "metodos": metodos, "sonhos": sonhos}
FUNDOS = {"sonhos": fundo_sonhos}


def renderizar(nome: str, destinos: list[str]):
    fn = ANIMS[nome]
    cmd = ["ffmpeg", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{W}x{H}", "-r", str(FPS),
           "-i", "-", "-c:v", "libx264", "-preset", "medium", "-crf", "18", "-pix_fmt", "yuv420p",
           "-movflags", "+faststart", destinos[0]]
    proc = subprocess.Popen(cmd, stdin=subprocess.PIPE, creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
    for i in range(N):
        t = i / FPS
        bg = FUNDOS[nome](t) if nome in FUNDOS else fundo_padrao(t)
        p = Pincel()
        fn(p, t)
        cam = p.pronto()
        bg.paste(cam, (0, 0), cam)
        proc.stdin.write(bg.tobytes())
    proc.stdin.close()
    if proc.wait() != 0:
        raise SystemExit("ffmpeg falhou")
    import shutil
    for extra in destinos[1:]:
        shutil.copy2(destinos[0], extra)


if __name__ == "__main__":
    renderizar(sys.argv[1], sys.argv[2:])
