import { apiFetch } from "@/lib/api";

/** v1.13 — Calendrier : créneaux réservables par les visiteurs, gérés dans Admin › Calendrier. */
export type CalendarColor = "orange" | "red" | "yellow" | "green" | "blue" | "purple" | "gray";
export type CalendarItem = {
  id: number;
  kind: "slot" | "event";
  startsAt: string;
  endsAt: string;
  title: string;
  note: string;
  color: CalendarColor;
  booking: { name: string; email: string; message: string; bookedAt: string } | null;
  createdAt: string;
};
export type PublicSlot = { id: number; startsAt: string; endsAt: string; title: string };
export type CalendarItemInput = {
  kind: "slot" | "event";
  startsAt: string;
  endsAt: string;
  title: string;
  note: string;
  color: CalendarColor;
};

export const getOpenSlots = () => apiFetch<{ items: PublicSlot[] }>("/api/calendar/slots");
export const bookSlot = (id: number, body: { name: string; email: string; message: string }) =>
  apiFetch<PublicSlot>(`/api/calendar/slots/${id}/book`, { method: "POST", body });

export const listCalendarItems = (from: string, to: string) =>
  apiFetch<{ items: CalendarItem[] }>(`/api/calendar/items?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`);
export const createCalendarItem = (body: CalendarItemInput & { repeatWeeks: number }) =>
  apiFetch<{ items: CalendarItem[] }>("/api/calendar/items", { method: "POST", body });
export const updateCalendarItem = (id: number, body: Partial<CalendarItemInput>) =>
  apiFetch<CalendarItem>(`/api/calendar/items/${id}`, { method: "PATCH", body });
export const releaseCalendarItem = (id: number) =>
  apiFetch<CalendarItem>(`/api/calendar/items/${id}/release`, { method: "POST" });
export const deleteCalendarItem = (id: number) => apiFetch<void>(`/api/calendar/items/${id}`, { method: "DELETE" });

/** Couleurs des calendriers macOS (mode sombre). */
export const CALENDAR_COLORS: Record<CalendarColor, string> = {
  orange: "#ff9f0a",
  red: "#ff453a",
  yellow: "#ffd60a",
  green: "#30d158",
  blue: "#0a84ff",
  purple: "#bf5af2",
  gray: "#98989d",
};
