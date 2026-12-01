// One turn of the conversation, with equity and the call/hot-lead decisions.
// Side effects (CRM, Telegram, WhatsApp send) stay in the API.
import { blankState, receive, suggestedText } from './engine.js';
import { equityFromPreLor, planEffects } from './equity.js';

export function turn(session, input, ctx = {}) {
  const prev = (session && session.state) || blankState();
  const result = receive(prev, input, ctx);
  const equity = equityFromPreLor({ answers: result.state.answers, avm: ctx.avm, epc: ctx.epc });
  const effects = planEffects(prev, result.state, equity);
  const state = {
    ...result.state,
    hotAlerted: prev.hotAlerted === true || effects.hot,
    callTasked: prev.callTasked === true || effects.call,
  };
  return { state, replies: result.replies, suggested: suggestedText(result.replies), effects, equity };
}
