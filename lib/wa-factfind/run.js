// Applies one conversational turn and writes the CRM. It does not send WhatsApp.
import { publicSiteOrigin } from '../fr-factfind.js';
import { requestCall } from './call.js';
import { turn } from './flow.js';
import { alertByron, hotTask } from './hot-lead.js';
import { factfindUrl } from './links.js';
import { ensureCase, ensureTask, saveConversation, saveLead } from './store.js';

export function runTurn(session, input, { cfg, env = process.env, origin, fetcher = fetch } = {}) {
  const base = origin || publicSiteOrigin(env);
  const result = turn(session, input, {
    demoUrl: `${base}/fact-find-demo`,
    linkFor: (name) => (session.token ? factfindUrl(base, name, session.token) : ''),
    avm: input && input.avm,
    epc: input && input.epc,
  });
  return applyTurn({ cfg, env, fetcher, session, input, result });
}

async function applyTurn({ cfg, env, fetcher, session, input, result }) {
  let next = {
    ...session,
    state: result.state,
    suggested: result.suggested,
    messageIds: input && input.id ? [...(session.messageIds || []), input.id].slice(-200) : (session.messageIds || []),
  };
  if (cfg && cfg.anon) {
    const lead = await saveLead(cfg, next);
    if (lead && lead.session) next = { ...next, ...lead.session, state: result.state, token: session.token, suggested: result.suggested };
  }
  if (cfg && cfg.service) {
    const saved = await saveConversation(cfg, next);
    if (!saved.ok) return { ok: false, error: saved.error || 'crm_failed', result, session: next };
    if (saved.session) next = { ...saved.session, token: session.token || saved.session.token, state: result.state, suggested: result.suggested };
    const cased = await ensureCase(cfg, next);
    if (cased && cased.session) next = { ...next, ...cased.session, state: result.state, token: session.token || next.token };
    if (result.effects.call) {
      const call = await requestCall({ env, fetcher, session: next });
      await ensureTask(cfg, next, { ...call.task, source_ref: `wa-callback:${next.id || next.waId}` });
    }
    if (result.effects.hot) {
      await ensureTask(cfg, next, { ...hotTask(next, result.equity), source_ref: `wa-hot:${next.id || next.waId}` });
      await alertByron({ env, fetcher, reference: next.reference, phone: next.state?.answers?.phone });
    }
    if (next.caseId) await saveConversation(cfg, next);
  }
  return { ok: true, result, session: next };
}
