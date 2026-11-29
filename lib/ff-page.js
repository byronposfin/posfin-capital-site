// Page indicator and step-change scroll for the fact find.
// The page count is the length of the step list passed in.

export function pageLabel(index, steps) {
  const list = Array.isArray(steps) ? steps : [];
  const total = list.length || 1;
  const raw = Number(index);
  const i = Math.max(0, Math.min(total - 1, Number.isFinite(raw) ? raw : 0));
  const step = list[i] || {};
  const name = String(step.name || step.t || "").trim();
  const base = `Page ${i + 1} of ${list.length || 1}`;
  return name ? `${base} · ${name}` : base;
}

// "auto" follows the browser default (no smooth animation). "smooth" is the step-change motion.
export function scrollMotion(reducedMotion) {
  return reducedMotion ? "auto" : "smooth";
}

// How far fixed or sticky bars pinned to the top of the viewport extend.
export function topChromeOffset(boxes) {
  let edge = 0;
  for (const box of boxes || []) {
    if (!box || box.hidden) continue;
    if (box.position !== "fixed" && box.position !== "sticky") continue;
    const top = Number(box.top);
    const bottom = Number(box.bottom);
    if (!Number.isFinite(top) || !Number.isFinite(bottom)) continue;
    if (top > 1) continue;
    if (bottom > edge) edge = bottom;
  }
  return edge;
}

// Document scroll position that places the indicator just below that chrome.
export function stepScrollTop({ indicatorTop, scrollY = 0, chrome = 0, gap = 12 } = {}) {
  const top = Number(indicatorTop);
  const y = Number(scrollY);
  const bar = Number(chrome);
  const pad = Number(gap);
  const next = (Number.isFinite(top) ? top : 0) + (Number.isFinite(y) ? y : 0) - (Number.isFinite(bar) ? bar : 0) - (Number.isFinite(pad) ? pad : 0);
  return Math.max(0, Math.round(next));
}
