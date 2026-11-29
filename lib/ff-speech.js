// Browser speech-to-text for free-text answers. Hidden where SpeechRecognition is absent.
export const SPEECH_LANG = "en-GB";
export const SPEECH_LABEL = "Tap to speak";
export const SPEECH_LISTENING = "Listening… tap to stop";
export const SPEECH_TAKE_HINT = "Up to 30 seconds per take. Just pause once you've finished and it will load in within about three seconds.";

export function speechButtonHtml(fieldId, options = {}) {
  const hint = options.hint === true;
  const hintId = `tap-speak-hint-${fieldId}`;
  const described = hint ? ` aria-describedby="${hintId}"` : "";
  const button = `<button type="button" class="tap-speak" data-tap-speak data-tap-for="${fieldId}" hidden aria-pressed="false"${described}><span class="tap-speak-dot" aria-hidden="true"></span><span data-tap-label>${SPEECH_LABEL}</span></button>`;
  if (!hint) return button;
  return `<div class="tap-speak-wrap" hidden><div class="tap-speak-row">${button}<p class="tap-speak-hint" id="${hintId}" hidden>${SPEECH_TAKE_HINT}</p></div></div>`;
}

export function speechRecognitionCtor(win) {
  if (!win) return null;
  return win.SpeechRecognition || win.webkitSpeechRecognition || null;
}

function appendTranscript(field, text) {
  const chunk = String(text || "").replace(/\s+/g, " ").trim();
  if (!chunk || !field) return;
  const start = String(field.value || "");
  const spacer = start && !/\s$/.test(start) ? " " : "";
  const next = start + spacer + chunk;
  const max = Number(field.maxLength);
  field.value = Number.isFinite(max) && max > 0 ? next.slice(0, max) : next;
  field.dispatchEvent(new Event("input", { bubbles: true }));
}

export function bindSpeech(doc, win) {
  const root = doc || (typeof document === "undefined" ? null : document);
  const host = win || (typeof window === "undefined" ? null : window);
  const Ctor = speechRecognitionCtor(host);
  const buttons = root ? [...root.querySelectorAll("[data-tap-speak]")] : [];
  if (!Ctor) return { supported: false, bound: 0 };
  let active = null;
  const stopActive = () => {
    if (!active) return;
    const current = active;
    active = null;
    try { current.recognition.stop(); } catch (e) {}
    current.button.classList.remove("is-listening");
    current.button.setAttribute("aria-pressed", "false");
    const label = current.button.querySelector("[data-tap-label]");
    if (label) label.textContent = SPEECH_LABEL;
  };
  for (const button of buttons) {
    const field = root.getElementById(button.dataset.tapFor || "");
    if (!field) continue;
    button.hidden = false;
    const wrap = typeof button.closest === "function" ? button.closest(".tap-speak-wrap") : null;
    if (wrap) {
      wrap.hidden = false;
      const hint = wrap.querySelector(".tap-speak-hint");
      if (hint) hint.hidden = false;
    }
    const recognition = new Ctor();
    recognition.lang = SPEECH_LANG;
    recognition.continuous = true;
    recognition.interimResults = false;
    recognition.onresult = (event) => {
      let said = "";
      for (let i = event.resultIndex; i < event.results.length; i += 1) {
        if (event.results[i].isFinal) said += event.results[i][0].transcript;
      }
      appendTranscript(field, said);
    };
    recognition.onend = () => {
      if (active && active.button === button) stopActive();
    };
    recognition.onerror = () => stopActive();
    button.addEventListener("click", () => {
      if (active && active.button === button) {
        stopActive();
        return;
      }
      stopActive();
      active = { button, recognition };
      button.classList.add("is-listening");
      button.setAttribute("aria-pressed", "true");
      const label = button.querySelector("[data-tap-label]");
      if (label) label.textContent = SPEECH_LISTENING;
      try { recognition.start(); }
      catch (e) { stopActive(); }
    });
  }
  return { supported: true, bound: buttons.filter((button) => root.getElementById(button.dataset.tapFor || "")).length };
}
