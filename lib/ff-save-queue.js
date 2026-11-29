// A resume code in the address bar is removed before the Meta pixel loads.
// Use it for that load, and again on refresh. A later visit, such as /apply?lane=land, starts fresh.
export function resumeTokenForLoad({ query = "", handedOff = "", stored = "", navigation = "navigate" } = {}) {
  if (query) return { token: String(query), clearStored: false };
  if (handedOff) return { token: String(handedOff), clearStored: false };
  if (navigation === "reload" && stored) return { token: String(stored), clearStored: false };
  return { token: "", clearStored: !!stored };
}

// Opening a draft on step 3 must leave steps 1 and 2 underneath, so Back
// moves one step at a time instead of jumping to the start.
export function stepHistoryOps(marked, next) {
  const target = Math.max(0, Math.min(4, Number.isFinite(next) ? next : 0));
  if (marked === target) return [];
  if (!Number.isInteger(marked)) return [{ method: "replace", step: target }];
  if (target <= marked) return [{ method: "replace", step: target }];
  const ops = [];
  for (let s = marked + 1; s <= target; s++) ops.push({ method: "push", step: s });
  return ops;
}

// Continue must not be dropped while a save is already running.
export function createSingleFlight(perform) {
  let tail = Promise.resolve();
  return function run(arg) {
    const result = tail.then(() => perform(arg));
    tail = result.then(() => undefined, () => undefined);
    return result;
  };
}
