#!/usr/bin/env python3
"""
Regenerate docs/board.svg and docs/VIP-rules.pdf from ../RULES.md.

Run this whenever RULES.md changes:

    python3 docs/generate_rules_pdf.py

No third-party dependencies beyond reportlab (``sudo apt-get install
python3-reportlab`` or ``pip install reportlab``). The board diagram is
drawn natively as vector shapes (no matplotlib/PIL needed) and reused for
both the standalone SVG and the embedded PDF figure.
"""

import re
from pathlib import Path

from reportlab.graphics import renderSVG
from reportlab.graphics.shapes import Drawing, Rect, String, Line, Group
from reportlab.lib import colors
from reportlab.lib.enums import TA_LEFT
from reportlab.lib.pagesizes import LETTER
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import inch
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.platypus import (
    HRFlowable,
    ListFlowable,
    ListItem,
    PageBreak,
    Paragraph,
    SimpleDocTemplate,
    Spacer,
    Table,
    TableStyle,
)

ROOT = Path(__file__).resolve().parent.parent
RULES_MD = ROOT / "RULES.md"
DOCS = ROOT / "docs"
SVG_OUT = DOCS / "board.svg"
PDF_OUT = DOCS / "VIP-rules.pdf"

# ---------------------------------------------------------------------------
# Fonts: the base-14 PDF fonts don't cover the arrows / minus sign / section
# mark used in RULES.md, so register a Unicode TrueType family instead.
# ---------------------------------------------------------------------------

DEJAVU_DIR = Path("/usr/share/fonts/truetype/dejavu")
pdfmetrics.registerFont(TTFont("Body", str(DEJAVU_DIR / "DejaVuSans.ttf")))
pdfmetrics.registerFont(TTFont("Body-Bold", str(DEJAVU_DIR / "DejaVuSans-Bold.ttf")))
pdfmetrics.registerFont(TTFont("Body-Italic", str(DEJAVU_DIR / "DejaVuSans-Oblique.ttf")))
pdfmetrics.registerFont(
    TTFont("Body-BoldItalic", str(DEJAVU_DIR / "DejaVuSans-BoldOblique.ttf"))
)
pdfmetrics.registerFontFamily(
    "Body", normal="Body", bold="Body-Bold", italic="Body-Italic", boldItalic="Body-BoldItalic"
)
pdfmetrics.registerFont(TTFont("Mono", str(DEJAVU_DIR / "DejaVuSansMono.ttf")))

# ---------------------------------------------------------------------------
# Board diagram
# ---------------------------------------------------------------------------

COLS, ROWS = 8, 11
RIVER_ROW = 6
HOME_ROWS = {1, 11}
JAILS = {
    "South jail (holds North's captives)": [(7, 1), (8, 1)],
    "North jail (holds South's captives)": [(1, 11), (2, 11)],
}
SNEAKER_AREAS = [
    [(1, 3), (1, 4), (2, 3), (2, 4)],
    [(7, 8), (7, 9), (8, 8), (8, 9)],
]

COLOR_DEFAULT = colors.white
COLOR_HOME = colors.Color(0.85, 0.94, 0.85)  # light green
COLOR_RIVER = colors.Color(0.78, 0.88, 0.98)  # light blue
COLOR_JAIL = colors.Color(0.99, 0.84, 0.68)  # light orange
COLOR_SNEAKER = colors.Color(0.88, 0.82, 0.95)  # light lavender
COLOR_GRID = colors.Color(0.55, 0.55, 0.55)


def build_board_drawing(cell: float = 34) -> Drawing:
    """Build the VIP board as a vector Drawing (usable as-is in a PDF story
    or rendered standalone to SVG)."""

    margin_left = 26
    margin_bottom = 26
    margin_top = 40
    margin_right = 56

    board_w = COLS * cell
    board_h = ROWS * cell
    width = board_w + margin_left + margin_right
    height = board_h + margin_bottom + margin_top

    d = Drawing(width, height)

    def cell_xy(col: int, row: int):
        return margin_left + (col - 1) * cell, margin_bottom + (row - 1) * cell

    jail_cells = {sq for cells in JAILS.values() for sq in cells}
    sneaker_cells = {sq for cells in SNEAKER_AREAS for sq in cells}

    # --- cell fills ---
    for row in range(1, ROWS + 1):
        for col in range(1, COLS + 1):
            x, y = cell_xy(col, row)
            if (col, row) in jail_cells:
                fill = COLOR_JAIL
            elif (col, row) in sneaker_cells:
                fill = COLOR_SNEAKER
            elif row == RIVER_ROW:
                fill = COLOR_RIVER
            elif row in HOME_ROWS:
                fill = COLOR_HOME
            else:
                fill = COLOR_DEFAULT
            d.add(Rect(x, y, cell, cell, fillColor=fill, strokeColor=COLOR_GRID, strokeWidth=0.5))

    # --- grid outline (heavier border) ---
    ox, oy = cell_xy(1, 1)
    d.add(
        Rect(
            ox, oy, board_w, board_h,
            fillColor=None, strokeColor=colors.black, strokeWidth=1.3,
        )
    )

    # --- river label + hatch marks ---
    for col in range(1, COLS + 1):
        x, y = cell_xy(col, RIVER_ROW)
        d.add(Line(x + 3, y + 3, x + cell - 3, y + cell - 3,
                    strokeColor=colors.Color(0.55, 0.72, 0.9), strokeWidth=0.8))
    d.add(
        String(
            ox + board_w + 8, oy + (RIVER_ROW - 1) * cell + cell / 2 - 3,
            "← RIVER", fontName="Body-Bold", fontSize=7.5,
            fillColor=colors.Color(0.15, 0.35, 0.6), textAnchor="start",
        )
    )

    # --- jail labels ---
    for label, cells in JAILS.items():
        xs = [cell_xy(c, r)[0] for c, r in cells]
        ys = [cell_xy(c, r)[1] for c, r in cells]
        cx = min(xs) + cell  # center of the 1x2 pair (spans 2 cols, 1 row)
        cy = min(ys) + cell / 2
        d.add(String(cx, cy - 2.5, "JAIL", fontName="Body-Bold", fontSize=7.5,
                      fillColor=colors.Color(0.55, 0.3, 0.05), textAnchor="middle"))

    # --- sneaker area labels ---
    for cells in SNEAKER_AREAS:
        xs = [cell_xy(c, r)[0] for c, r in cells]
        ys = [cell_xy(c, r)[1] for c, r in cells]
        cx = min(xs) + cell
        cy = min(ys) + cell
        d.add(String(cx, cy - 2.5, "SNEAKER", fontName="Body-Bold", fontSize=6.3,
                      fillColor=colors.Color(0.35, 0.2, 0.5), textAnchor="middle"))

    # --- column labels (bottom) ---
    for col in range(1, COLS + 1):
        x, _ = cell_xy(col, 1)
        d.add(String(x + cell / 2, margin_bottom - 12, str(col), fontName="Body",
                      fontSize=7.5, fillColor=colors.black, textAnchor="middle"))

    # --- row labels (left) ---
    for row in range(1, ROWS + 1):
        _, y = cell_xy(1, row)
        d.add(String(margin_left - 6, y + cell / 2 - 3, str(row), fontName="Body",
                      fontSize=7.5, fillColor=colors.black, textAnchor="end"))

    # --- home-row side labels ---
    y1 = cell_xy(1, 1)[1]
    d.add(String(margin_left, y1 - 22, "SOUTH start (row 1)", fontName="Body-Bold",
                  fontSize=8, fillColor=colors.Color(0.2, 0.45, 0.2)))
    y11 = cell_xy(1, ROWS)[1] + cell
    d.add(String(margin_left, y11 + 10, "NORTH start (row 11)", fontName="Body-Bold",
                  fontSize=8, fillColor=colors.Color(0.2, 0.45, 0.2)))

    # --- title ---
    d.add(String(width / 2, height - 14, "VIP — Board Layout (8 wide × 11 tall)",
                  fontName="Body-Bold", fontSize=10.5, fillColor=colors.black, textAnchor="middle"))

    return d


def build_legend_table():
    swatches = [
        (COLOR_HOME, "Home row (rows 1 & 11) — starting squares"),
        (COLOR_RIVER, "River (row 6) — cannot land here, free to cross"),
        (COLOR_JAIL, "Jail (1×2) — holds captured enemy pieces"),
        (COLOR_SNEAKER, "Sneaker area (2×2) — enemy sneaker only"),
        (COLOR_DEFAULT, "Ordinary square"),
    ]
    d = Drawing(260, len(swatches) * 16)
    for i, (color, text) in enumerate(swatches):
        y = len(swatches) * 16 - (i + 1) * 16
        d.add(Rect(0, y + 2, 11, 11, fillColor=color, strokeColor=COLOR_GRID, strokeWidth=0.5))
        d.add(String(17, y + 4.5, text, fontName="Body", fontSize=8, fillColor=colors.black))
    return d


# ---------------------------------------------------------------------------
# Minimal Markdown -> reportlab flowables converter (just enough for the
# constructs actually used in RULES.md: #/##/### headings, ---, blockquotes,
# nested "- " bullets, "1. " ordered lists, "| a | b |" tables, and inline
# **bold** / *italic* / `code`).
# ---------------------------------------------------------------------------

def inline_markup(text: str) -> str:
    text = text.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")
    text = re.sub(r"&lt;!--.*?--&gt;", "", text)
    text = re.sub(r"`([^`]+)`", r'<font face="Mono" size="9">\1</font>', text)
    text = re.sub(r"\*\*(.+?)\*\*", r"<b>\1</b>", text)
    text = re.sub(r"(?<!\*)\*([^*]+)\*(?!\*)", r"<i>\1</i>", text)
    text = re.sub(r"§(\d)", r"§\1", text)  # keep section signs as-is
    return text


def make_style_sheet():
    styles = getSampleStyleSheet()
    base = ParagraphStyle(
        "Body", parent=styles["Normal"], fontName="Body", fontSize=10, leading=14.5,
        spaceAfter=6, alignment=TA_LEFT,
    )
    return {
        "title": ParagraphStyle("VipTitle", parent=base, fontName="Body-Bold", fontSize=22,
                                 leading=26, spaceAfter=10, textColor=colors.Color(0.1, 0.1, 0.1)),
        "h1": ParagraphStyle("VipH1", parent=base, fontName="Body-Bold", fontSize=15,
                              leading=19, spaceBefore=16, spaceAfter=8,
                              textColor=colors.Color(0.12, 0.25, 0.45)),
        "h2": ParagraphStyle("VipH2", parent=base, fontName="Body-Bold", fontSize=12.5,
                              leading=16, spaceBefore=12, spaceAfter=6,
                              textColor=colors.Color(0.15, 0.15, 0.15)),
        "body": base,
        "quote": ParagraphStyle("VipQuote", parent=base, fontName="Body-Italic", fontSize=9.5,
                                 leading=13.5, leftIndent=16, textColor=colors.Color(0.3, 0.3, 0.3)),
        "bullet": ParagraphStyle("VipBullet", parent=base, spaceAfter=3, leading=13.5),
    }


def parse_table(lines):
    rows = [
        [c.strip() for c in line.strip().strip("|").split("|")]
        for line in lines if not re.match(r"^\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?$", line)
    ]
    return rows


def markdown_to_story(md_text: str, board_drawing: Drawing, legend: Drawing):
    styles = make_style_sheet()
    story = []
    lines = md_text.splitlines()
    i = 0
    para_buf = []

    def flush_para():
        if para_buf:
            text = " ".join(l.strip() for l in para_buf).strip()
            if text:
                story.append(Paragraph(inline_markup(text), styles["body"]))
            para_buf.clear()

    while i < len(lines):
        line = lines[i]
        stripped = line.strip()

        if stripped == "<!-- BOARD_DIAGRAM -->":
            flush_para()
            story.append(Spacer(1, 6))
            story.append(board_drawing)
            story.append(Spacer(1, 4))
            story.append(legend)
            story.append(Spacer(1, 10))
            i += 1
            continue

        if stripped.startswith("<!--"):
            i += 1
            continue

        if stripped == "---":
            flush_para()
            story.append(Spacer(1, 4))
            story.append(HRFlowable(width="100%", thickness=0.6, color=colors.Color(0.75, 0.75, 0.75)))
            story.append(Spacer(1, 4))
            i += 1
            continue

        if stripped.startswith("# "):
            flush_para()
            story.append(Paragraph(inline_markup(stripped[2:]), styles["title"]))
            i += 1
            continue

        if stripped.startswith("### "):
            flush_para()
            story.append(Paragraph(inline_markup(stripped[4:]), styles["h2"]))
            i += 1
            continue

        if stripped.startswith("## "):
            flush_para()
            story.append(Paragraph(inline_markup(stripped[3:]), styles["h1"]))
            i += 1
            continue

        if stripped.startswith(">"):
            flush_para()
            quote_lines = []
            while i < len(lines) and lines[i].strip().startswith(">"):
                quote_lines.append(lines[i].strip().lstrip(">").strip())
                i += 1
            story.append(Paragraph(inline_markup(" ".join(quote_lines)), styles["quote"]))
            story.append(Spacer(1, 4))
            continue

        if stripped.startswith("|"):
            flush_para()
            table_lines = []
            while i < len(lines) and lines[i].strip().startswith("|"):
                table_lines.append(lines[i].strip())
                i += 1
            rows = parse_table(table_lines)
            rows = [[Paragraph(inline_markup(c), styles["body"]) for c in row] for row in rows]
            t = Table(rows, hAlign="LEFT", colWidths=None)
            t.setStyle(TableStyle([
                ("GRID", (0, 0), (-1, -1), 0.5, colors.Color(0.7, 0.7, 0.7)),
                ("BACKGROUND", (0, 0), (-1, 0), colors.Color(0.9, 0.93, 0.97)),
                ("FONTNAME", (0, 0), (-1, 0), "Body-Bold"),
                ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
                ("LEFTPADDING", (0, 0), (-1, -1), 6),
                ("TOPPADDING", (0, 0), (-1, -1), 3),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 3),
            ]))
            story.append(t)
            story.append(Spacer(1, 8))
            continue

        bullet_match = re.match(r"^(\s*)-\s+(.*)$", line)
        ordered_match = re.match(r"^(\s*)(\d+)\.\s+(.*)$", line)
        if bullet_match or ordered_match:
            flush_para()
            list_lines = []
            while i < len(lines) and (
                re.match(r"^(\s*)-\s+(.*)$", lines[i])
                or re.match(r"^(\s*)\d+\.\s+(.*)$", lines[i])
                or (lines[i].strip() and not lines[i].strip().startswith(("#", "|", ">", "---"))
                    and list_lines and (len(lines[i]) - len(lines[i].lstrip())) >= 2)
            ):
                list_lines.append(lines[i])
                i += 1
            story.append(_build_list(list_lines, styles, ordered=bool(ordered_match)))
            story.append(Spacer(1, 4))
            continue

        if stripped == "":
            flush_para()
            i += 1
            continue

        para_buf.append(line)
        i += 1

    flush_para()
    return story


def _build_list(list_lines, styles, ordered=False):
    """Build a (possibly nested) ListFlowable from a block of raw '- ' /
    'N. ' lines (which may include un-marked continuation lines that are
    just soft-wrapped text belonging to the preceding item).

    Two-phase approach, same as any indentation-based outline parser:
    1) merge each un-marked line into the text of the nearest preceding
       marker line, regardless of its own indent — that's what "soft
       wrap continuation" means in this Markdown;
    2) build a tree from the remaining marker lines using a simple
       indent stack, then render it depth-first into nested ListFlowables.
    """

    def marker_indent(line):
        m = re.match(r"^(\s*)(?:-\s+|\d+\.\s+)", line)
        return len(m.group(1)) if m else None

    # Phase 1: collapse to logical items.
    logical = []
    for line in list_lines:
        if not line.strip():
            continue
        indent = marker_indent(line)
        if indent is not None:
            item_ordered = bool(re.match(r"^\s*\d+\.\s+", line))
            text = re.sub(r"^\s*(?:-\s+|\d+\.\s+)", "", line).strip()
            logical.append({"indent": indent, "ordered": item_ordered, "text": text, "children": []})
        elif logical:
            logical[-1]["text"] += " " + line.strip()

    # Phase 2: build a tree via an indent stack.
    roots = []
    stack = []  # list of (indent, node)
    for node in logical:
        while stack and stack[-1][0] >= node["indent"]:
            stack.pop()
        (stack[-1][1]["children"] if stack else roots).append(node)
        stack.append((node["indent"], node))

    # Phase 3: render the tree into nested ListFlowables.
    def render(nodes):
        items = []
        for node in nodes:
            content = [Paragraph(inline_markup(node["text"]), styles["bullet"])]
            if node["children"]:
                content.append(render(node["children"]))
            items.append(ListItem(content, leftIndent=10))
        node_ordered = nodes[0]["ordered"]
        return ListFlowable(
            items, bulletType="1" if node_ordered else "bullet",
            start=1 if node_ordered else None,
            leftIndent=14, bulletFontName="Body", bulletFontSize=9,
            spaceBefore=1, spaceAfter=1,
        )

    return render(roots)


def main():
    md_text = RULES_MD.read_text(encoding="utf-8")

    board = build_board_drawing()
    renderSVG.drawToFile(board, str(SVG_OUT))
    print(f"wrote {SVG_OUT}")

    board_for_pdf = build_board_drawing()
    legend = build_legend_table()
    story = markdown_to_story(md_text, board_for_pdf, legend)

    doc = SimpleDocTemplate(
        str(PDF_OUT), pagesize=LETTER,
        topMargin=0.75 * inch, bottomMargin=0.75 * inch,
        leftMargin=0.85 * inch, rightMargin=0.85 * inch,
        title="VIP - Game Rules", author="VIP project",
    )
    doc.build(story)
    print(f"wrote {PDF_OUT}")


if __name__ == "__main__":
    main()
