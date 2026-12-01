import { esc } from './case-portal.js';
import { STAFF_SEATS } from './staff-seats.js';
import { COLUMNS } from './pipeline.js';
import { BROKA, lenderChoices } from './pipeline-actions.js';
import { launchModel } from './broka.js';
import { brokaLaunch } from './broka-html.js';

const CSS = `
*{box-sizing:border-box}
body{margin:0;font-family:"DM Sans",-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;background:#F6F4EF;color:#13113A}
header.top{background:#13113A;color:#fff;padding:16px}
h1{font-family:"Playfair Display",Georgia,serif;font-weight:500;font-size:32px;margin:8px 0}
.wrap{padding:12px}
.banner{background:#FFF6DF;border:1px solid #E2C98A;border-radius:14px;padding:12px;font-weight:700}
.banner.demo{background:#FDECEC;border-color:#F5C2C7}
.demo-badge{display:inline-block;margin:8px 0 0;background:#9F1239;color:#fff;border-radius:999px;padding:6px 12px;font-size:13px;font-weight:700;letter-spacing:.04em;text-transform:uppercase}
.bar{display:flex;flex-wrap:wrap;gap:8px;margin:12px 0}
.bar a,button{min-height:44px;border-radius:999px;padding:8px 12px;border:1px solid #E4DFD4;background:#fff;color:#13113A;text-decoration:none}
a.race,button.race{background:#1C184F;color:#B8924A;border-color:#B8924A;font-weight:700}
button:disabled{opacity:.55;cursor:not-allowed}
.columns{display:flex;gap:12px;overflow-x:auto;align-items:flex-start;padding-bottom:16px}
.col{background:#fff;border:1px solid #E4DFD4;border-radius:16px;padding:12px;flex:0 0 280px;min-width:280px}
.col.money{outline:2px solid #0E7C78}
.col.drop{outline:2px dashed #0E7C78;background:#F4FBFA}
.col h2{font-size:18px;margin:0 0 8px}
.card{border-top:1px solid #E4DFD4;padding:10px 0}
.card[draggable=true]{cursor:grab}
.card h3{margin:0 0 4px;font-size:16px}
.meta{color:#5C5670;font-size:14px}
.flag{display:inline-block;background:#FDECEC;color:#9F1239;border-radius:999px;padding:2px 8px;font-size:12px;font-weight:700}
.money-flag{background:#E7F6F3;color:#0E7C78}
a.drive{color:#0E7C78}
@media (min-width:1100px){
  h1{font-size:42px}
}
`;

function money(value) {
  if (!Number.isFinite(value)) return '';
  return '£' + value.toLocaleString('en-GB');
}

function deskPath(demo) {
  return demo ? '/staff/cockpit/pipeline/demo' : '/staff/cockpit/pipeline';
}

function demoInput(demo) {
  return demo ? '<input type="hidden" name="demo" value="1">' : '';
}

function card(item, demo) {
  const loan = Number.isFinite(item.loan) ? money(item.loan) : (item.loanLabel || '');
  const verified = Number.isFinite(item.feeVerified) ? `Verified fee ${money(item.feeVerified)}` : 'Verified fee blank';
  const assumed = Number.isFinite(item.feeAssumed) ? `Assumed LOR fee ${money(item.feeAssumed)} (2% proc + 3% broker). Not added to the verified fee.` : '';
  const drive = item.driveUrl ? `<p><a class="drive" href="${esc(item.driveUrl)}">Drive folder</a></p>` : '';
  const flags = (item.flags || []).map((flag) => `<span class="flag">${esc(flag)}</span>`).join(' ');
  const history = (item.history || []).map((row) => `<li>${esc(row.source)}: ${esc(row.stage)}${row.note ? ' — ' + esc(row.note) : ''}</li>`).join('');
  const race = item.caseRef ? `<p class="bar"><a class="race" href="/staff/cockpit/pipeline/race/${encodeURIComponent(item.caseRef)}">Current Race Card</a></p>` : '';
  const fact = `<p class="bar"><a href="/staff/cockpit/pipeline/fact-find?card=${encodeURIComponent(item.id)}">Fact find</a></p>`;
  return `<article class="card" draggable="true" data-card="${esc(item.id)}" data-from="${esc(item.stage || '')}" data-source="${esc(item.source || '')}"><h3>${esc(item.name || 'Unnamed')}</h3><p class="meta">${esc(item.caseRef || 'No case ref')} · ${esc(item.owner || 'Owner blank')} · ${esc(item.lender || 'Lender blank')}</p><p>${esc(loan || 'Loan blank')}</p><p>${esc(verified)}</p>${assumed ? `<p>${esc(assumed)}</p>` : ''}<p>${esc(item.nextAction || 'Next action blank')}</p>${item.substatus ? `<p class="meta">${esc(item.substatus)}</p>` : ''}${item.reason ? `<p class="meta">${esc(item.reason)}</p>` : ''}<p>${flags}</p>${drive}${fact}${race}${item.linked && item.linked.length ? `<p class="meta">${item.linked.length} older lead${item.linked.length === 1 ? '' : 's'} linked</p>` : ''}${(item.callNotes || []).map((note) => `<p class="meta">${esc(note.owner)} calls${note.date ? ' ' + esc(note.date) : ''}${note.sourceRow ? ' · ' + esc(note.sourceRow) : ''}. ${esc(note.note)}</p>`).join('')}
<details><summary>Stage history</summary><ul>${history}</ul></details>
<form method="post" action="${deskPath(demo)}">
${demoInput(demo)}
<input type="hidden" name="case" value="${esc(item.caseRef || item.id)}">
<label for="proc-${esc(item.id)}">Proc %</label>
<input id="proc-${esc(item.id)}" name="proc" type="number" min="0" max="20" step="0.1" value="2">
<label for="broker-${esc(item.id)}">Broker %</label>
<input id="broker-${esc(item.id)}" name="broker" type="number" min="0" max="20" step="0.1" value="3">
<label for="lenders-${esc(item.id)}">Lenders</label>
<select id="lenders-${esc(item.id)}" name="lenders" multiple size="4">${lenderChoices(item.lenderOptions).map((name) => `<option${name === BROKA ? ' selected' : ''}>${esc(name)}</option>`).join('')}</select>
<div class="bar">
<button type="submit" name="action" value="lor">Create/Update LOR</button>
<button type="submit" name="action" value="title">Title</button>
<button type="submit" name="action" value="el">Create EL</button>
<button type="submit" name="action" value="send-lor">Send LOR to lenders</button>
</div>
<p class="meta">Send, Title and an e-sign request stop for Byron. Create LOR and Create EL stay inside Posfin.</p>
</form>
${moveForm(item, demo)}
${brokaLaunch(launchModel(item))}
</article>`;
}

const STAGE_OPTIONS = COLUMNS.map((column) => column.id).concat(['parked', 'completed']);

function moveForm(item, demo) {
  const options = STAGE_OPTIONS.map((id) => `<option${id === item.stage ? ' selected' : ''}>${esc(id)}</option>`).join('');
  return `<form method="post" action="${deskPath(demo)}">${demoInput(demo)}<input type="hidden" name="case" value="${esc(item.caseRef || item.id)}"><label for="to-${esc(item.id)}">Move to</label><select id="to-${esc(item.id)}" name="to">${options}</select><label for="by-${esc(item.id)}">Moved by</label><select id="by-${esc(item.id)}" name="moved_by"><option>Byron</option><option>Chris</option><option>Aadi</option><option>Lizzy</option></select><div class="bar"><button type="submit" name="action" value="move">Move</button><button type="submit" name="action" value="route-chris">Route to Chris</button></div></form>`;
}

export function renderPipeline(board, meta) {
  const owner = meta.owner || 'all';
  const demo = !!meta.demo;
  const seats = [{ code: 'all', name: 'All owners', email: '', verified: false }].concat(STAFF_SEATS, [{ code: 'lizzy', name: 'Lizzy', email: '', verified: false }]);
  const owners = seats.map((seat) => {
    const current = seat.code === owner || seat.name === owner ? ' aria-current="page"' : '';
    const email = seat.verified ? ` <span class="meta">${esc(seat.email)}</span>` : '';
    const href = demo
      ? `/staff/cockpit/pipeline/demo?owner=${encodeURIComponent(seat.code)}`
      : `/staff/cockpit/pipeline?owner=${encodeURIComponent(seat.code)}`;
    return `<a href="${href}"${current}>${esc(seat.name)}${email}</a>`;
  }).join('');
  const paint = (item) => card(item, demo);
  const columns = board.columns.map((column) => `<section class="col${column.highlight ? ' money' : ''}" data-stage="${esc(column.id)}"><h2>${esc(column.title)} <span class="meta">${column.cards.length}</span></h2><p class="meta">${esc(column.move)}</p>${column.cards.map(paint).join('') || '<p class="meta">None</p>'}</section>`).join('');
  const parked = `<section class="col" data-stage="parked"><h2>Parked / Declined <span class="meta">${board.parked.length}</span></h2>${board.parked.map(paint).join('') || '<p class="meta">None</p>'}</section>`;
  const done = `<section class="col" data-stage="completed"><h2>Completed <span class="meta">${board.completed.length}</span></h2>${board.completed.map(paint).join('') || '<p class="meta">None</p>'}</section>`;
  const counts = meta.counts ? `<script type="application/json" id="board-counts">${JSON.stringify(meta.counts)}</script>` : '';
  const ownerQuery = owner && owner !== 'all' ? `?owner=${encodeURIComponent(owner)}` : '';
  const switchLink = demo
    ? `<a href="/staff/cockpit/pipeline${ownerQuery}">Live Deal flow</a>`
    : `<a href="/staff/cockpit/pipeline/demo${ownerQuery}">Demo view</a>`;
  const badge = demo ? '<p class="demo-badge">Demo mode · synthetic placeholder data</p>' : '';
  const intro = demo
    ? 'Demo mode. Synthetic placeholder cards for showing the board. Live client rows are not loaded, and nothing here is written to Supabase.'
    : 'Live Supabase data only. Synthetic placeholder cards are not on this board. Leads and register cases are on this board. Drag a card to another column, or use Move to. A saved move records who, when, from and to. A drag overrides an automatic stage. Lead rows are not deleted.';
  const mover = `<label for="board-moved-by">Drag moves are by</label><select id="board-moved-by" name="board_moved_by"><option>Byron</option><option>Chris</option><option>Aadi</option><option>Lizzy</option></select>`;
  const drag = `<form id="drag-move" method="post" action="${deskPath(demo)}">${demoInput(demo)}<input type="hidden" name="action" value="move"><input type="hidden" name="case" value=""><input type="hidden" name="to" value=""><input type="hidden" name="moved_by" value="Byron"></form>`;
  const script = `<script>(function(){var who=document.getElementById('board-moved-by');var form=document.getElementById('drag-move');if(!form)return;document.querySelectorAll('[data-card]').forEach(function(card){card.addEventListener('dragstart',function(event){event.dataTransfer.setData('text/plain',card.getAttribute('data-card')||'');event.dataTransfer.effectAllowed='move';});});document.querySelectorAll('[data-stage]').forEach(function(col){col.addEventListener('dragover',function(event){event.preventDefault();col.classList.add('drop');});col.addEventListener('dragleave',function(){col.classList.remove('drop');});col.addEventListener('drop',function(event){event.preventDefault();col.classList.remove('drop');var id=event.dataTransfer.getData('text/plain');var to=col.getAttribute('data-stage');if(!id||!to)return;form.case.value=id;form.to.value=to;form.moved_by.value=who?who.value:'Byron';form.submit();});});})();</script>`;
  const body = `<header class="top"><div class="wrap"><p class="meta">Staff</p><h1>Deal flow</h1>${badge}<p>${intro}</p></div></header><main class="wrap" data-mode="${demo ? 'demo' : 'live'}" data-kanban="1"><p class="${demo ? 'banner demo' : 'banner'}">${esc(meta.banner)}</p><div class="bar"><a href="/staff/cockpit">Board</a><a href="/staff/cases">Cases</a><a href="/staff/cockpit/broka/scorecard">Scorecard</a><a href="/staff/cockpit/spine/POSFIN-WEB-EYCTQ6">Stage-2 spine</a>${switchLink}${mover}${owners}</div><div class="columns">${columns}${parked}${done}</div>${drag}</main>${script}`;
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>Deal flow — Posfin</title><link href="https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;700&family=Playfair+Display:wght@500&display=swap" rel="stylesheet"><style>${CSS}</style></head><body>${body}${counts}</body></html>`;
}

const FACT_CSS = `
:root{--navy:#1c184f;--teal:#00b5b0;--ink:#1c184f;--line:#e5e1d6;--cream:#faf8f3;--gold:#d59b27}
*{box-sizing:border-box}
body{margin:0;background:var(--cream);color:var(--ink);font:16px/1.5 Georgia,"Times New Roman",serif}
main{max-width:880px;margin:0 auto;padding:28px 20px 48px}
header{display:flex;justify-content:space-between;gap:16px;align-items:end}
h1{font-size:34px;line-height:1.15;margin:8px 0}
.firm{font-size:14px}
.grid{display:grid;grid-template-columns:1.3fr .8fr;gap:16px}
.card{background:#fff;border:1px solid var(--line);border-top:4px solid var(--teal);padding:18px}
.warn{background:#fff3d9;border-left:4px solid var(--gold);padding:12px 14px}
.example-only{margin:0 0 16px;padding:10px 14px;background:#fff3d9;border-left:4px solid var(--gold);color:var(--navy);font-weight:700}
.row{display:flex;justify-content:space-between;gap:12px;border-bottom:1px solid #eee;padding:9px 0}
.row b{text-align:right}
.fill{color:#008f8a}
.empty{color:#8a8498}
ul{list-style:none;padding:0;margin:0}
li{padding:8px 0;border-bottom:1px solid #eee}
li.done{color:#008f8a;text-decoration:line-through}
a{color:#008f8a}
footer{font-size:13px;color:#626071}
@media(max-width:700px){.grid{grid-template-columns:1fr}h1{font-size:28px}}
`;

export function renderFactFind(view, meta = {}) {
  const main = (view.main || []).map((field) => {
    const cls = field.filled ? 'fill' : 'empty';
    const value = field.filled ? `✓ ${field.value}` : '—';
    return `<div class="row"><span>${esc(field.label)}</span><b class="${cls}">${esc(value)}</b></div>`;
  }).join('');
  const pending = (view.main || []).filter((field) => !field.filled).concat((view.open || []).filter((field) => !field.filled));
  const done = (view.main || []).filter((field) => field.filled).concat((view.open || []).filter((field) => field.filled));
  const open = pending.map((field) => `<li>${esc(field.label)}</li>`).join('')
    + done.map((field) => `<li class="done">${esc(field.label)}</li>`).join('');
  const banner = view.isTest ? '<p class="example-only" role="note">Test lead — do not contact</p>' : '';
  const back = meta.demo ? '/staff/cockpit/pipeline/demo' : '/staff/cockpit/pipeline';
  const body = `<main><header><div><div class="firm">Posfin Capital Limited, FCA FRN 913022</div><h1>A short look at the fact find</h1></div><p><a href="${back}">Back to deal flow</a></p></header><p>This shows what is filled in, and what is still open, for ${esc(view.name || 'this case')}${view.reference ? ' · ' + esc(view.reference) : ''}. It is a fact find, not an application and not an offer of finance.</p><p class="warn">YOUR HOME MAY BE REPOSSESSED IF YOU DO NOT KEEP UP REPAYMENTS ON A MORTGAGE OR ANY OTHER DEBT SECURED ON IT.</p>${banner}<div class="grid"><article class="card" aria-live="polite"><h2>Being filled in</h2>${main}</article><article class="card"><h2>Still open</h2><ul>${open}</ul></article></div><footer><p>Posfin Capital Limited is an authorised credit broker and not a lender.</p><p>Posfin Capital Limited, FCA FRN 913022</p><p>YOUR HOME MAY BE REPOSSESSED IF YOU DO NOT KEEP UP REPAYMENTS ON A MORTGAGE OR ANY OTHER DEBT SECURED ON IT.</p></footer></main>`;
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>Fact find — Posfin</title><style>${FACT_CSS}</style></head><body>${body}</body></html>`;
}

export function renderConfirm(text, fields) {
  const demo = fields.demo === '1' || fields.demo === 'true' || fields.demo === true;
  const path = deskPath(demo);
  const hidden = ['case', 'action', 'proc', 'broker'].map((name) => `<input type="hidden" name="${name}" value="${esc(fields[name] || '')}">`).join('');
  const lenders = [].concat(fields.lenders || []).map((name) => `<input type="hidden" name="lenders" value="${esc(name)}">`).join('');
  const badge = demo ? '<p class="demo-badge">Demo mode · synthetic placeholder data</p>' : '';
  const body = `<header class="top"><div class="wrap"><h1>Confirm before anything leaves Posfin</h1>${badge}</div></header><main class="wrap"><article class="col"><p>${esc(text)}</p><form method="post" action="${path}">${demoInput(demo)}${hidden}${lenders}<input type="hidden" name="confirm" value="yes"><button type="submit">Queue for Byron</button></form><p><a href="${path}">Back without queueing</a></p></article></main>`;
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Confirm</title><style>${CSS}</style></head><body>${body}</body></html>`;
}

export function renderPipelineLogin(meta = {}) {
  const demo = !!(meta && meta.demo);
  const path = deskPath(demo);
  const hidden = demoInput(demo);
  const badge = demo ? '<p class="demo-badge">Demo mode · synthetic placeholder data</p>' : '';
  const across = demo
    ? '<p><a href="/staff/cockpit/pipeline">Live Deal flow</a></p>'
    : '<p><a href="/staff/cockpit/pipeline/demo">Demo view</a></p>';
  const body = `<header class="top"><div class="wrap"><h1>Deal flow</h1>${badge}</div></header><main class="wrap"><form method="post" action="${path}">${hidden}<label for="email">Work email</label><input id="email" name="email" type="email" autocomplete="username"><label for="password">Staff password</label><input id="password" name="password" type="password" required minlength="8"><button type="submit">Open the pipeline</button></form><p><a href="/staff/set-password">Forgot password?</a></p>${across}</main>`;
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Deal flow</title><style>${CSS}</style></head><body>${body}</body></html>`;
}
