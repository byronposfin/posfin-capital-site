// Grok Bot usage snapshot for the admin Command Dashboard.
// Figures are hand-maintained. There is no usage API.

import { readGrokUsageFile } from '../api/_grok-usage/load.js';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const DAY = /^(\d{4})-(\d{2})-(\d{2})$/;

function asObject(value) {
  return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
}

function text(value, max = 240) {
  return String(value ?? '').replace(/\u0000/g, '').trim().slice(0, max);
}

function percentNumber(value) {
  const number = Number(value);
  if (!Number.isFinite(number) || number < 0 || number > 100) return null;
  return Math.round(number * 10) / 10;
}

export function percentLabel(value) {
  if (value == null) return '';
  const rounded = Math.round(Number(value) * 10) / 10;
  if (!Number.isFinite(rounded)) return '';
  return `${Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1)}%`;
}

function dayParts(iso) {
  const match = DAY.exec(iso);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const utc = new Date(Date.UTC(year, month - 1, day));
  if (utc.getUTCFullYear() !== year || utc.getUTCMonth() !== month - 1 || utc.getUTCDate() !== day) return null;
  return { iso, weekday: WEEKDAYS[utc.getUTCDay()], day, month };
}

function onDemandLabel(on, note) {
  const state = on ? 'On' : 'Off';
  const extra = text(note, 120);
  return extra ? `${state} (${extra})` : state;
}

export function presentGrokUsage(raw) {
  const source = asObject(raw);
  const plan = asObject(source.plan);
  const used = percentNumber(plan.weekly_limit_used_percent);
  if (used == null) {
    const error = new Error('snapshot');
    error.code = 'snapshot';
    throw error;
  }
  const remaining = percentNumber(plan.remaining_percent);
  const remainingPercent = remaining == null ? Math.round((100 - used) * 10) / 10 : remaining;
  const resetsAt = text(plan.resets_at, 40);
  if (!Number.isFinite(Date.parse(resetsAt))) {
    const error = new Error('snapshot');
    error.code = 'snapshot';
    throw error;
  }
  const trend = asObject(source.trend);
  const days = [];
  for (const row of Array.isArray(trend.days) ? trend.days : []) {
    const item = asObject(row);
    const parts = dayParts(text(item.date, 10));
    const percent = percentNumber(item.percent);
    if (!parts || percent == null) continue;
    days.push({
      date: parts.iso,
      weekday: parts.weekday,
      date_label: `${parts.day} ${MONTHS[parts.month - 1]}`,
      label: `${parts.weekday} ${parts.day} ${MONTHS[parts.month - 1]}`,
      percent,
      percent_label: percentLabel(percent),
      so_far: item.so_far === true,
    });
    if (days.length >= 14) break;
  }
  if (!days.length) {
    const error = new Error('snapshot');
    error.code = 'snapshot';
    throw error;
  }
  const onDemand = plan.on_demand === true;
  return {
    ok: true,
    version: Number.isInteger(source.version) && source.version > 0 ? source.version : 1,
    schema: text(source.schema, 80) || 'posfin.grok-bot-usage.v1',
    updated_at: text(source.updated_at, 40),
    updated_label: text(source.updated_label, 80) || 'Not recorded',
    plan_name: text(plan.name, 40) || 'Ultra',
    used_percent: used,
    used_label: percentLabel(used),
    remaining_percent: remainingPercent,
    remaining_label: percentLabel(remainingPercent),
    resets_at: resetsAt,
    resets_label: text(plan.resets_label, 120),
    on_demand: onDemand,
    on_demand_label: onDemandLabel(onDemand, plan.on_demand_note),
    trend_label: text(trend.label, 80) || '7-day share trend',
    days,
  };
}

export function loadGrokUsage() {
  return presentGrokUsage(readGrokUsageFile());
}

export function adminMaySeeGrokUsage(actor) {
  return actor?.role === 'principal' || actor?.seat === 'byron';
}
