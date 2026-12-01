// Tokenised fact-find link: /f/{name}/{token}. The token is unguessable.
// A wrong name slug does not open the draft.
import { readFields, setPrivate } from '../lib/case-http.js';
import { applyPosted, renderLinkPage, renderMissing } from '../lib/wa-factfind/page.js';
import { hashToken, linkMatches } from '../lib/wa-factfind/links.js';
import { crmConfig, loadByHash, saveConversation, saveLead } from '../lib/wa-factfind/store.js';

export default async function handler(req, res, deps = {}) {
  setPrivate(res);
  const env = deps.env || process.env;
  const slug = String((req.query && req.query.slug) || '');
  const token = String((req.query && req.query.token) || '');
  const cfg = deps.cfg || crmConfig(env, deps.fetcher);
  if (!cfg.service) {
    res.statusCode = 503;
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.end(renderMissing());
    return;
  }
  const loaded = await loadByHash(cfg, hashToken(token));
  const session = loaded.session;
  if (!loaded.ok) {
    res.statusCode = 503;
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.end(renderMissing());
    return;
  }
  if (!session || !linkMatches(session, slug, token)) {
    res.statusCode = 404;
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.end(renderMissing());
    return;
  }
  let state = session.state;
  let saved = false;
  if (req.method === 'POST') {
    const fields = deps.body || await readFields(req);
    state = applyPosted(state.answers, fields);
    const next = { ...session, state: { ...session.state, answers: state } };
    if (cfg.anon) await saveLead(cfg, next);
    if (cfg.service) await saveConversation(cfg, next);
    saved = true;
    state = next.state;
  } else if (req.method !== 'GET') {
    res.statusCode = 405;
    res.end('method');
    return;
  }
  res.statusCode = 200;
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.end(renderLinkPage({ slug: session.slug, token, state, saved }));
}
