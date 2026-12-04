#!/usr/bin/env python3
"""Build the public blog from blog/content/*.md.

Add a post by dropping a markdown file in blog/content/ with title, slug,
date and description in the front matter, then run:

    python3 scripts/build-blog.py

The script writes blog/index.html, each post page, blog/posts.json and
sitemap.xml. It also adds a Blog link to the homepage header and footer
if one is not already there. It does not edit fact-find, forms or tracking.
"""

from __future__ import annotations

import html
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
CONTENT = ROOT / "blog" / "content"
SITE = "https://posfincapital.com"
ORG = "Posfin Capital"

HEADER_OLD = (
    '<img src="/logo.png" alt="Posfin Capital" style="height:38px;width:auto"/>'
    '<a href="tel:+447365587773" class="hidden sm:inline-block text-[12px] uppercase" '
    'style="letter-spacing:0.18em;color:rgba(255,255,255,0.78)">07365 587773</a>'
)
HEADER_NEW = (
    '<img src="/logo.png" alt="Posfin Capital" style="height:38px;width:auto"/>'
    '<a href="/blog" data-posfin-blog-nav="header" class="text-[12px] uppercase" '
    'style="letter-spacing:0.18em;color:rgba(255,255,255,0.78);text-decoration:none;'
    'font-weight:500;margin-left:auto;margin-right:22px;white-space:nowrap">Blog</a>'
    '<a href="tel:+447365587773" class="hidden sm:inline-block text-[12px] uppercase" '
    'style="letter-spacing:0.18em;color:rgba(255,255,255,0.78)">07365 587773</a>'
)
WARN = (
    '<div class="text-xs" style="color:rgba(255,255,255,0.55)">Your home may be '
    'repossessed if you do not keep up repayments on a mortgage or any other debt '
    'secured on it.</div>'
)
FOOTER_LINK = (
    '<a href="/blog" data-posfin-blog-nav="footer" class="text-xs uppercase" '
    'style="letter-spacing:0.14em;color:rgba(255,255,255,0.7);text-decoration:none">Blog</a>'
)


def parse_front_matter(text: str) -> tuple[dict[str, str], str]:
    if not text.startswith("---\n"):
        raise SystemExit("markdown is missing front matter")
    end = text.find("\n---\n", 4)
    if end < 0:
        raise SystemExit("front matter is not closed")
    raw = text[4:end]
    body = text[end + 5 :]
    meta: dict[str, str] = {}
    for line in raw.splitlines():
        if not line.strip():
            continue
        key, value = line.split(":", 1)
        meta[key.strip()] = value.strip().strip('"')
    return meta, body.lstrip("\n")


def inline(text: str) -> str:
    links: list[tuple[str, str]] = []

    def hold(match: re.Match[str]) -> str:
        links.append((match.group(1), match.group(2)))
        return f"\x00L{len(links) - 1}\x00"

    text = re.sub(r"\[([^\]]+)\]\(([^)]+)\)", hold, text)
    text = html.escape(text)
    text = re.sub(r"\*\*([^*]+)\*\*", r"<strong>\1</strong>", text)
    text = re.sub(r"(?<!\*)\*([^*]+)\*(?!\*)", r"<em>\1</em>", text)

    def put(match: re.Match[str]) -> str:
        label, url = links[int(match.group(1))]
        return f'<a href="{html.escape(url, quote=True)}">{html.escape(label)}</a>'

    return re.sub(r"\x00L(\d+)\x00", put, text)


def is_block(line: str) -> bool:
    stripped = line.strip()
    return (
        not stripped
        or stripped.startswith("#")
        or stripped.startswith("|")
        or stripped.startswith("- ")
        or bool(re.match(r"\d+\. ", stripped))
        or stripped == "---"
    )


def slugify(text: str) -> str:
    slug = re.sub(r"[^a-z0-9]+", "-", text.lower()).strip("-")
    return slug or "section"


def render_table(rows: list[str]) -> str:
    parsed = []
    for row in rows:
        if re.fullmatch(r"[\s|:-]+", row.strip()):
            continue
        cells = [cell.strip() for cell in row.strip().strip("|").split("|")]
        parsed.append(cells)
    if not parsed:
        return ""
    head, body = parsed[0], parsed[1:]
    html_head = "".join(f"<th>{inline(cell)}</th>" for cell in head)
    html_body = []
    for cells in body:
        html_body.append("<tr>" + "".join(f"<td>{inline(cell)}</td>" for cell in cells) + "</tr>")
    return (
        '<div class="table-wrap"><table><thead><tr>'
        + html_head
        + "</tr></thead><tbody>"
        + "".join(html_body)
        + "</tbody></table></div>"
    )


def render_markdown(body: str) -> tuple[str, list[tuple[str, str]]]:
    lines = body.splitlines()
    blocks: list[str] = []
    faqs: list[tuple[str, str]] = []
    in_faq = False
    seen_h1 = False
    i = 0
    while i < len(lines):
        line = lines[i]
        stripped = line.strip()
        if not stripped:
            i += 1
            continue
        if stripped.startswith("# "):
            seen_h1 = True
            i += 1
            continue
        if stripped.startswith("## "):
            title = stripped[3:].strip()
            in_faq = title.lower().startswith("frequently asked")
            blocks.append(f'<h2 id="{slugify(title)}">{inline(title)}</h2>')
            i += 1
            continue
        if stripped.startswith("### "):
            title = stripped[4:].strip()
            blocks.append(f'<h3 id="{slugify(title)}">{inline(title)}</h3>')
            i += 1
            continue
        if stripped == "---":
            blocks.append("<hr>")
            i += 1
            continue
        if stripped.startswith("|"):
            rows = []
            while i < len(lines) and lines[i].strip().startswith("|"):
                rows.append(lines[i])
                i += 1
            blocks.append(render_table(rows))
            continue
        if stripped.startswith("- "):
            items = []
            while i < len(lines) and lines[i].strip().startswith("- "):
                items.append(f"<li>{inline(lines[i].strip()[2:])}</li>")
                i += 1
            blocks.append("<ul>" + "".join(items) + "</ul>")
            continue
        if re.match(r"\d+\. ", stripped):
            items = []
            while i < len(lines) and re.match(r"\d+\. ", lines[i].strip()):
                item = re.sub(r"^\d+\. ", "", lines[i].strip())
                items.append(f"<li>{inline(item)}</li>")
                i += 1
            blocks.append("<ol>" + "".join(items) + "</ol>")
            continue
        parts: list[str] = []
        breaks: list[bool] = []
        while i < len(lines) and lines[i].strip() and not is_block(lines[i]):
            raw = lines[i].rstrip("\n")
            hard = raw.endswith("  ")
            parts.append(raw[:-2] if hard else raw.strip())
            breaks.append(hard)
            i += 1
        joined = ""
        for index, part in enumerate(parts):
            joined += inline(part)
            if index < len(parts) - 1:
                joined += "<br>" if breaks[index] else " "
        css = ' class="official-source"' if joined.startswith("<strong>Official source:</strong>") else ""
        blocks.append(f"<p{css}>{joined}</p>")
        if in_faq and joined.startswith("<strong>") and "</strong>" in joined:
            question_html, answer_html = joined.split("</strong>", 1)
            question = text_from_html(question_html + "</strong>").rstrip(":").strip()
            answer_html = re.sub(r"^(?:<br>|\s)+", "", answer_html)
            answer = text_from_html(answer_html)
            if question and answer:
                faqs.append((question, answer))
        continue
    if not seen_h1:
        raise SystemExit("post is missing its title heading")
    return "\n".join(blocks), faqs


def text_from_html(fragment: str) -> str:
    fragment = re.sub(r'<a href="[^"]*">([^<]*)</a>', r"\1", fragment)
    fragment = re.sub(r"<br\s*/?>", " ", fragment)
    fragment = re.sub(r"<[^>]+>", "", fragment)
    return re.sub(r"\s+", " ", html.unescape(fragment)).strip()


def format_date(iso: str) -> str:
    year, month, day = (int(part) for part in iso.split("-"))
    months = [
        "January", "February", "March", "April", "May", "June",
        "July", "August", "September", "October", "November", "December",
    ]
    return f"{day} {months[month - 1]} {year}"


def json_ld(data: object) -> str:
    payload = json.dumps(data, ensure_ascii=False).replace("<", "\\u003c")
    return f'<script type="application/ld+json">{payload}</script>'


def patch_homepage(footer_source: str) -> str:
    path = ROOT / "index.html"
    text = path.read_text()
    if 'data-posfin-blog-nav="header"' not in text:
        count = text.count(HEADER_OLD)
        if count != 1:
            raise SystemExit(f"homepage header pattern matched {count} times")
        text = text.replace(HEADER_OLD, HEADER_NEW, 1)
    if 'data-posfin-blog-nav="footer"' not in text:
        if text.count(WARN) != 1:
            raise SystemExit("homepage repossession line was not unique")
        text = text.replace(WARN, FOOTER_LINK + WARN, 1)
    if text != path.read_text():
        path.write_text(text)
    start = text.find('<footer style="background:#13113A;')
    end = text.find("</footer>", start)
    if start < 0 or end < 0:
        raise SystemExit("homepage footer was not found")
    footer = text[start : end + len("</footer>")]
    if "913022" not in footer or "repossessed" not in footer or "posfin-nacfb-disclosure" not in footer:
        raise SystemExit("homepage footer is missing the FCA disclosure")
    if footer_source and footer != footer_source:
        pass
    return footer


def topbar() -> str:
    text = (ROOT / "index.html").read_text()
    start = text.find('<div style="background:#13113A;color:rgba(255,255,255,0.78);')
    end = text.find("</div></div>", start)
    if start < 0 or end < 0:
        raise SystemExit("homepage top bar was not found")
    return text[start : end + len("</div></div>")]


def header_row(current: str) -> str:
    current_attr = ' aria-current="page"' if current == "blog" else ""
    return f'''<div class="max-w-7xl mx-auto px-6 md:px-10 lg:px-16 pt-10 md:pt-14 pb-2">
  <div class="flex items-center justify-between gap-4">
    <a href="/"><img src="/logo.png" alt="Posfin Capital" style="height:38px;width:auto"/></a>
    <nav aria-label="Primary" class="flex items-center">
      <a href="/blog" data-posfin-blog-nav="header" class="text-[12px] uppercase"{current_attr} style="letter-spacing:0.18em;color:rgba(255,255,255,0.78);text-decoration:none;font-weight:500;margin-right:22px;white-space:nowrap">Blog</a>
      <a href="tel:+447365587773" class="hidden sm:inline-block text-[12px] uppercase" style="letter-spacing:0.18em;color:rgba(255,255,255,0.78);text-decoration:none">07365 587773</a>
    </nav>
  </div>
</div>'''


def page(title: str, description: str, canonical: str, main: str, schemas: list[object], current: str, og_type: str) -> str:
    schema_html = "\n".join(json_ld(item) for item in schemas)
    image = f"{SITE}/final-banner-teal-1200x630.png"
    return f'''<!DOCTYPE html>
<html lang="en-GB">
<head>
<meta charset="utf-8"/>
<meta name="viewport" content="width=device-width, initial-scale=1"/>
<title>{html.escape(title)}</title>
<meta name="description" content="{html.escape(description)}"/>
<meta name="author" content="{ORG}"/>
<meta name="robots" content="index, follow"/>
<link rel="canonical" href="{canonical}"/>
<meta property="og:type" content="{og_type}"/>
<meta property="og:site_name" content="{ORG}"/>
<meta property="og:title" content="{html.escape(title)}"/>
<meta property="og:description" content="{html.escape(description)}"/>
<meta property="og:url" content="{canonical}"/>
<meta property="og:image" content="{image}"/>
<meta property="og:locale" content="en_GB"/>
<meta name="twitter:card" content="summary_large_image"/>
<meta name="twitter:title" content="{html.escape(title)}"/>
<meta name="twitter:description" content="{html.escape(description)}"/>
<meta name="twitter:image" content="{image}"/>
<link rel="icon" href="/favicon.ico"/>
<link rel="preconnect" href="https://fonts.googleapis.com"/>
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin/>
<link href="https://fonts.googleapis.com/css2?family=Playfair+Display:ital,wght@0,500;0,600;1,500&amp;family=DM+Sans:ital,wght@0,300;0,400;0,500;0,600;1,400&amp;display=swap" rel="stylesheet"/>
<link rel="stylesheet" href="/_next/static/chunks/15zizu21g4f8u.css"/>
<link rel="stylesheet" href="/blog/blog.css"/>
{schema_html}
<script src="/meta-pixel.js" defer></script>
<script src="/whatsapp-chat.js" defer></script>
</head>
<body>
<div style="background:#FAF8F3;font-family:&quot;DM Sans&quot;, -apple-system, BlinkMacSystemFont, &quot;Segoe UI&quot;, sans-serif;color:#1A1A2E;min-height:100vh">
{topbar()}
<header class="posfin-blog-header">
{header_row(current)}
{main}
</header>
FOOTER_SLOT
</div>
</body>
</html>
'''


def load_posts() -> list[dict[str, str]]:
    posts = []
    for path in sorted(CONTENT.glob("*.md")):
        meta, body = parse_front_matter(path.read_text())
        for key in ("title", "slug", "date", "description"):
            if key not in meta:
                raise SystemExit(f"{path.name} is missing {key}")
        if meta["slug"] != path.stem:
            raise SystemExit(f"{path.name} slug does not match the filename")
        article, faqs = render_markdown(body)
        posts.append({**meta, "body": body, "article": article, "faqs": faqs, "source": str(path)})
    posts.sort(key=lambda post: post["date"], reverse=True)
    return posts


def publisher() -> dict[str, object]:
    return {
        "@type": "Organization",
        "name": ORG,
        "url": SITE,
        "logo": {"@type": "ImageObject", "url": f"{SITE}/logo.png"},
    }


def write_posts(posts: list[dict], footer: str) -> None:
    manifest = []
    for post in posts:
        url = f"{SITE}/blog/{post['slug']}"
        title = f"{post['title']} | {ORG}"
        crumbs = (
            '<p class="posfin-crumbs"><a href="/">Home</a> · <a href="/blog">Blog</a> · '
            f'<span>{html.escape(post["title"])}</span></p>'
        )
        schemas = [
            {
                "@context": "https://schema.org",
                "@type": "Article",
                "headline": post["title"],
                "description": post["description"],
                "datePublished": post["date"],
                "dateModified": post["date"],
                "author": {"@type": "Organization", "name": ORG, "url": SITE},
                "publisher": publisher(),
                "mainEntityOfPage": url,
                "image": f"{SITE}/final-banner-teal-1200x630.png",
                "inLanguage": "en-GB",
            },
            {
                "@context": "https://schema.org",
                "@type": "BreadcrumbList",
                "itemListElement": [
                    {"@type": "ListItem", "position": 1, "name": "Home", "item": SITE + "/"},
                    {"@type": "ListItem", "position": 2, "name": "Blog", "item": SITE + "/blog"},
                    {"@type": "ListItem", "position": 3, "name": post["title"], "item": url},
                ],
            },
        ]
        if post["faqs"]:
            schemas.append({
                "@context": "https://schema.org",
                "@type": "FAQPage",
                "mainEntity": [
                    {
                        "@type": "Question",
                        "name": question,
                        "acceptedAnswer": {"@type": "Answer", "text": answer},
                    }
                    for question, answer in post["faqs"]
                ],
            })
        document = render_document(
            title=title,
            description=post["description"],
            canonical=url,
            hero=f'''<div class="max-w-7xl mx-auto px-6 md:px-10 lg:px-16">
  <div class="posfin-hero">
    {crumbs}
    <p class="posfin-kicker">Insights · Bridging finance</p>
    <h1>{html.escape(post["title"])}</h1>
    <p class="posfin-dek">{html.escape(post["description"])}</p>
    <p class="posfin-meta"><strong>{ORG}</strong> · <time datetime="{post["date"]}">{format_date(post["date"])}</time> · England and Wales</p>
  </div>
</div>''',
            after=f'<div class="posfin-article-wrap"><article class="posfin-article">\n{post["article"]}\n</article></div>',
            schemas=schemas,
            current="post",
            og_type="article",
            published=post["date"],
            footer=footer,
        )
        (ROOT / "blog" / f"{post['slug']}.html").write_text(document)
        manifest.append({
            "slug": post["slug"],
            "title": post["title"],
            "date": post["date"],
            "description": post["description"],
            "path": f"/blog/{post['slug']}",
        })
    (ROOT / "blog" / "posts.json").write_text(json.dumps({"posts": manifest}, indent=2) + "\n")


def render_document(title, description, canonical, hero, after, schemas, current, og_type, footer, published=None) -> str:
    document = page(title, description, canonical, hero, schemas, current, og_type)
    if published:
        published_meta = (
            f'<meta property="article:published_time" content="{published}"/>\n'
            f'<meta property="article:modified_time" content="{published}"/>\n'
            f'<meta property="article:author" content="{ORG}"/>\n'
        )
        document = document.replace('<meta property="og:type"', published_meta + '<meta property="og:type"', 1)
    if document.count("FOOTER_SLOT") != 1:
        raise SystemExit("footer slot was not unique")
    return document.replace("FOOTER_SLOT", after + "\n" + footer)


def write_index(posts: list[dict], footer: str) -> None:
    description = (
        "Guides from Posfin Capital on bridging finance, HM Land Registry forms "
        "and the practical side of short-term property lending in England and Wales."
    )
    cards = []
    for post in posts:
        cards.append(
            f'''<a class="posfin-card" href="/blog/{html.escape(post["slug"])}">
  <time datetime="{post["date"]}">{format_date(post["date"])}</time>
  <h2>{html.escape(post["title"])}</h2>
  <p>{html.escape(post["description"])}</p>
  <span class="more">Read the guide</span>
</a>'''
        )
    listing = "\n".join(cards) or "<p>No posts yet.</p>"
    hero = '''<div class="max-w-7xl mx-auto px-6 md:px-10 lg:px-16">
  <div class="posfin-hero">
    <p class="posfin-crumbs"><a href="/">Home</a> · <span>Blog</span></p>
    <p class="posfin-kicker">Insights</p>
    <h1>Blog</h1>
    <p class="posfin-dek">Plain-English guides on bridging finance, title and the practical side of short-term property lending in England and Wales.</p>
  </div>
</div>'''
    after = f'<!-- Posts are generated from blog/content/*.md by scripts/build-blog.py. Add a markdown file there and rerun the script. -->\n<div class="posfin-list">\n{listing}\n</div>'
    schemas = [
        {
            "@context": "https://schema.org",
            "@type": "Blog",
            "name": "Posfin Capital Blog",
            "description": description,
            "url": SITE + "/blog",
            "publisher": publisher(),
            "blogPost": [
                {
                    "@type": "BlogPosting",
                    "headline": post["title"],
                    "datePublished": post["date"],
                    "url": f"{SITE}/blog/{post['slug']}",
                }
                for post in posts
            ],
        },
        {
            "@context": "https://schema.org",
            "@type": "BreadcrumbList",
            "itemListElement": [
                {"@type": "ListItem", "position": 1, "name": "Home", "item": SITE + "/"},
                {"@type": "ListItem", "position": 2, "name": "Blog", "item": SITE + "/blog"},
            ],
        },
    ]
    document = render_document(
        title=f"Blog | {ORG}",
        description=description,
        canonical=SITE + "/blog",
        hero=hero,
        after=after,
        schemas=schemas,
        current="blog",
        og_type="website",
        footer=footer,
    )
    (ROOT / "blog" / "index.html").write_text(document)


def write_sitemap(posts: list[dict]) -> None:
    urls = [SITE + "/", SITE + "/blog"] + [f"{SITE}/blog/{post['slug']}" for post in posts]
    body = ['<?xml version="1.0" encoding="UTF-8"?>', '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">']
    for url in urls:
        lastmod = posts[0]["date"] if url != SITE + "/" else posts[0]["date"]
        body.append(f"  <url><loc>{url}</loc><lastmod>{lastmod}</lastmod></url>")
    body.append("</urlset>\n")
    (ROOT / "sitemap.xml").write_text("\n".join(body))
    robots = ROOT / "robots.txt"
    text = robots.read_text()
    line = f"Sitemap: {SITE}/sitemap.xml\n"
    if "Sitemap:" not in text:
        if not text.endswith("\n"):
            text += "\n"
        robots.write_text(text + line)


def gov_urls(text: str) -> list[str]:
    return re.findall(r"https://www\.gov\.uk[^)\s\"]+", text)


def check(posts: list[dict]) -> None:
    for post in posts:
        page_html = (ROOT / "blog" / f"{post['slug']}.html").read_text()
        for banned in ("noindex", "Draft for review", "DX1", "not published"):
            if banned in page_html:
                raise SystemExit(f"{post['slug']} still contains {banned}")
        source_urls = gov_urls(post["body"])
        page_urls = gov_urls(page_html)
        if source_urls != page_urls:
            missing = [url for url in source_urls if url not in page_urls]
            extra = [url for url in page_urls if url not in source_urls]
            raise SystemExit(f"gov.uk links drifted. missing={missing} extra={extra}")
        for required in ("RX4", "application/ld+json", "FAQPage", '"datePublished": "2026-12-04"', "913022", "posfin-nacfb-disclosure", "/logo.png", 'rel="canonical"'):
            if required not in page_html:
                raise SystemExit(f"{post['slug']} is missing {required}")
        if "/fact-find" not in page_html:
            raise SystemExit("fact-find link is missing")
    index = (ROOT / "blog" / "index.html").read_text()
    if f'/blog/{posts[0]["slug"]}' not in index:
        raise SystemExit("index does not list the post")
    home = (ROOT / "index.html").read_text()
    if home.count('href="/blog"') < 2:
        raise SystemExit("homepage is missing the Blog link in the header and footer")


def main() -> None:
    footer = patch_homepage("")
    posts = load_posts()
    if not posts:
        raise SystemExit("no posts in blog/content")
    write_posts(posts, footer)
    write_index(posts, footer)
    write_sitemap(posts)
    check(posts)
    print(f"built {len(posts)} post(s)")


if __name__ == "__main__":
    main()
