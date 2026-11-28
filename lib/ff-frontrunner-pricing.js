// PLACEHOLDER_PENDING_NHF_FIGURES
// Notting Hill Finance has not confirmed the pricing function. Until those
// figures arrive, the starting figure is projected with the worked example:
// £95,000 becomes £135,000 (premium £40,000). The 12% broker fee is included
// in that projection. Never show the fee, a percentage, or a period to the client.

export const PLACEHOLDER_PENDING_NHF_FIGURES = true;
const PROJECTED_PER_STARTING = 135 / 95;

export function projectFrontRunner(startingFigure) {
  if (!Number.isFinite(startingFigure) || startingFigure < 0) return null;
  const projected = Math.round(startingFigure * PROJECTED_PER_STARTING);
  return { startingFigure, projected, premium: projected - startingFigure };
}

export function startingFigure(netAmount, redemptions) {
  if (!Number.isFinite(netAmount) || !Number.isFinite(redemptions)) return null;
  if (netAmount < 0 || redemptions < 0) return null;
  return netAmount + redemptions;
}

export function adjustedLoan(netAsk, premium) {
  if (!Number.isFinite(netAsk) || !Number.isFinite(premium)) return null;
  return netAsk + premium;
}
