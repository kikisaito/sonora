"""Convierte docs/GUIA_COMPLETA.md en el cuerpo LaTeX de la guía (cuerpo.tex).

Uso: python md2tex.py <guia.md> <salida.tex>
Maneja: encabezados, párrafos, listas, citas, tablas (xltabular), código (minted
dentro de tcolorbox) y los diagramas Mermaid (ya convertidos a diagramas/dNN.pdf).
"""
import re
import sys

REPO = "https://github.com/kikisaito/sonora/blob/main/"

CAPTIONS = [
    "Lo que puede hacer una persona en Sonora",
    "Visión general: web, API, base de datos, almacenamiento y terceros",
    "La regla de dependencias entre los tres paquetes",
    "Capas de la API",
    "Recorrido de una petición: dar me gusta",
    "Mapa de producción",
    "El «mismo origen»: la web reenvía /api/* a la API",
    "Cómo se despliega una versión",
    "Descarte de carga y traducción de errores en cada consulta",
    "Registro, verificación e inicio de sesión",
    "Dependencias entre los módulos del backend",
    "Búsqueda y resolución de canciones en el catálogo",
    "Validación y procesamiento de archivos subidos",
    "Publicar: de la subida de fotos al COMMIT",
    "Arranque del worker",
    "Dominios de la base de datos",
    "El núcleo de la base de datos: personas, publicaciones e interacciones",
    "Las migraciones se aplican en orden",
    "Flujo completo para cambiar el esquema",
    "Cómo fluyen los datos en la web",
    "Infraestructura local con Docker Compose",
    "Etapas de los Dockerfile de producción",
    "Correr Sonora en tu máquina, paso a paso",
    "Defensa en profundidad",
]

# Caracteres que la fuente principal podría no tener: se escriben con comandos
TEXT_CHARS = {
    "→": r"$\rightarrow$",
    "≤": r"$\leq$",
    "≥": r"$\geq$",
    "×": r"$\times$",
    "−": r"$-$",
    "⋯": r"$\cdots$",
    "…": r"\dots{}",
    "·": r"\textperiodcentered{}",
    "§": r"\S{}",
    "✕": r"$\times$",
}

SPECIAL = {
    "\\": r"\textbackslash{}",
    "{": r"\{",
    "}": r"\}",
    "#": r"\#",
    "$": r"\$",
    "%": r"\%",
    "&": r"\&",
    "_": r"\_",
    "~": r"\textasciitilde{}",
    "^": r"\textasciicircum{}",
    "<": r"\textless{}",
    ">": r"\textgreater{}",
    "|": r"\textbar{}",
}


def esc(s: str) -> str:
    out = []
    for ch in s:
        if ch in SPECIAL:
            out.append(SPECIAL[ch])
        elif ch in TEXT_CHARS:
            out.append(TEXT_CHARS[ch])
        else:
            out.append(ch)
    return "".join(out)


def code_inline(s: str) -> str:
    # Código en línea: monoespaciada, con puntos de corte tras / . _ - para no salirse del margen
    e = esc(s)
    e = re.sub(r"(/|\.|\\_|-|,|\(|=|:)", r"\1\\allowbreak{}", e)
    # camelCase: se puede cortar antes de cada mayúscula que sigue a una minúscula
    e = re.sub(r"(?<=[a-z0-9])(?=[A-Z])", r"\\allowbreak{}", e)
    return r"\code{" + e + "}"


def link_target(url: str) -> tuple[str, str]:
    """('ref', etiqueta) para anclas internas; ('url', dirección) para el resto."""
    if url.startswith("#"):
        m = re.match(r"#(\d+)-", url)
        if m:
            return "ref", f"sec:{m.group(1)}"
        return "url", ""
    if url.startswith("http"):
        return "url", url
    path = url
    if not path.startswith(("docs/", "apps/", "scripts/", "packages/", ".github/")) and not path.startswith(".."):
        path = "docs/" + path
    path = path.replace("../", "")
    return "url", REPO + path


def inline(s: str) -> str:
    """Markdown en línea → LaTeX: `código`, **negrita**, *cursiva*, [enlaces](url)."""
    tokens = []

    def keep(tex: str) -> str:
        tokens.append(tex)
        return f"\x00{len(tokens) - 1}\x00"

    # Enlaces primero (su texto se convierte por separado, sin marcadores pendientes)
    def link(m):
        text, url = m.group(1), m.group(2)
        kind, target = link_target(url)
        inner = inline(text)
        if kind == "ref":
            return keep(rf"\hyperref[{target}]{{{inner}}}")
        if not target:
            return keep(inner)
        safe = target.replace("%", "\\%").replace("#", "\\#")
        return keep(rf"\href{{{safe}}}{{{inner}}}")

    s = re.sub(r"\[([^\]]+)\]\(([^)]+)\)", link, s)
    # Código: su contenido no se interpreta
    s = re.sub(r"`([^`]+)`", lambda m: keep(code_inline(m.group(1))), s)
    # Negrita y cursiva con marcadores que esc() no toca
    s = re.sub(r"\*\*([^*]+)\*\*", "\x01\\1\x02", s)
    s = re.sub(r"(?<![*\w])\*([^*\s][^*]*?)\*(?![*\w])", "\x03\\1\x04", s)
    # URLs sueltas
    s = re.sub(r"(?<![\w/(])(https?://[^\s)|\x00-\x04]+?)(?=[.,;:]?(?:[\s)|\x00-\x04]|$))", lambda m: keep(r"\url{" + m.group(1) + "}"), s)
    s = esc(s)
    s = s.replace("\x01", r"\textbf{").replace("\x02", "}").replace("\x03", r"\emph{").replace("\x04", "}")
    return re.sub(r"\x00(\d+)\x00", lambda m: tokens[int(m.group(1))], s)


def heading_tex(level: int, title: str) -> str:
    plain = re.sub(r"^\d+(\.\d+)*\.?\s+", "", title)
    plain_pdf = re.sub(r"[`*]", "", plain)
    cmd = {2: "section", 3: "subsection", 4: "subsubsection"}.get(level, "paragraph")
    body = inline(plain)
    bookmark = esc(plain_pdf)
    return rf"\{cmd}{{\texorpdfstring{{{body}}}{{{bookmark}}}}}"


# Diagramas que se leen mejor en una página apaisada (mapa de producción, dominios y modelo de datos)
LANDSCAPE = {5, 6, 17}

LEXERS = {"ts": "typescript", "tsx": "typescript", "typescript": "typescript", "sql": "postgresql", "bash": "bash", "sh": "bash", "": "text", "text": "text", "json": "json", "yaml": "yaml"}


def table_tex(rows: list[list[str]]) -> str:
    header, body = rows[0], rows[2:]
    n = len(header)
    # Anchos proporcionales al contenido (con un mínimo), que suman n para xltabular
    lens = [0.0] * n
    for r in [header] + body:
        for i in range(n):
            cell = r[i] if i < len(r) else ""
            lens[i] += min(len(re.sub(r"[`*\[\]]|\(http[^)]*\)", "", cell)), 120)
    total = sum(lens) or 1
    ws = [max(0.45, n * l / total) for l in lens]
    k = n / sum(ws)
    ws = [w * k for w in ws]
    spec = "".join(rf">{{\raggedright\arraybackslash\hsize={w:.3f}\hsize}}X" for w in ws)
    size = r"\small" if n <= 3 else r"\footnotesize"
    out = [rf"{{{size}\begin{{xltabular}}{{\linewidth}}{{{spec}}}", r"\toprule"]
    head = " & ".join(r"\textbf{" + inline(c) + "}" for c in header) + r" \\"
    out += [head, r"\midrule", r"\endfirsthead", r"\toprule", head, r"\midrule", r"\endhead"]
    for r in body:
        cells = [(r[i] if i < len(r) else "") for i in range(n)]
        out.append(" & ".join(inline(c) for c in cells) + r" \\")
    out += [r"\bottomrule", r"\end{xltabular}}", ""]
    return "\n".join(out)


def split_row(line: str) -> list[str]:
    line = line.strip()
    if line.startswith("|"):
        line = line[1:]
    if line.endswith("|"):
        line = line[:-1]
    # Las barras dentro de `código` no separan celdas
    cells, cur, in_code = [], "", False
    for ch in line:
        if ch == "`":
            in_code = not in_code
        if ch == "|" and not in_code:
            cells.append(cur.strip())
            cur = ""
        else:
            cur += ch
    cells.append(cur.strip())
    return cells


def convert(md: str) -> str:
    lines = md.split("\n")
    out: list[str] = []
    i = 0
    diagram = 0
    skip_index = False
    para: list[str] = []

    def flush():
        if para:
            out.append(inline(" ".join(x.strip() for x in para)))
            out.append("")
            para.clear()

    while i < len(lines):
        line = lines[i]
        s = line.strip()

        # Título y bloque introductorio: van en la portada (main.tex)
        if line.startswith("# "):
            i += 1
            while i < len(lines) and not lines[i].startswith("## "):
                i += 1
            continue

        if s.startswith("## Índice"):
            skip_index = True
            i += 1
            continue
        if skip_index:
            if line.startswith("## "):
                skip_index = False
            else:
                i += 1
                continue

        if s == "---":
            flush()
            i += 1
            continue

        m = re.match(r"^(#{2,4})\s+(.*)$", line)
        if m:
            flush()
            level = len(m.group(1))
            out.append(heading_tex(level, m.group(2)))
            num = re.match(r"^(\d+)\.\s", m.group(2))
            if level == 2 and num:
                out.append(rf"\label{{sec:{num.group(1)}}}")
            out.append("")
            i += 1
            continue

        if s.startswith("```"):
            flush()
            lang = s[3:].strip()
            j = i + 1
            code = []
            while j < len(lines) and not lines[j].strip().startswith("```"):
                code.append(lines[j])
                j += 1
            i = j + 1
            if lang == "mermaid":
                diagram += 1
                cap = CAPTIONS[diagram - 1] if diagram <= len(CAPTIONS) else ""
                fig = [
                    r"\begin{figure}[H]",
                    r"\centering",
                    rf"\includegraphics[width=\linewidth,height={'0.82' if diagram in LANDSCAPE else '0.78'}\textheight,keepaspectratio]{{diagramas/d{diagram:02d}.pdf}}",
                    rf"\caption{{{esc(cap)}}}",
                    r"\end{figure}",
                ]
                # Los diagramas muy anchos van en una página apaisada
                if diagram in LANDSCAPE:
                    # Figura apaisada que flota a su propia página: el texto sigue sin dejar huecos
                    fig = [r"\begin{sidewaysfigure}", r"\centering",
                           rf"\includegraphics[width=\textheight,height=0.9\textwidth,keepaspectratio]{{diagramas/d{diagram:02d}.pdf}}",
                           rf"\caption{{{esc(cap)}}}", r"\end{sidewaysfigure}"]
                out += fig + [""]
            else:
                lexer = LEXERS.get(lang, "text")
                out.append(rf"\begin{{codigo}}{{{lexer}}}")
                # listings coloca mal los caracteres de más de un byte en XeLaTeX:
                # se escriben fuera de listings con la secuencia de escape (*@ … @*)
                out += [re.sub(r"[^\x00-\xff]", lambda m: "(*@" + m.group(0) + "@*)", c) for c in code]
                out.append(r"\end{codigo}")
                out.append("")
            continue

        if s.startswith("|") and i + 1 < len(lines) and re.match(r"^\s*\|?\s*:?-{3,}", lines[i + 1]):
            flush()
            rows = []
            while i < len(lines) and lines[i].strip().startswith("|"):
                rows.append(split_row(lines[i]))
                i += 1
            out.append(table_tex(rows))
            continue

        if s.startswith(">"):
            flush()
            paras, cur = [], []
            while i < len(lines) and lines[i].strip().startswith(">"):
                q = lines[i].strip()[1:].strip()
                if q:
                    cur.append(q)
                elif cur:
                    paras.append(" ".join(cur))
                    cur = []
                i += 1
            if cur:
                paras.append(" ".join(cur))
            out += [r"\begin{nota}", "\n\n".join(inline(p) for p in paras), r"\end{nota}", ""]
            continue

        lm = re.match(r"^(\s*)([-*]|\d+\.)\s+(.*)$", line)
        if lm and not s.startswith("**"):
            flush()
            ordered = lm.group(2)[0].isdigit()
            env = "enumerate" if ordered else "itemize"
            out.append(rf"\begin{{{env}}}")
            while i < len(lines):
                mm = re.match(r"^(\s*)([-*]|\d+\.)\s+(.*)$", lines[i])
                if not mm:
                    # Línea de continuación del punto anterior
                    if lines[i].strip() and lines[i].startswith("  "):
                        out[-1] += " " + inline(lines[i].strip())
                        i += 1
                        continue
                    break
                if len(mm.group(1)) >= 2 and out[-1].startswith(r"\item"):
                    out.append(r"\begin{itemize}")
                    while i < len(lines):
                        m3 = re.match(r"^(\s{2,})([-*]|\d+\.)\s+(.*)$", lines[i])
                        if not m3:
                            break
                        out.append(r"\item " + inline(m3.group(3)))
                        i += 1
                    out.append(r"\end{itemize}")
                    continue
                out.append(r"\item " + inline(mm.group(3)))
                i += 1
            out.append(rf"\end{{{env}}}")
            out.append("")
            continue

        if not s:
            flush()
            i += 1
            continue

        para.append(line)
        i += 1

    flush()
    return "\n".join(out)


if __name__ == "__main__":
    src, dst = sys.argv[1], sys.argv[2]
    md = open(src, encoding="utf-8").read()
    open(dst, "w", encoding="utf-8", newline="\n").write(convert(md) + "\n")
