import { COLUMNS, columnWriters } from './ops-board.js';

const CSS = `
:root{--navy:#1C184F;--ink:#13113A;--paper:#F6F4EF;--line:#E4DFD4;--teal:#0E7C78;--urgent:#9F1239;--urgent-bg:#FDECEC}
*{box-sizing:border-box}
body{margin:0;font-family:"DM Sans",-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;background:var(--paper);color:var(--ink);font-size:16px}
a{color:var(--teal)}
header.top{background:linear-gradient(180deg,#1C184F,#13113A);color:#fff;padding:16px}
header.top h1{font-family:"Playfair Display",Georgia,serif;font-weight:500;font-size:32px;margin:8px 0}
.wrap{padding:12px 14px 40px}
.bar{display:flex;flex-wrap:wrap;gap:8px;margin:12px 0}
.bar a,button,.bar button{min-height:44px;border-radius:999px;padding:8px 14px;border:1px solid var(--line);background:#fff;color:var(--navy);text-decoration:none;font-weight:700}
button.primary{background:var(--navy);color:#fff;border-color:var(--navy)}
button.ghost{background:#fff}
.banner{background:#FFF6DF;border:1px solid #E2C98A;border-radius:14px;padding:12px;font-weight:700}
.meta{color:#5C5670;font-size:14px}
.pill{display:inline-block;margin-left:6px;padding:2px 8px;border-radius:999px;font-size:11px;font-weight:700;letter-spacing:.04em;background:#E7E2D8;color:var(--navy);vertical-align:middle}
.pill.urgent{background:var(--urgent);color:#fff}
.pill.stale{background:#FFF6DF;color:#8A5A00}
.pill.flag{background:var(--urgent-bg);color:var(--urgent)}
.board{display:flex;gap:12px;align-items:flex-start;overflow-x:auto;padding-bottom:24px}
.col{flex:0 0 270px;background:#EFEBE3;border-radius:14px;padding:10px;min-height:60vh}
.col.unstaged{background:#F3EFE8;outline:1px dashed #C8BFAE}
.col h2{font-size:15px;margin:0 0 4px;padding-bottom:6px;border-bottom:3px solid var(--teal)}
.col.drop{outline:2px solid var(--teal)}
.card{background:#fff;border-radius:12px;padding:10px 12px;margin:8px 0;border-top:3px solid var(--teal);box-shadow:0 1px 0 rgba(19,17,58,.04)}
.card.urgent{border-top-color:var(--urgent)}
.card h3{margin:0 0 4px;font-size:16px}
.card p{margin:4px 0}
.card select{width:100%;min-height:40px;margin-top:6px}
.rows{display:flex;flex-direction:column;gap:10px}
.row{background:#fff;border-radius:14px;padding:12px 14px;border-top:3px solid var(--teal)}
.row.urgent{border-top-color:var(--urgent)}
.row-main{display:grid;grid-template-columns:minmax(0,1.3fr) minmax(0,.7fr) minmax(0,1fr);gap:8px 16px;align-items:center}
.row h2{margin:0;font-size:17px}
.row .next{font-weight:700}
.actions{display:flex;flex-wrap:wrap;gap:8px;margin-top:10px;align-items:center}
.actions input[type=date]{min-height:44px;border:1px solid var(--line);border-radius:999px;padding:8px 12px}
.login{max-width:420px;background:#fff;border-radius:16px;padding:16px}
.login label{display:block;font-weight:700;margin-top:10px}
.login input{width:100%;min-height:48px;margin-top:4px}
@media(max-width:720px){
  header.top h1{font-size:28px}
  .row-main{grid-template-columns:1fr}
  .actions button,.actions a{flex:1 1 140px;text-align:center}
}
`;

function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
}

function page(title, body, { phone = false } = {}) {
  const manifest = phone
    ? '<link rel="manifest" href="/staff/cockpit/manifest.webmanifest"><link rel="apple-touch-icon" href="/staff/cockpit/icon-192.png"><meta name="theme-color" content="#1C184F"><meta name="apple-mobile-web-app-capable" content="yes"><meta name="mobile-web-app-capable" content="yes"><meta name="apple-mobile-web-app-title" content="Posfin tasks">'
    : '';
  const script = phone
    ? `<script>
if('serviceWorker' in navigator){navigator.serviceWorker.register('/staff/cockpit/sw.js',{scope:'/staff/cockpit/'}).catch(function(){})}
setInterval(function(){
  if(document.querySelector('input:focus, select:focus, button:focus')) return;
  fetch('/staff/cockpit/tasks?format=json',{headers:{accept:'application/json'},cache:'no-store'}).then(function(r){return r.ok?r.json():null}).then(function(data){
    if(data && typeof data.mark==='string' && data.mark!==document.body.dataset.mark) location.reload();
  }).catch(function(){});
},20000);
</script>`
    : '';
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${esc(title)}</title><link href="https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;700&family=Playfair+Display:wght@500&display=swap" rel="stylesheet">${manifest}<style>${CSS}</style></head><body ${phone ? `data-mark=""` : ''}>${body}${script}</body></html>`;
}

function pills(card) {
  const bits = [];
  if (card.urgent) bits.push('<span class="pill urgent">Urgent</span>');
  if (card.priority && !card.urgent) bits.push('<span class="pill">P1</span>');
  if (card.byron) bits.push('<span class="pill urgent">Byron</span>');
  if (card.stale) bits.push('<span class="pill stale">Stale</span>');
  if (card.overdue) bits.push('<span class="pill stale">Overdue</span>');
  if (card.flagged) bits.push('<span class="pill flag">Flagged</span>');
  if (card.blocked) bits.push(`<span class="pill flag">${esc(card.blocked)}</span>`);
  return bits.join('');
}

function when(value) {
  if (!value) return 'no date';
  const time = new Date(value).getTime();
  if (!Number.isFinite(time)) return 'no date';
  const day = new Date().toDateString() === new Date(value).toDateString();
  if (time < Date.now()) return 'now';
  return day ? 'today' : new Date(value).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
}

const NOTICES = {
  saved: 'Saved.',
  refused: 'That change was not saved. A principal seat can move a stage and update a task.',
  unsupported: 'That column is not a value this record is allowed to store. Nothing was written.',
  date: 'Choose a future date. Nothing was written.',
  missing: 'That row is no longer on the list. Nothing was written.',
  not_written: 'The database did not keep that change. Nothing else was edited.',
};

export function noticeText(code) {
  return NOTICES[code] || '';
}

function nav(current) {
  const board = current === 'board' ? ' aria-current="page"' : '';
  const tasks = current === 'tasks' ? ' aria-current="page"' : '';
  return `<div class="bar"><a href="/staff/cockpit">Cockpit</a><a href="/staff/cockpit/board"${board}>Stage board</a><a href="/staff/cockpit/tasks"${tasks}>Tasks</a><a href="/staff/cockpit/pipeline">Deal flow</a><form method="post" action="/staff/cockpit/${current === 'tasks' ? 'tasks' : 'board'}"><input type="hidden" name="action" value="logout"><button class="ghost" type="submit">Log out</button></form></div>`;
}

function moveSelect(card) {
  const options = [{ id: card.column, title: 'Stay' }].concat(COLUMNS.filter((column) => columnWriters(column.id).includes(card.source)));
  const seen = new Set();
  const html = options.filter((column) => {
    if (seen.has(column.id)) return false;
    seen.add(column.id);
    return true;
  }).map((column) => `<option value="${esc(column.id)}"${column.id === card.column ? ' selected' : ''}>${esc(column.id === card.column ? 'Stay in this column' : column.title)}</option>`).join('');
  return `<form method="post" action="/staff/cockpit/board"><input type="hidden" name="action" value="move"><input type="hidden" name="card" value="${esc(card.id)}"><label class="meta" for="to-${esc(card.id)}">Move</label><select id="to-${esc(card.id)}" name="to" onchange="this.form.submit()">${html}</select></form>`;
}

function card(item, canWrite) {
  const loan = item.loan ? `<p>${esc(item.loan)}</p>` : '';
  const next = item.nextAction ? `<p class="next">▶ Next action · ${esc(when(item.taskDue))} <span class="meta">${esc(item.nextAction)}</span></p>` : '<p class="meta">No next action on the record</p>';
  const stage = item.rawStage ? `<p class="meta">Stored stage: ${esc(item.rawStage)}</p>` : '<p class="meta">Stored stage is blank</p>';
  return `<article class="card${item.urgent ? ' urgent' : ''}" id="card-${esc(item.id)}" data-card="${esc(item.id)}" data-kind="${esc(item.source)}" data-column="${esc(item.column)}" draggable="${canWrite ? 'true' : 'false'}"><h3>${esc(item.title)}${pills(item)}</h3><p class="meta">${esc(item.ref || item.source)} · ${esc(item.owner || 'Owner blank')}</p>${loan}${stage}${next}${canWrite ? moveSelect(item) : ''}</article>`;
}

function column(col, canWrite) {
  const writers = columnWriters(col.id).join(' ');
  const cards = col.cards.map((item) => card(item, canWrite)).join('') || '<p class="meta">None</p>';
  return `<section class="col${col.id === 'unstaged' ? ' unstaged' : ''}" data-column="${esc(col.id)}" data-writable="${esc(writers)}"><h2>${esc(col.title)} <span class="meta">${col.cards.length}</span></h2><p class="meta">${esc(col.stores)}</p>${cards}</section>`;
}

export function renderLogin(nextPath, message = '') {
  const note = message ? `<p class="banner">${esc(message)}</p>` : '';
  const body = `<header class="top"><div class="wrap"><p class="meta">Staff</p><h1>Stage board</h1></div></header><main class="wrap">${note}<form class="login" method="post" action="${esc(nextPath)}"><label for="email">Work email</label><input id="email" name="email" type="email" autocomplete="username"><label for="password">Staff password</label><input id="password" name="password" type="password" autocomplete="current-password" required minlength="8"><p class="bar"><button class="primary" type="submit">Open the board</button></p></form><p><a href="/staff/set-password">Forgot password?</a></p></main>`;
  return page('Staff board — Posfin', body);
}

export function renderBoard(model) {
  const board = model.board || { columns: [], unstaged: { id: 'unstaged', title: 'Unstaged', stores: '', cards: [] } };
  const columns = board.columns.map((col) => column(col, model.canWrite)).join('');
  const unstaged = column(board.unstaged || { id: 'unstaged', title: 'Unstaged', stores: '', cards: [] }, model.canWrite);
  const banner = model.banner ? `<p class="banner">${esc(model.banner)}</p>` : '';
  const drag = model.canWrite ? `<form id="drag-move" method="post" action="/staff/cockpit/board" hidden><input name="action" value="move"><input name="card"><input name="to"></form><script>
document.querySelectorAll('[data-card]').forEach(function(card){
  card.addEventListener('dragstart',function(event){event.dataTransfer.setData('text/plain',card.dataset.card);});
});
var form=document.getElementById('drag-move');
document.querySelectorAll('[data-column]').forEach(function(col){
  col.addEventListener('dragover',function(event){event.preventDefault();col.classList.add('drop');});
  col.addEventListener('dragleave',function(){col.classList.remove('drop');});
  col.addEventListener('drop',function(event){
    event.preventDefault();col.classList.remove('drop');
    var id=event.dataTransfer.getData('text/plain');
    var card=document.querySelector('[data-card="'+id.replace(/"/g,'')+'"]');
    var kind=card&&card.dataset.kind;
    var allowed=(col.dataset.writable||'').split(' ').filter(Boolean);
    if(!kind||allowed.indexOf(kind)<0){return;}
    form.card.value=id;form.to.value=col.dataset.column;form.submit();
  });
});
</script>` : '';
  const body = `<header class="top"><div class="wrap"><p class="meta">Staff</p><h1>Stage board</h1><p>Live cases and leads. Urgent cards sit at the top of a column. A blank or unrecognised stage stays in Unstaged.</p></div></header><main class="wrap">${banner}${nav('board')}<div class="board">${columns}${unstaged}</div>${drag}</main>`;
  return page('Stage board — Posfin', body);
}

function taskRow(task, canWrite, tomorrow) {
  const stage = task.stageTitle ? `<p class="meta">${esc(task.stageTitle)}</p>` : '<p class="meta">No case stage</p>';
  const open = task.href ? `<a href="${esc(task.href)}">Open the case</a>` : '';
  const controls = canWrite
    ? `<form class="actions" method="post" action="/staff/cockpit/tasks" data-tomorrow="${esc(tomorrow)}"><input type="hidden" name="task" value="${esc(task.id)}"><button class="primary" type="submit" name="action" value="done">Mark done</button><button type="submit" name="action" value="snooze" onclick="if(this.form.dataset.tomorrow)this.form.due.value=this.form.dataset.tomorrow">Tomorrow</button><label class="meta">Snooze <input type="date" name="due"></label><button type="submit" name="action" value="snooze">Reschedule</button>${open}</form>`
    : `<p class="actions">${open}</p>`;
  return `<article class="row${task.urgent || task.byron ? ' urgent' : ''}" id="task-${esc(task.id)}"><div class="row-main"><h2>${esc(task.title)}${pills(task)}</h2><div>${stage}<p class="meta">${esc(task.owner || 'Unassigned')} · ${esc(task.kind || task.source)}</p></div><p class="next">▶ Next action · ${esc(when(task.dueAt))}${task.detail ? ' · ' + esc(task.detail) : ''}</p></div>${controls}</article>`;
}

export function renderTasks(model) {
  const tasks = model.tasks || [];
  const tomorrow = model.tomorrow || '';
  const rows = tasks.map((task) => taskRow(task, model.canWrite, tomorrow)).join('') || '<p class="meta">No outstanding tasks.</p>';
  const banner = model.banner ? `<p class="banner">${esc(model.banner)}</p>` : '';
  const install = '<p class="meta">On a phone, use the browser menu and choose Add to Home Screen. This page refreshes itself while it is open.</p>';
  const body = `<header class="top"><div class="wrap"><p class="meta">Staff</p><h1>Outstanding tasks</h1><p>${tasks.length} open. Urgent first.</p></div></header><main class="wrap">${banner}${nav('tasks')}${install}<div class="rows">${rows}</div></main>`;
  const html = page('Tasks — Posfin', body, { phone: true });
  return html.replace('data-mark=""', `data-mark="${esc(model.mark || '')}"`);
}

export function taskJson(model) {
  return {
    mark: model.mark || '',
    count: (model.tasks || []).length,
    tasks: (model.tasks || []).map((task) => ({
      id: task.id,
      title: task.title,
      dueAt: task.dueAt,
      urgent: !!task.urgent,
      status: task.status,
    })),
  };
}
