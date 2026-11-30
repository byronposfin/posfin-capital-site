import { esc } from './case-portal.js';
import { CATEGORIES } from './lender-intel.js';

const CSS = `
:root{--navy:#1C184F;--ink:#13113A;--gold:#D4A853;--paper:#F6F4EF;--line:#E4DFD4;--teal:#0E7C78;--urgent:#9F1239;--urgent-bg:#FDECEC;--wait:#8A5A00;--wait-bg:#FFF6DF}
*{box-sizing:border-box}
html,body{margin:0;padding:0}
body{font-family:"DM Sans",-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;color:var(--ink);background:var(--paper);font-size:16px;line-height:1.45}
button,input,select{font:inherit}
a{color:var(--teal)}
header.top{background:linear-gradient(180deg,#1C184F 0%,#13113A 100%);color:#fff;padding:18px 16px 22px}
.top-inner,.wrap{max-width:1120px;margin:0 auto}
.wrap{padding:16px 16px 64px}
.brand{display:flex;align-items:center;justify-content:space-between;gap:12px}
.brand img{height:34px;width:auto}
.private{font-size:11px;letter-spacing:.16em;text-transform:uppercase;color:rgba(255,255,255,.72)}
header.top h1{font-family:"Playfair Display",Georgia,serif;font-weight:500;font-size:34px;line-height:1.05;margin:16px 0 6px}
.sub{margin:0;color:rgba(255,255,255,.82)}
.bar{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin:0 0 14px}
.bar a,button.send,button.secondary{min-height:44px;border-radius:999px;padding:10px 14px;border:1px solid var(--line);background:#fff;color:var(--ink);text-decoration:none;display:inline-flex;align-items:center;justify-content:center}
button.send{background:var(--navy);color:#fff;border-color:var(--navy);font-weight:700;cursor:pointer}
.banner{background:#FFF6DF;border:1px solid #E2C98A;color:#5C4300;border-radius:16px;padding:12px 14px;margin:0 0 14px;font-weight:700}
.grade{border-radius:20px;padding:16px;margin:0 0 16px}
.grade.refuse{background:var(--urgent-bg);border:2px solid var(--urgent)}
.grade.accept{background:var(--wait-bg);border:2px solid #E2C98A}
.grade h2,.fresh h2,.book h2{font-family:"Playfair Display",Georgia,serif;font-weight:500;font-size:30px;line-height:1.1;margin:0 0 8px}
.kicker{margin:0;font-size:11px;letter-spacing:.14em;text-transform:uppercase;color:var(--teal);font-weight:700}
.refuse .kicker{color:var(--urgent)}
.lender-block{background:#fff;border:1px solid var(--line);border-radius:16px;padding:12px 14px;margin:10px 0 0}
.lender-block h3{margin:0 0 8px;font-size:20px}
blockquote{margin:0 0 10px;padding:8px 0 8px 12px;border-left:3px solid var(--gold)}
blockquote p{margin:0 0 6px}
.meta{color:#5C5670;font-size:14px}
.fresh{background:#fff;border:1px solid var(--line);border-radius:20px;padding:14px;margin:0 0 16px}
.fresh ol{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:8px}
.fresh li{border-top:1px solid var(--line);padding-top:8px}
.pill{display:inline-block;font-size:11px;font-weight:700;letter-spacing:.06em;padding:4px 8px;border-radius:999px;background:#E7F6F3;color:var(--teal)}
.pill.visit{background:var(--navy);color:#fff}
.filters{display:grid;gap:10px;margin:0 0 14px}
label{font-weight:700;display:block;margin-bottom:4px}
input[type=search],input[type=email],input[type=password],select{width:100%;border:1px solid var(--line);border-radius:12px;padding:12px;background:#fff;min-height:48px}
.card{background:#fff;border:1px solid var(--line);border-radius:18px;padding:14px}
.book details{background:#fff;border:1px solid var(--line);border-radius:16px;margin:0 0 8px}
.book summary{cursor:pointer;min-height:48px;padding:12px 14px;display:flex;justify-content:space-between;gap:12px;align-items:center;font-weight:700}
.book summary::-webkit-details-marker{display:none}
.count{font-weight:700;color:var(--navy);white-space:nowrap}
.quotes{padding:0 14px 12px}
.footer{margin-top:22px;color:#5C5670;font-size:14px}
@media (min-width:800px){
  header.top h1{font-size:48px}
  .filters{grid-template-columns:180px 220px 1fr auto;align-items:end}
  .fresh ol{display:grid;grid-template-columns:1fr 1fr}
  .fresh li{border:1px solid var(--line);border-radius:14px;padding:10px}
}
`;

function shell(title, body) {
  return `<!doctype html><html lang="en-GB"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex, nofollow, noarchive"><meta name="referrer" content="no-referrer"><title>${esc(title)}</title><link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin><link href="https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;700&family=Playfair+Display:wght@500&display=swap" rel="stylesheet"><style>${CSS}</style></head><body>${body}</body></html>`;
}

function nav(current) {
  const intel = current === 'intel' ? ' aria-current="page"' : '';
  return `<p class="bar"><a href="/staff/cockpit">Board</a><a href="/staff/cockpit/lender-intel"${intel}>Lender intel</a><a href="/staff/cockpit/pipeline">Deal flow</a><a href="/staff/cases">Cases</a></p>`;
}

function lenderName(group) {
  const label = esc(group.lender);
  return group.href ? `<a href="${esc(group.href)}">${label}</a>` : label;
}

function quotes(items) {
  return items.map((item) => `<blockquote data-quote="${esc(item.id)}"><p class="quote">${esc(item.statement || 'No lender wording on this row.')}</p>${item.tells ? `<p>${esc(item.tells)}</p>` : ''}${item.rule ? `<p class="meta">Rule: ${esc(item.rule)}</p>` : ''}${item.change ? `<p class="meta">Change: ${esc(item.change)}</p>` : ''}<p class="meta">${esc(item.date || 'Date not recorded')} · ${esc(item.contact || 'No contact')} · ${esc(item.category || 'No category')}${item.caseName ? ` · ${esc(item.caseName)}` : ''}</p></blockquote>`).join('');
}

function panel(groups, kind) {
  if (!groups.length) {
    const empty = kind === 'refuse'
      ? 'No Grade I rows in this read.'
      : 'No lender in this read accepts Grade II with conditions.';
    return `<p class="meta">${empty}</p>`;
  }
  return groups.map((group) => `<article class="lender-block" data-lender="${esc(group.lender)}" data-${kind}="${esc(group.slug)}"><h3>${lenderName(group)}</h3>${quotes(group.quotes)}</article>`).join('');
}

function banner(view) {
  if (view.state === 'pending') return `<p class="banner" role="status">${esc(view.warning)}</p>`;
  if (view.state === 'sample') return `<p class="banner" role="status">${esc(view.warning)} A signed-in staff session reads the live book on each request. No service key is used.</p>`;
  return '<p class="banner" role="status">Live read for this staff sign-in. Loaded for this request and not cached.</p>';
}

function filterForm(view) {
  const categories = ['<option value="">All categories</option>'].concat(CATEGORIES.map((item) => {
    const selected = view.filters.category === item.id ? ' selected' : '';
    return `<option value="${esc(item.id)}"${selected}>${esc(item.label)}</option>`;
  })).join('');
  const cases = ['<option value="">All cases</option>'].concat(view.cases.map((name) => {
    const selected = view.filters.case === name ? ' selected' : '';
    return `<option value="${esc(name)}"${selected}>${esc(name)}</option>`;
  })).join('');
  return `<form class="filters card" method="get" action="/staff/cockpit/lender-intel"><div><label for="category">Category</label><select id="category" name="category">${categories}</select></div><div><label for="case">Case</label><select id="case" name="case">${cases}</select></div><div><label for="q">Search</label><input id="q" name="q" type="search" maxlength="80" value="${esc(view.filters.q)}" placeholder="Lender, quote, contact"></div><div><button class="send" type="submit">Filter</button></div></form><p class="meta"><a href="/staff/cockpit/lender-intel">Clear filters</a></p>`;
}

function freshStrip(view) {
  const intro = view.lastSeenLabel
    ? `Since your last visit on ${esc(view.lastSeenLabel)}, plus anything added in the last 7 days.`
    : 'First visit on this browser. Showing anything added in the last 7 days.';
  if (!view.fresh.length) return `<section class="fresh" data-panel="fresh"><p class="kicker">Newest</p><h2>New since last visit / last 7 days</h2><p>${intro}</p><p class="meta">Nothing new in that window.</p></section>`;
  const items = view.fresh.map((item) => {
    const name = item.href ? `<a href="${esc(item.href)}">${esc(item.lender)}</a>` : `<a href="/staff/cockpit/lender-intel#lender-${esc(item.slug)}">${esc(item.lender)}</a>`;
    const pill = item.reason === 'visit' ? '<span class="pill visit">Since last visit</span>' : '<span class="pill">Last 7 days</span>';
    return `<li data-fresh="${esc(item.id)}" data-reason="${esc(item.reason)}">${pill} ${name}<p class="quote">${esc(item.statement || 'No lender wording on this row.')}</p><p class="meta">${esc(item.date || 'Date not recorded')} · added ${esc(item.added || '—')} · ${esc(item.category || 'No category')}</p></li>`;
  }).join('');
  return `<section class="fresh" data-panel="fresh"><p class="kicker">Newest</p><h2>New since last visit / last 7 days</h2><p>${intro}</p><ol>${items}</ol></section>`;
}

export function renderIntelPage(view) {
  const gradeICount = view.gradeI.reduce((sum, group) => sum + group.count, 0);
  const gradeIICount = view.gradeII.reduce((sum, group) => sum + group.count, 0);
  const slugs = new Map();
  const rows = view.groups.map((group) => {
    const base = group.slug;
    const seen = slugs.get(base) || 0;
    slugs.set(base, seen + 1);
    const slug = seen ? `${base}-${seen + 1}` : base;
    return `<details id="lender-${esc(slug)}" data-lender="${esc(group.lender)}"><summary><span>${lenderName(group)}</span><span class="count">${group.count} ${group.count === 1 ? 'restriction' : 'restrictions'}</span></summary><div class="quotes"><p class="meta">${esc(group.categories.join(' · ') || 'No category')} · latest ${esc(group.latest || '—')}</p>${quotes(group.quotes)}</div></details>`;
  }).join('');
  const table = rows || '<p class="meta">No restrictions match these filters.</p>';
  const body = `<header class="top"><div class="top-inner"><div class="brand"><img src="/logo.png" alt="Posfin Capital"><span class="private">Staff</span></div><h1>Lender intel</h1><p class="sub">PLACED restrictions, read live for the signed-in seat. ${esc(String(view.counts.rows))} rows across ${esc(String(view.counts.lenders))} lenders.</p></div></header><main class="wrap" data-state="${esc(view.state)}">${banner(view)}${nav('intel')}<section class="grade refuse" data-panel="grade-i"><p class="kicker">Will not lend</p><h2>Grade I listed: will NOT lend</h2><p>${gradeICount} ${gradeICount === 1 ? 'quote' : 'quotes'} from ${view.gradeI.length} ${view.gradeI.length === 1 ? 'lender' : 'lenders'}. Listed status rows, and any row whose wording names Grade I or Grade 1.</p>${panel(view.gradeI, 'refuse')}</section><section class="grade accept" data-panel="grade-ii"><p class="kicker">With conditions</p><h2>Grade II accepted with conditions</h2><p>${gradeIICount} ${gradeIICount === 1 ? 'quote' : 'quotes'} from ${view.gradeII.length} ${view.gradeII.length === 1 ? 'lender' : 'lenders'}. Grade II or Grade 2 where the lender will still consider the asset.</p>${panel(view.gradeII, 'accept')}</section>${freshStrip(view)}<section class="book"><h2>All restrictions</h2><p class="meta">One row per lender. Open a row for the quotes. Filters apply to this table. ${esc(String(view.counts.shownLenders))} lenders, ${esc(String(view.counts.shownRows))} rows.</p>${filterForm(view)}${table}</section><footer class="footer"><p><strong>Posfin Capital</strong> · staff only · not an offer of finance · fee figures are withheld</p></footer></main>`;
  return shell('Lender intel — Posfin', body);
}

export function renderPlacedPage(model) {
  const entry = model.entry;
  const site = entry.website ? `<p><a href="${esc(entry.website)}">Website</a></p>` : '';
  const body = `<header class="top"><div class="top-inner"><div class="brand"><img src="/logo.png" alt="Posfin Capital"><span class="private">Staff</span></div><h1>${esc(entry.name)}</h1><p class="sub">PLACED lender directory</p></div></header><main class="wrap" data-state="${esc(model.state)}" data-placed="${esc(entry.id)}">${model.warning ? `<p class="banner" role="status">${esc(model.warning)}</p>` : ''}${nav('intel')}<article class="card"><p class="kicker">Directory entry</p><h2>${esc(entry.name)}</h2><ul class="meta"><li>Type: ${esc(entry.lender_type || 'Not recorded')}</li><li>BROKA listing: ${esc(entry.broka_listing || 'Not recorded')}</li><li>Restrictions on the intel page: ${esc(String(model.count))}</li></ul>${site}<p><a href="/staff/cockpit/lender-intel?q=${encodeURIComponent(entry.name)}">Show this lender's restrictions</a></p></article></main>`;
  return shell(`${entry.name} — Lender intel`, body);
}

export function renderIntelLogin(nextPath) {
  const body = `<header class="top"><div class="top-inner"><div class="brand"><img src="/logo.png" alt="Posfin Capital"><span class="private">Staff</span></div><h1>Lender intel</h1><p class="sub">Same sign-in as the staff cockpit.</p></div></header><main class="wrap"><article class="card"><form method="post" action="${esc(nextPath)}"><label for="email">Work email</label><input id="email" name="email" type="email" autocomplete="username"><label for="password">Staff password</label><input id="password" name="password" type="password" autocomplete="current-password" required minlength="8"><button class="send" type="submit">Open lender intel</button></form><p><a href="/staff/set-password">Forgot password?</a></p><p><a href="/staff/cockpit">Board</a></p></article></main>`;
  return shell('Lender intel — Posfin', body);
}

export function renderIntelMissing() {
  const body = `<header class="top"><div class="top-inner"><h1>Not available</h1></div></header><main class="wrap"><article class="card"><p>This desk is switched off.</p><p><a href="/staff/cockpit">Back to the board</a></p></article></main>`;
  return shell('Not available — Posfin', body);
}

export function renderIntelMessage(title, text) {
  const body = `<header class="top"><div class="top-inner"><h1>${esc(title)}</h1></div></header><main class="wrap"><article class="card"><p>${esc(text)}</p><p><a href="/staff/cockpit/lender-intel">Lender intel</a> · <a href="/staff/cockpit">Board</a></p></article></main>`;
  return shell(`${title} — Posfin`, body);
}
