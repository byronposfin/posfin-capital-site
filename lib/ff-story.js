import { speechButtonHtml } from "./ff-speech.js";
// Conversational purpose and exit. One short question at a time.
// The headline still writes the existing purpose and exit_plan values used for routing.

export const PURPOSE_CHIPS = [
  { label: "Buy a property", value: "Property purchase" },
  { label: "Refinance", value: "Refinance / repay existing lender" },
  { label: "Works or a refurb", value: "Refurbishment / works only" },
  { label: "Business cash", value: "Business / working capital" },
  { label: "Tax or HMRC", value: "HMRC / tax pressure" },
  { label: "Something else", value: "Other / not sure" },
];

export const EXIT_CHIPS = [
  { label: "Sell this property", value: "Sale of the security property (preferred)" },
  { label: "Sell another property", value: "Sale of another property" },
  { label: "Refinance to a mortgage", value: "Refinance to a residential mortgage" },
  { label: "From income or savings", value: "Monthly repayments from income" },
  { label: "Something else", value: "Other" },
];

export const STORY_KEYS = [
  "purpose_headline",
  "purpose_detail",
  "purpose_care",
  "purpose_pain",
  "exit_headline",
  "exit_detail",
];

export const LIZZIE_LINE = "I'm Lizzie, I'll guide you through this.";
export const LIZZIE_PHONE_DISPLAY = "07365 587773";
export const LIZZIE_PHONE_HREF = "tel:+447365587773";
export const LIZZIE_CALL_LINE = "Prefer to talk it through?";
export const LIZZIE_CALL_MINUTES = `Tap to call Lizzy, our assistant, on ${LIZZIE_PHONE_DISPLAY}.`;
export const LIZZIE_CALL_YES = `Call Lizzy now on ${LIZZIE_PHONE_DISPLAY}`;
export const LIZZIE_CALL_NO = "Not now";
export const LIZZIE_IDLE_MS = 50000;

function esc(value) {
  return String(value).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

function chips(list, group) {
  return list.map((chip) => `<button type="button" class="story-chip" data-story-value="${esc(chip.value)}">${esc(chip.label)}</button>`).join("");
}

function question(index, prompt, body, hidden) {
  return `<div class="story-q" data-q="${index}"${hidden ? " hidden" : ""}><p class="story-ask">${esc(prompt)}</p>${body}</div>`;
}

const SPEECH_TAKE_HINT = "Up to 30 seconds per take. Just pause once you've finished and it will load in within about three seconds.";

function spokenAnswer(fieldId, hint) {
  const button = speechButtonHtml(fieldId);
  if (!hint) return button;
  const hintId = `tap-speak-hint-${fieldId}`;
  const tied = button.includes("aria-describedby=") ? button : button.replace("<button ", `<button aria-describedby="${hintId}" `);
  return `<div class="tap-speak-wrap" hidden><div class="tap-speak-row">${tied}<p class="tap-speak-hint" id="${hintId}" hidden>${SPEECH_TAKE_HINT}</p></div></div>`;
}

export function purposeStoryHtml() {
  return `<div class="story" data-story="purpose">${question(0, "What is this money for?", `<div class="story-chips" data-story-group="purpose">${chips(PURPOSE_CHIPS)}</div>${spokenAnswer("purpose_headline")}<input type="text" id="purpose_headline" maxlength="1000" placeholder="Or tell us in a few words" autocomplete="off">`, false)}${question(1, "Tell us a little more.", `${spokenAnswer("purpose_detail", true)}<textarea id="purpose_detail" maxlength="1000" placeholder="The detail, in your words"></textarea>`, true)}${question(2, "Why does this matter to you?", `${spokenAnswer("purpose_care", true)}<textarea id="purpose_care" maxlength="1000" placeholder="What you want this to make possible"></textarea>`, true)}${question(3, "What is the difficult part right now?", `${spokenAnswer("purpose_pain", true)}<textarea id="purpose_pain" maxlength="1000" placeholder="The pressure, or how soon it needs to happen"></textarea>`, true)}<button type="button" class="story-next">Next</button></div><input type="hidden" id="purpose">`;
}

export function exitStoryHtml() {
  return `<div class="story" data-story="exit">${question(0, "How will the loan be repaid?", `<div class="story-chips" data-story-group="exit">${chips(EXIT_CHIPS)}</div>${spokenAnswer("exit_headline")}<input type="text" id="exit_headline" maxlength="1000" placeholder="Or describe the exit in a few words" autocomplete="off">`, false)}</div><input type="hidden" id="exit_plan">`;
}

export const EXIT_NOTE_HTML = `<div class="fr-modal" id="exitNote" hidden><div class="fr-dialog" role="dialog" aria-modal="true" aria-labelledby="exitNoteTitle"><h2 id="exitNoteTitle">Anything else about the exit?</h2><p class="lizzie-call-note">Optional. You can skip this and carry on.</p>${spokenAnswer("exit_detail", true)}<textarea id="exit_detail" maxlength="1000" placeholder="Timing, a buyer, or what still needs to happen"></textarea><div class="lizzie-call-actions"><button type="button" class="btn btn-ghost" id="exitNoteSkip">Skip</button><button type="button" class="btn btn-primary" id="exitNoteContinue">Continue</button></div></div></div>`;

export const LIZZIE_INTRO_HTML = `<aside class="lizzie-intro" aria-label="Lizzie"><img src="/assets/team/lizzie.webp" alt="Lizzie" width="72" height="72"><div><p class="lizzie-hi">${esc(LIZZIE_LINE)}</p><p class="lizzie-sub">A few short questions. Rounded figures are fine.</p><!-- TODO: HeyGen or LiveAvatar video. Give this slot a data-lizzie-video URL to show it. --><div class="lizzie-video" data-lizzie-video="" hidden></div></div></aside>`;

export const LIZZIE_CALL_HTML = `<div class="fr-modal" id="lizzieCall" hidden><div class="fr-dialog" role="dialog" aria-modal="true" aria-labelledby="lizzieCallTitle"><img class="lizzie-call-face" src="/assets/team/lizzie.webp" alt=""><h2 id="lizzieCallTitle">${esc(LIZZIE_CALL_LINE)}</h2><p class="lizzie-call-note">${esc(LIZZIE_CALL_MINUTES)}</p><p class="lizzie-call-number">${esc(LIZZIE_PHONE_DISPLAY)}</p><div class="lizzie-call-actions"><a class="btn lizzie-call-now" id="lizzieCallYes" href="${esc(LIZZIE_PHONE_HREF)}">${esc(LIZZIE_CALL_YES)}</a><button type="button" class="btn btn-ghost" id="lizzieCallNo">${esc(LIZZIE_CALL_NO)}</button></div></div></div>`;

export function applyChip(group, value, label) {
  if (group === "purpose") return { field: "purpose", value, headline: label };
  if (group === "exit") return { field: "exit_plan", value, headline: label };
  return null;
}

export function planFromTypedHeadline(currentPlan, text) {
  const typed = String(text || "").trim();
  if (!typed || currentPlan) return currentPlan || "";
  return "Other";
}

export function exitNoteShouldOpen({ plan, alreadyNoted, headlineFocused } = {}) {
  const value = String(plan || "");
  if (!value || headlineFocused || value === alreadyNoted) return false;
  return true;
}

export function storyFromAnswers(answers) {
  const source = answers || {};
  const nested = source.raw_answers && typeof source.raw_answers === "object" ? source.raw_answers : {};
  const story = {};
  for (const key of STORY_KEYS) {
    const value = String(source[key] || nested[key] || "").trim();
    if (value) story[key] = value;
  }
  return story;
}

export function bindStory(doc) {
  const root = doc || document;
  root.querySelectorAll(".story").forEach((block) => {
    const questions = [...block.querySelectorAll(".story-q")];
    const next = block.querySelector(".story-next");
    let index = 0;
    const show = (n) => {
      index = n;
      questions.forEach((q, i) => { q.hidden = i !== n; });
      if (next) next.hidden = n >= questions.length - 1;
    };
    block.querySelectorAll(".story-chip").forEach((chip) => {
      chip.addEventListener("click", () => {
        const group = chip.closest("[data-story-group]")?.dataset.storyGroup;
        const value = chip.dataset.storyValue || "";
        block.querySelectorAll(".story-chip").forEach((other) => other.classList.toggle("on", other === chip));
        const chosen = applyChip(group, value, chip.textContent.trim());
        if (chosen) {
          const field = root.getElementById(chosen.field);
          const headline = root.getElementById(group === "purpose" ? "purpose_headline" : "exit_headline");
          if (field) field.value = chosen.value;
          if (headline) headline.value = chosen.headline;
          field?.dispatchEvent(new Event("change", { bubbles: true }));
        }
      });
    });
    const headline = block.querySelector("#purpose_headline, #exit_headline");
    headline?.addEventListener("input", () => {
      const text = headline.value.trim();
      if (block.dataset.story === "purpose") {
        const purpose = root.getElementById("purpose");
        if (purpose && !purpose.value && text) {
          purpose.value = "Other / not sure";
          purpose.dispatchEvent(new Event("change", { bubbles: true }));
        }
      }
      if (block.dataset.story === "exit") {
        const exit = root.getElementById("exit_plan");
        const next = planFromTypedHeadline(exit?.value || "", text);
        if (exit && next && next !== exit.value) {
          exit.value = next;
          exit.dispatchEvent(new Event("change", { bubbles: true }));
        }
      }
    });
    next?.addEventListener("click", () => show(Math.min(index + 1, questions.length - 1)));
    show(0);
  });
}

export function mountLizzieVideo(doc) {
  const slot = (doc || document).querySelector(".lizzie-video");
  const url = String(slot?.dataset.lizzieVideo || "").trim();
  if (!slot || !url) return;
  slot.hidden = false;
  slot.innerHTML = `<video controls playsinline src="${esc(url)}"></video>`;
}
