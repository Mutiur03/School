/** Events page helpers (dashboard/src/pages/Admin/Events.tsx): upcoming vs past, validation. */
import type { EventInput, SchoolEvent } from '@/lib/api';
import { dayValue } from '@/features/holidays/model';

export function splitEvents(list: readonly SchoolEvent[], today: string) {
  const upcoming = list.filter((e) => e.date >= today).sort((a, b) => a.date.localeCompare(b.date));
  const past = list.filter((e) => e.date < today).sort((a, b) => b.date.localeCompare(a.date));
  return { upcoming, past };
}

export function validateEvent(i: Pick<EventInput, 'title' | 'date'>) {
  const e: Partial<Record<'title' | 'date', string>> = {};
  if (!i.title.trim()) e.title = 'Title is required';
  if (Number.isNaN(dayValue(i.date))) e.date = 'Enter the date (YYYY-MM-DD)';
  return e;
}

export type EventWhen = 'upcoming' | 'past';

export interface EventFilters {
  /** Matches title or details. */
  q: string;
  location: string;
  /** Empty = both. */
  when: readonly EventWhen[];
}

const has = (hay: string, needle: string) =>
  hay.toLowerCase().includes(needle.trim().toLowerCase());

export function filterEvents(list: readonly SchoolEvent[], f: EventFilters, today: string) {
  return list.filter(
    (e) =>
      (!f.q.trim() || has(e.title, f.q) || has(e.details, f.q)) &&
      (!f.location.trim() || has(e.location, f.location)) &&
      (!f.when.length || f.when.includes(e.date >= today ? 'upcoming' : 'past')),
  );
}

export const eventsFiltered = (f: EventFilters) =>
  f.q.trim() !== '' || f.location.trim() !== '' || f.when.length > 0;

/** One page of a client-side list (the events API returns everything). */
export function pageOf<T>(rows: readonly T[], page: number, limit: number) {
  const totalPages = Math.max(1, Math.ceil(rows.length / limit));
  const p = Math.min(Math.max(1, page), totalPages);
  return { rows: rows.slice((p - 1) * limit, p * limit), page: p, totalPages };
}

export const EVENT_DETAILS_MAX = 100;

/** Events tabs from the redesign: Upcoming (soonest first), Past (newest first), All. */
export type EventTab = 'upcoming' | 'past' | 'all';

/** Search across title, place and details. */
export function searchEvents(list: readonly SchoolEvent[], q: string) {
  const s = q.trim();
  if (!s) return [...list];
  return list.filter((e) => has(e.title, s) || has(e.location, s) || has(e.details, s));
}

/** The rows of one tab, searched. All lists upcoming first, then past. */
export function tabEvents(list: readonly SchoolEvent[], tab: EventTab, q: string, today: string) {
  const { upcoming, past } = splitEvents(list, today);
  const rows = tab === 'upcoming' ? upcoming : tab === 'past' ? past : [...upcoming, ...past];
  return searchEvents(rows, q);
}

/** "1–25 of 41". */
export function rangeLabel(page: number, limit: number, total: number) {
  if (!total) return '0 of 0';
  const from = (page - 1) * limit + 1;
  return `${from.toLocaleString()}–${Math.min(page * limit, total).toLocaleString()} of ${total.toLocaleString()}`;
}

/** Today / Tomorrow / In N days, or null for past events. */
export function whenLabel(date: string, today: string): string | null {
  const n = Math.round((dayValue(date) - dayValue(today)) / 86_400_000);
  if (Number.isNaN(n) || n < 0) return null;
  return n === 0 ? 'Today' : n === 1 ? 'Tomorrow' : `In ${n} days`;
}
