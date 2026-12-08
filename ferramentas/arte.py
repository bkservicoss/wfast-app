"""Arte do wFAST: mesma construção do logo do dFAST (letra minúscula + "F" em blocos com o traço de cima até o fim do "T",
inclinado, com linhas de velocidade), nas cores do WhatsApp. Gera SVG com o texto convertido em curvas e PNG/JPG pelo rsvg-convert."""
import subprocess
from fontTools.ttLib import TTFont
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.pens.boundsPen import BoundsPen

VERDE = '#25D366'        # verde do WhatsApp
VERDE_ESC = '#128C7E'    # verde-petróleo
VERDE_FUNDO = '#075E54'  # verde escuro
CLARO = '#DCF8C6'        # balão claro
NOITE = '#0B141A'        # fundo escuro do WhatsApp

F900 = TTFont('outfit-900.ttf')
F700 = TTFont('outfit-700.ttf')
INTER = TTFont('inter-500.ttf')


def glifo(fonte, ch, x, base, escala):
    """Caminho SVG de um caractere, com a linha de base em `base` e altura em unidades da fonte * escala."""
    gs = fonte.getGlyphSet()
    nome = fonte.getBestCmap()[ord(ch)]
    pen = SVGPathPen(gs)
    gs[nome].draw(TransformPen(pen, (escala, 0, 0, -escala, x, base)))
    return pen.getCommands(), gs[nome].width * escala


def limites(fonte, ch):
    gs = fonte.getGlyphSet()
    b = BoundsPen(gs)
    gs[fonte.getBestCmap()[ord(ch)]].draw(b)
    return b.bounds  # xmin, ymin, xmax, ymax


def texto(fonte, s, x, base, tamanho, espaco=0.0):
    upm = fonte['head'].unitsPerEm
    esc = tamanho / upm
    partes = []
    for ch in s:
        if ch == ' ':
            x += fonte['hmtx'][fonte.getBestCmap()[32]][0] * esc
            continue
        d, av = glifo(fonte, ch, x, base, esc)
        partes.append(d)
        x += av + espaco * tamanho
    return ' '.join(partes), x


def largura(fonte, s, tamanho, espaco=0.0):
    return texto(fonte, s, 0, 0, tamanho, espaco)[1]


def marca(cor_letras, cor_linhas):
    """Logo em coordenadas próprias (altura 200). Devolve (svg interno, largura)."""
    H, BARRA, HASTE, GAP = 200, 40, 44, 14
    upm = F900['head'].unitsPerEm
    # "w": altura da letra = 66% do logo, linha de base embaixo.
    xmin, _, xmax, ymax = limites(F900, 'w')
    esc_w = 0.66 * H / ymax
    x0 = 100  # espaço das linhas de velocidade
    d_w, _ = glifo(F900, 'w', x0 - xmin * esc_w, H, esc_w)
    fim_w = x0 + (xmax - xmin) * esc_w
    # "F" em blocos, encostado no "w".
    xf = fim_w + 6
    # A S T em caixa alta, da linha de base até logo abaixo da barra.
    cap = F900['OS/2'].sCapHeight
    esc_c = (H - BARRA - GAP) / cap
    x_letras = xf + HASTE + 64
    d_ast, fim = texto(F900, 'AST', x_letras, H, esc_c * upm, espaco=-0.02)
    fim -= 6
    blocos = (f'M{xf},0 H{fim} V{BARRA} H{xf + HASTE} V{H} H{xf} Z '
              f'M{xf + HASTE},{92} H{xf + HASTE + 52} V{128} H{xf + HASTE} Z')
    linhas = (f'<g fill="{cor_linhas}">'
              f'<rect x="20" y="92" width="70" height="16" rx="8" opacity=".55"/>'
              f'<rect x="0" y="122" width="88" height="16" rx="8"/>'
              f'<rect x="34" y="152" width="50" height="16" rx="8" opacity=".55"/></g>')
    corpo = (f'<g transform="skewX(-12) translate(42 0)">{linhas}'
             f'<path fill="{cor_letras}" d="{d_w} {blocos} {d_ast}"/></g>')
    return corpo, fim + 30


def salvar(nome, svg, png=None, larg=None, alt=None):
    open(nome, 'w').write(svg)
    if png:
        args = ['rsvg-convert', nome, '-o', png]
        if larg: args += ['-w', str(larg)]
        if alt: args += ['-h', str(alt)]
        subprocess.run(args, check=True)


# ---- logo (verde) e logo branco ----
for sufixo, letras, linhas in [('', VERDE, '#9FE3BC'), ('-branco', '#FFFFFF', CLARO), ('-escuro', VERDE_FUNDO, VERDE)]:
    corpo, L = marca(letras, linhas)
    W = round(L) + 34
    svg = f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} 210" width="{W}" height="210"><g transform="translate(0 5)">{corpo}</g></svg>'
    salvar(f'logo-wfast{sufixo}.svg', svg, f'logo-wfast{sufixo}.png', larg=W * 1.5)

# ---- ícone 512 ("wF" em branco sobre o verde) ----
upm = F900['head'].unitsPerEm
xmin, _, xmax, ymax = limites(F900, 'w')
esc = 150 / ymax
d_w, _ = glifo(F900, 'w', 92 - xmin * esc, 362, esc)
xf = 92 + (xmax - xmin) * esc + 8
icone = (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512">'
         f'<rect width="512" height="512" fill="{VERDE}"/>'
         f'<g transform="translate(8 0) skewX(-10)"><path fill="#FFFFFF" d="{d_w} '
         f'M{xf},150 H{xf + 150} V{198} H{xf + 50} V362 H{xf} Z M{xf + 50},238 H{xf + 118} V{280} H{xf + 50} Z"/></g></svg>')
salvar('icone-wfast.svg', icone, 'icone-512.png')
subprocess.run(['rsvg-convert', 'icone-wfast.svg', '-w', '180', '-h', '180', '-o', 'icone-180.png'], check=True)
subprocess.run(['rsvg-convert', 'icone-wfast.svg', '-w', '48', '-h', '48', '-o', 'favicon.png'], check=True)

# ---- prévia do link 1200 × 630 ----
corpo, L = marca('#FFFFFF', CLARO)
esc_logo = 760 / L
alt_logo = 210 * esc_logo
y_logo = 130
frase = 'Atendimento automático no seu WhatsApp'
tam_f = 50
d_frase, _ = texto(F700, frase, 0, 0, tam_f)
lf = largura(F700, frase, tam_f)
rodape = 'bkservicoss.com.br/wfast · BK Serviços & Sistemas'
tam_r = 25
d_rod, _ = texto(INTER, rodape, 0, 0, tam_r)
lr = largura(INTER, rodape, tam_r)
listras = ''.join(f'<path d="M{x},630 L{x + 22},604 H{x + 44} L{x + 22},630 Z" fill="{VERDE}"/>' for x in range(-30, 1240, 40))
og = (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 630" width="1200" height="630">'
      f'<defs><linearGradient id="f" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="{VERDE_FUNDO}"/><stop offset="1" stop-color="{NOITE}"/></linearGradient></defs>'
      f'<rect width="1200" height="630" fill="url(#f)"/>'
      f'<g transform="translate({(1200 - L * esc_logo) / 2} {y_logo}) scale({esc_logo})">{corpo}</g>'
      f'<path fill="#FFFFFF" transform="translate({(1200 - lf) / 2} {y_logo + alt_logo + 90})" d="{d_frase}"/>'
      f'<path fill="{CLARO}" transform="translate({(1200 - lr) / 2} {y_logo + alt_logo + 145})" d="{d_rod}"/>'
      f'{listras}</svg>')
salvar('og-wfast.svg', og, 'og-wfast.png')
subprocess.run(['python3', '-c', "from PIL import Image; Image.open('og-wfast.png').convert('RGB').save('og-wfast.jpg', quality=90)"], check=True)
print('pronto')
