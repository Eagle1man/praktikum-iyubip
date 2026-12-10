"""Собирает автономный HTML из docs/PROJECT_OVERVIEW.md (для просмотра и печати).

Запуск: py scripts/build_overview_html.py
Результат: docs/PROJECT_OVERVIEW.html
"""

from __future__ import annotations

import re
from pathlib import Path

from markdown_it import MarkdownIt

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "docs" / "PROJECT_OVERVIEW.md"
TARGET = ROOT / "docs" / "PROJECT_OVERVIEW.html"

CSS = """
:root {
  --bg: #070c10; --panel: #0e1720; --line: #1e2e3a; --line-2: #2a3f4e;
  --ink: #e8f1f6; --ink-2: #a9beca; --ink-3: #7f98a8;
  --primary: #3fd9be; --accent: #f2b24c; --danger: #ff6b5a;
}
* { box-sizing: border-box; }
html { color-scheme: dark; }
body {
  margin: 0; background: var(--bg); color: var(--ink);
  font: 16px/1.62 "Inter", "Segoe UI", system-ui, sans-serif;
  background-image:
    radial-gradient(1100px 520px at 50% -10%, rgba(63,217,190,.07), transparent 70%),
    repeating-linear-gradient(0deg, rgba(58,85,104,.10) 0 1px, transparent 1px 32px),
    repeating-linear-gradient(90deg, rgba(58,85,104,.10) 0 1px, transparent 1px 32px);
}
.wrap { max-width: 1080px; margin: 0 auto; padding: 40px 24px 96px; }
.masthead {
  display: flex; justify-content: space-between; gap: 16px; align-items: baseline;
  border-bottom: 1px solid var(--line-2); padding-bottom: 14px; margin-bottom: 28px;
  font: 600 11px/1 "JetBrains Mono", Consolas, monospace;
  letter-spacing: .1em; text-transform: uppercase; color: var(--ink-3);
}
.masthead b { color: var(--primary); font-weight: 700; }
h1 { font-size: clamp(30px, 4vw, 46px); line-height: 1.12; letter-spacing: -.02em; margin: 0 0 8px; }
h2 { font-size: 24px; line-height: 1.25; margin: 44px 0 12px; padding-top: 14px; border-top: 1px solid var(--line); }
h3 { font-size: 18px; margin: 28px 0 10px; color: var(--primary); }
h4 { font-size: 16px; margin: 22px 0 8px; }
p, li { color: var(--ink-2); }
p { margin: 10px 0; max-width: 82ch; }
a { color: var(--primary); text-decoration: none; border-bottom: 1px solid rgba(63,217,190,.35); }
a:hover { border-bottom-color: var(--primary); }
strong { color: var(--ink); }
code {
  font: .88em/1.4 "JetBrains Mono", Consolas, monospace;
  background: rgba(63,217,190,.09); border: 1px solid rgba(63,217,190,.18);
  border-radius: 2px; padding: 1px 5px; color: #b8f4e8;
}
pre {
  background: var(--panel); border: 1px solid var(--line-2); border-left: 3px solid var(--primary);
  padding: 16px 18px; overflow: auto; border-radius: 2px; margin: 16px 0;
}
pre code { background: none; border: 0; padding: 0; color: var(--ink); font-size: 13px; }
table { width: 100%; border-collapse: collapse; margin: 16px 0; font-size: 14px; }
th, td { border: 1px solid var(--line); padding: 8px 12px; vertical-align: top; text-align: left; }
th { background: rgba(63,217,190,.07); color: var(--ink); font: 600 11px/1.3 "JetBrains Mono", monospace;
     letter-spacing: .06em; text-transform: uppercase; }
tr:nth-child(even) td { background: rgba(16,26,34,.55); }
blockquote {
  margin: 18px 0; padding: 12px 18px; border-left: 3px solid var(--accent);
  background: rgba(242,178,76,.07); color: var(--ink);
}
hr { border: 0; border-top: 1px solid var(--line); margin: 36px 0; }
ul, ol { padding-left: 22px; }
li { margin: 5px 0; }
.toc { border: 1px solid var(--line-2); background: var(--panel); padding: 16px 20px; margin: 24px 0 8px; }
.toc-title { font: 700 11px/1 "JetBrains Mono", monospace; letter-spacing: .1em; text-transform: uppercase; color: var(--ink-3); margin-bottom: 10px; }
.toc ol { margin: 0; padding-left: 20px; columns: 2; column-gap: 32px; }
.toc a { color: var(--ink-2); border: 0; }
.toc a:hover { color: var(--primary); }
.footer { margin-top: 56px; padding-top: 16px; border-top: 1px solid var(--line-2);
          font: 500 12px/1.5 "JetBrains Mono", monospace; color: var(--ink-3); }
@media (max-width: 720px) {
  .wrap { padding: 24px 14px 64px; }
  .toc ol { columns: 1; }
  table { font-size: 13px; }
  th, td { padding: 6px 8px; }
}
@media print {
  body { background: #fff; color: #000; }
  .toc { border-color: #999; background: #fff; }
  h2 { border-top-color: #ccc; }
  a { color: #000; border: 0; }
  p, li, td, th { color: #000; }
  th { background: #eee; }
  pre { background: #f5f5f5; border-color: #ccc; }
  code { background: #f2f2f2; border-color: #ccc; color: #000; }
  .masthead { color: #444; }
  .masthead b, h3 { color: #000; }
}
"""


def slug(index: int) -> str:
    return f"section-{index}"


def build() -> None:
    text = SOURCE.read_text(encoding="utf-8")
    md = MarkdownIt("commonmark", {"html": False, "linkify": False})
    md.enable("table")
    html = md.render(text)

    # Заголовки второго уровня получают id и попадают в оглавление.
    toc: list[tuple[str, str]] = []
    counter = 0

    def add_id(match: re.Match[str]) -> str:
        nonlocal counter
        counter += 1
        title = re.sub(r"<[^>]+>", "", match.group(1)).strip()
        anchor = slug(counter)
        toc.append((anchor, title))
        return f'<h2 id="{anchor}">{match.group(1)}</h2>'

    html = re.sub(r"<h2>(.*?)</h2>", add_id, html, flags=re.S)
    toc_html = "".join(
        f'<li><a href="#{anchor}">{title}</a></li>' for anchor, title in toc
    )
    nav = (
        '<nav class="toc" aria-label="Содержание">'
        '<div class="toc-title">Содержание</div>'
        f"<ol>{toc_html}</ol>"
        "</nav>"
    )
    # Оглавление — после вводной части (первый hr), чтобы не разрывать заголовок.
    html = html.replace("<hr />", nav + "<hr />", 1) if "<hr />" in html else nav + html

    page = f"""<!doctype html>
<html lang="ru">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>ПрактикУМ — описание проекта</title>
<meta name="description" content="Описание проекта ПрактикУМ для анализа встраивания новых функций" />
<style>{CSS}</style>
</head>
<body>
<div class="wrap">
  <div class="masthead"><span>ПрактикУМ / <b>PROJECT OVERVIEW</b></span><span>ИУБИП · Ростов-на-Дону</span></div>
  {html}
  <div class="footer">Учебная симуляция. Не медицинское изделие. Только синтетические данные. Решение принимает преподаватель.<br>
  Источник: docs/PROJECT_OVERVIEW.md · сгенерировано scripts/build_overview_html.py</div>
</div>
</body>
</html>
"""
    TARGET.write_text(page, encoding="utf-8")
    print(f"written: {TARGET} ({len(page)} bytes), sections: {len(toc)}")


if __name__ == "__main__":
    build()
