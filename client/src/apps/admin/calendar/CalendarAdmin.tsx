import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type MouseEvent } from "react";
import { ChevronLeft, ChevronRight, Mail, Plus, Trash2, UserRound, X } from "lucide-react";
import {
  CALENDAR_COLORS,
  createCalendarItem,
  deleteCalendarItem,
  listCalendarItems,
  releaseCalendarItem,
  updateCalendarItem,
  type CalendarColor,
  type CalendarItem,
} from "@/api/calendar";
import { Button, Input, SegmentedControl, Select, Textarea, cn } from "@/components/ui";
import { useClock } from "@/hooks/useClock";
import { toApiError } from "@/lib/api";
import { toast } from "@/store/toasts";

const HOUR_PX = 48;
const SNAP_MIN = 30;
const DAY_MS = 86_400_000;
const monthTitle = new Intl.DateTimeFormat("fr-FR", { month: "long", year: "numeric" });
const dayName = new Intl.DateTimeFormat("fr-FR", { weekday: "short" });
const hourFmt = new Intl.DateTimeFormat("fr-FR", { hour: "2-digit", minute: "2-digit" });
const longDay = new Intl.DateTimeFormat("fr-FR", { weekday: "long", day: "numeric", month: "long" });
const bookedFmt = new Intl.DateTimeFormat("fr-FR", { dateStyle: "short", timeStyle: "short" });

const startOfWeek = (d: Date) => {
  const s = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  s.setDate(s.getDate() - ((s.getDay() + 6) % 7));
  return s;
};
const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const sameDay = (a: Date, b: Date) => a.toDateString() === b.toDateString();
const pad = (n: number) => String(n).padStart(2, "0");
const toDateInput = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const toTimeInput = (d: Date) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
const fromInputs = (date: string, time: string) => new Date(`${date}T${time}`);

type Draft = {
  id: number | null;
  kind: "slot" | "event";
  date: string;
  start: string;
  end: string;
  title: string;
  note: string;
  color: CalendarColor;
  repeatWeeks: number;
  booking: CalendarItem["booking"];
};

const draftOf = (item: CalendarItem): Draft => {
  const s = new Date(item.startsAt);
  return {
    id: item.id,
    kind: item.kind,
    date: toDateInput(s),
    start: toTimeInput(s),
    end: toTimeInput(new Date(item.endsAt)),
    title: item.title,
    note: item.note,
    color: item.color,
    repeatWeeks: 0,
    booking: item.booking,
  };
};

const newDraft = (start: Date, minutes = 60): Draft => ({
  id: null,
  kind: "slot",
  date: toDateInput(start),
  start: toTimeInput(start),
  end: toTimeInput(new Date(start.getTime() + minutes * 60_000)),
  title: "",
  note: "",
  color: "orange",
  repeatWeeks: 0,
  booking: null,
});

/** Répartit les éléments qui se chevauchent d'une journée en colonnes (comme Calendrier). */
function lanes(items: CalendarItem[]): Map<number, { lane: number; count: number }> {
  const sorted = [...items].sort((a, b) => a.startsAt.localeCompare(b.startsAt));
  const out = new Map<number, { lane: number; count: number }>();
  let group: CalendarItem[] = [];
  let groupEnd = "";
  let ends: string[] = [];
  const flush = () => {
    for (const it of group) out.get(it.id)!.count = ends.length;
    group = [];
    ends = [];
    groupEnd = "";
  };
  for (const it of sorted) {
    if (group.length && it.startsAt >= groupEnd) flush();
    let lane = ends.findIndex((e) => e <= it.startsAt);
    if (lane === -1) {
      lane = ends.length;
      ends.push(it.endsAt);
    } else ends[lane] = it.endsAt;
    out.set(it.id, { lane, count: 1 });
    group.push(it);
    if (it.endsAt > groupEnd) groupEnd = it.endsAt;
  }
  flush();
  return out;
}

/** Admin › Calendrier (v1.13) : semaine façon Calendrier macOS ; créneaux réservables, rendez-vous, événements privés. */
export function CalendarAdmin() {
  const now = useClock();
  const [week, setWeek] = useState(() => startOfWeek(new Date()));
  const [items, setItems] = useState<CalendarItem[]>([]);
  const [upcoming, setUpcoming] = useState<CalendarItem[]>([]);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [busy, setBusy] = useState(false);
  const scroller = useRef<HTMLDivElement>(null);
  const days = useMemo(() => Array.from({ length: 7 }, (_, i) => addDays(week, i)), [week]);

  const [version, setVersion] = useState(0);
  const load = useCallback(() => setVersion((v) => v + 1), []);

  useEffect(() => {
    let alive = true;
    Promise.all([
      listCalendarItems(week.toISOString(), addDays(week, 7).toISOString()),
      listCalendarItems(new Date().toISOString(), new Date(Date.now() + 120 * DAY_MS).toISOString()),
    ]).then(
      ([range, next]) => {
        if (!alive) return;
        setItems(range.items);
        setUpcoming(next.items.filter((i) => i.booking));
      },
      (err: unknown) => toast.error("Calendrier indisponible", toApiError(err).message),
    );
    return () => {
      alive = false;
    };
  }, [week, version]);

  useLayoutEffect(() => {
    if (scroller.current) scroller.current.scrollTop = 8 * HOUR_PX - 8;
  }, []);

  const byDay = useMemo(
    () =>
      days.map((d) => {
        const list = items.filter((i) => sameDay(new Date(i.startsAt), d));
        return { list, lanes: lanes(list) };
      }),
    [days, items],
  );

  const onGridClick = (day: Date, event: MouseEvent<HTMLDivElement>) => {
    if (event.target !== event.currentTarget) return;
    const y = event.nativeEvent.offsetY;
    const minutes = Math.floor(((y / HOUR_PX) * 60) / SNAP_MIN) * SNAP_MIN;
    setDraft(newDraft(new Date(day.getFullYear(), day.getMonth(), day.getDate(), 0, minutes)));
  };

  const save = async () => {
    if (!draft) return;
    const startsAt = fromInputs(draft.date, draft.start);
    const endsAt = fromInputs(draft.date, draft.end);
    if (Number.isNaN(startsAt.getTime()) || endsAt <= startsAt) {
      toast.error("Horaires invalides", "La fin doit suivre le début.");
      return;
    }
    const body = {
      kind: draft.kind,
      startsAt: startsAt.toISOString(),
      endsAt: endsAt.toISOString(),
      title: draft.title,
      note: draft.note,
      color: draft.color,
    };
    setBusy(true);
    try {
      if (draft.id === null) {
        const { items: created } = await createCalendarItem({ ...body, repeatWeeks: draft.repeatWeeks });
        toast.success(created.length > 1 ? `${created.length} éléments ajoutés` : "Ajouté au calendrier");
      } else {
        await updateCalendarItem(draft.id, body);
        toast.success("Modifications enregistrées");
      }
      setDraft(null);
      load();
    } catch (err) {
      toast.error("Enregistrement impossible", toApiError(err).message);
    } finally {
      setBusy(false);
    }
  };

  const act = async (fn: () => Promise<unknown>, done: string) => {
    setBusy(true);
    try {
      await fn();
      toast.success(done);
      setDraft(null);
      load();
    } catch (err) {
      toast.error("Action impossible", toApiError(err).message);
    } finally {
      setBusy(false);
    }
  };

  const nowTop = (now.getHours() * 60 + now.getMinutes()) * (HOUR_PX / 60);

  return (
    <div className="flex h-full min-h-0 flex-col bg-mac-window text-white" data-testid="admin-section-calendar">
      {/* Barre d'outils : titre du mois, navigation, ajout. */}
      <header className="flex flex-wrap items-center gap-3 border-b border-white/[0.08] px-5 py-3">
        <h1 className="text-[20px] font-bold tracking-tight capitalize">{monthTitle.format(addDays(week, 3))}</h1>
        <div className="ml-auto flex items-center gap-2">
          <Button
            size="sm"
            icon={<Plus size={13} />}
            onClick={() =>
              setDraft(newDraft(new Date(Math.max(Date.now(), week.getTime()) + 3600_000 - (Date.now() % 3600_000))))
            }
            data-testid="calendar-new"
          >
            Nouveau
          </Button>
          <div className="flex items-center rounded-[7px] bg-mac-button shadow-[inset_0_0.5px_0_rgb(255_255_255/0.18)]">
            <button
              type="button"
              aria-label="Semaine précédente"
              onClick={() => setWeek(addDays(week, -7))}
              className="grid h-[26px] w-7 place-items-center text-white/80 hover:text-white"
            >
              <ChevronLeft size={15} />
            </button>
            <button
              type="button"
              onClick={() => setWeek(startOfWeek(new Date()))}
              className="h-[26px] border-x border-white/10 px-2.5 text-[12.5px] text-white/90"
            >
              Aujourd'hui
            </button>
            <button
              type="button"
              aria-label="Semaine suivante"
              onClick={() => setWeek(addDays(week, 7))}
              className="grid h-[26px] w-7 place-items-center text-white/80 hover:text-white"
            >
              <ChevronRight size={15} />
            </button>
          </div>
        </div>
        <div className="flex w-full flex-wrap gap-x-4 gap-y-1 text-[11.5px] text-white/60">
          <span className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-[3px] border border-dashed border-[#ff9f0a] bg-[#ff9f0a]/15" /> Créneau
            libre (visible par les visiteurs)
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-[3px] bg-[#ff9f0a]" /> Rendez-vous réservé
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-[3px] bg-[#98989d]/60" /> Événement privé
          </span>
          <span className="text-white/40">Cliquez dans la grille pour ajouter.</span>
        </div>
      </header>

      <div className="flex min-h-0 flex-1">
        <div ref={scroller} className="relative min-h-0 flex-1 overflow-auto overscroll-contain">
          <div className="min-w-[540px]">
            {/* En-tête des jours, collant. */}
            <div className="sticky top-0 z-[3] grid grid-cols-[52px_repeat(7,minmax(0,1fr))] border-b border-white/[0.08] bg-mac-window/95 backdrop-blur">
              <span />
              {days.map((d) => {
                const today = sameDay(d, now);
                return (
                  <div key={d.toISOString()} className="flex items-center justify-end gap-1.5 px-2 py-2 text-[13px]">
                    <span className={cn("capitalize", today ? "text-[#ff453a]" : "text-white/60")}>
                      {dayName.format(d)}
                    </span>
                    <span
                      className={cn(
                        "grid h-7 min-w-7 place-items-center rounded-full px-1 text-[17px] tabular-nums",
                        today ? "bg-[#ff453a] font-semibold text-[#fff]" : "text-white/85",
                      )}
                    >
                      {d.getDate()}
                    </span>
                  </div>
                );
              })}
            </div>

            <div className="relative grid grid-cols-[52px_repeat(7,minmax(0,1fr))]" style={{ height: 24 * HOUR_PX }}>
              {/* Heures. */}
              <div className="relative">
                {Array.from({ length: 23 }, (_, h) => (
                  <span
                    key={h}
                    className="absolute right-2 -translate-y-1/2 text-[10.5px] text-white/40 tabular-nums"
                    style={{ top: (h + 1) * HOUR_PX }}
                  >
                    {pad(h + 1)}:00
                  </span>
                ))}
              </div>
              {days.map((d, di) => {
                const { list, lanes: laneMap } = byDay[di]!;
                const today = sameDay(d, now);
                return (
                  <div
                    key={d.toISOString()}
                    role="presentation"
                    onClick={(e) => onGridClick(d, e)}
                    className={cn(
                      "relative cursor-cell border-l border-white/[0.07]",
                      (d.getDay() === 0 || d.getDay() === 6) && "bg-white/[0.015]",
                    )}
                    style={{
                      backgroundImage: `repeating-linear-gradient(to bottom, transparent 0, transparent ${HOUR_PX - 1}px, rgb(255 255 255 / 0.07) ${HOUR_PX - 1}px, rgb(255 255 255 / 0.07) ${HOUR_PX}px)`,
                    }}
                  >
                    {list.map((it) => {
                      const s = new Date(it.startsAt);
                      const e = new Date(it.endsAt);
                      const top = (s.getHours() * 60 + s.getMinutes()) * (HOUR_PX / 60);
                      const endMin = sameDay(s, e) ? e.getHours() * 60 + e.getMinutes() : 24 * 60;
                      const height = Math.max(20, endMin * (HOUR_PX / 60) - top - 2);
                      const lane = laneMap.get(it.id) ?? { lane: 0, count: 1 };
                      const hex = CALENDAR_COLORS[it.color] ?? CALENDAR_COLORS.orange;
                      const open = it.kind === "slot" && !it.booking;
                      const selected = draft?.id === it.id;
                      return (
                        <button
                          key={it.id}
                          type="button"
                          onClick={() => setDraft(draftOf(it))}
                          data-testid={`calendar-item-${it.id}`}
                          className={cn(
                            "absolute overflow-hidden rounded-[5px] px-1.5 py-0.5 text-left text-[11px] leading-tight outline-none focus-visible:ring-2 focus-visible:ring-white/70",
                            open && "border border-dashed",
                            it.kind === "event" && "text-white",
                            selected && "ring-2 ring-white/80",
                          )}
                          style={{
                            top: top + 1,
                            height,
                            left: `calc(${(lane.lane / lane.count) * 100}% + 2px)`,
                            width: `calc(${100 / lane.count}% - 4px)`,
                            borderColor: open ? hex : undefined,
                            background: open
                              ? `color-mix(in srgb, ${hex} 14%, transparent)`
                              : it.kind === "slot"
                                ? `color-mix(in srgb, ${hex} 78%, #000)`
                                : `color-mix(in srgb, ${hex} 24%, transparent)`,
                            boxShadow: it.kind === "event" ? `inset 3px 0 0 ${hex}` : undefined,
                            color: open ? hex : it.kind === "slot" ? "#fff" : undefined,
                          }}
                        >
                          <span className="block truncate font-semibold">
                            {it.booking
                              ? it.booking.name
                              : it.title || (it.kind === "slot" ? "Disponible" : "Événement")}
                          </span>
                          {height > 30 && (
                            <span className="block truncate opacity-80 tabular-nums">
                              {hourFmt.format(s)}
                              {it.booking && it.title ? ` · ${it.title}` : ""}
                            </span>
                          )}
                        </button>
                      );
                    })}
                    {today && (
                      <span
                        className="pointer-events-none absolute right-0 left-0 z-[2] h-px bg-[#ff453a]"
                        style={{ top: nowTop }}
                      >
                        <span className="absolute -top-[4px] -left-[4px] h-[9px] w-[9px] rounded-full bg-[#ff453a]" />
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Inspecteur : édition, ou rendez-vous à venir. */}
        <aside className="hidden w-[290px] shrink-0 overflow-y-auto border-l border-white/[0.08] bg-white/[0.025] p-4 md:block">
          {draft ? (
            <Inspector
              draft={draft}
              setDraft={setDraft}
              busy={busy}
              onSave={() => void save()}
              onDelete={() => draft.id !== null && void act(() => deleteCalendarItem(draft.id!), "Supprimé")}
              onRelease={() =>
                draft.id !== null &&
                void act(() => releaseCalendarItem(draft.id!), "Réservation annulée, créneau libéré")
              }
            />
          ) : (
            <Upcoming
              items={upcoming}
              onOpen={(it) => {
                setWeek(startOfWeek(new Date(it.startsAt)));
                setDraft(draftOf(it));
              }}
            />
          )}
        </aside>
      </div>

      {/* Petit écran : inspecteur en feuille. */}
      {draft && (
        <div className="fixed inset-x-0 bottom-0 z-[50] max-h-[75dvh] overflow-y-auto rounded-t-[18px] border-t border-white/10 bg-[#2a2a2c] p-4 shadow-window md:hidden">
          <Inspector
            draft={draft}
            setDraft={setDraft}
            busy={busy}
            onSave={() => void save()}
            onDelete={() => draft.id !== null && void act(() => deleteCalendarItem(draft.id!), "Supprimé")}
            onRelease={() =>
              draft.id !== null && void act(() => releaseCalendarItem(draft.id!), "Réservation annulée, créneau libéré")
            }
          />
        </div>
      )}
    </div>
  );
}

function Upcoming({ items, onOpen }: { items: CalendarItem[]; onOpen: (it: CalendarItem) => void }) {
  return (
    <div>
      <h2 className="mb-2 text-[13px] font-semibold">Rendez-vous à venir</h2>
      {items.length === 0 ? (
        <p className="text-[12px] leading-snug text-white/55">
          Aucun rendez-vous. Ajoutez des créneaux libres : les visiteurs les réservent depuis l'app Calendrier ou le
          widget du bureau.
        </p>
      ) : (
        <ul className="flex flex-col gap-1.5">
          {items.map((it) => (
            <li key={it.id}>
              <button
                type="button"
                onClick={() => onOpen(it)}
                className="w-full rounded-[8px] bg-white/[0.05] px-3 py-2 text-left hover:bg-white/[0.09]"
              >
                <span className="block text-[12.5px] font-semibold">{it.booking!.name}</span>
                <span className="block text-[11.5px] text-white/60 first-letter:uppercase">
                  {longDay.format(new Date(it.startsAt))} · {hourFmt.format(new Date(it.startsAt))}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function Inspector({
  draft,
  setDraft,
  busy,
  onSave,
  onDelete,
  onRelease,
}: {
  draft: Draft;
  setDraft: (d: Draft | null) => void;
  busy: boolean;
  onSave: () => void;
  onDelete: () => void;
  onRelease: () => void;
}) {
  const set = (patch: Partial<Draft>) => setDraft({ ...draft, ...patch });
  const label = "mb-1 block text-[11.5px] font-medium text-white/60";
  return (
    <div className="flex flex-col gap-3" data-testid="calendar-inspector">
      <div className="flex items-center justify-between">
        <h2 className="text-[14px] font-semibold">
          {draft.id === null ? "Nouvel élément" : draft.booking ? "Rendez-vous" : "Modifier"}
        </h2>
        <button
          type="button"
          aria-label="Fermer"
          onClick={() => setDraft(null)}
          className="grid h-6 w-6 place-items-center rounded-full bg-white/10 hover:bg-white/20"
        >
          <X size={13} />
        </button>
      </div>

      {draft.booking && (
        <div className="rounded-[10px] bg-[#ff9f0a]/12 p-3 text-[12.5px]">
          <p className="flex items-center gap-1.5 font-semibold">
            <UserRound size={13} /> {draft.booking.name}
          </p>
          <a
            href={`mailto:${draft.booking.email}`}
            className="mt-1 flex items-center gap-1.5 text-mac-accent hover:underline"
          >
            <Mail size={12} /> {draft.booking.email}
          </a>
          {draft.booking.message && <p className="mt-2 whitespace-pre-wrap text-white/80">{draft.booking.message}</p>}
          <p className="mt-2 text-[11px] text-white/50">
            Réservé le {bookedFmt.format(new Date(draft.booking.bookedAt))}
          </p>
          <Button size="sm" variant="ghost" className="mt-2 -ml-2" disabled={busy} onClick={onRelease}>
            Annuler la réservation
          </Button>
        </div>
      )}

      <SegmentedControl
        label="Type"
        value={draft.kind}
        onChange={(kind) => set({ kind })}
        options={[
          { value: "slot", label: "Créneau" },
          { value: "event", label: "Événement" },
        ]}
      />
      <p className="-mt-1 text-[11px] text-white/45">
        {draft.kind === "slot"
          ? "Réservable par les visiteurs (app Calendrier)."
          : "Privé : jamais montré aux visiteurs."}
      </p>

      <label>
        <span className={label}>Titre</span>
        <Input
          value={draft.title}
          maxLength={120}
          placeholder={draft.kind === "slot" ? "Appel découverte" : "Événement"}
          onChange={(e) => set({ title: e.target.value })}
        />
      </label>
      <label>
        <span className={label}>Date</span>
        <Input type="date" value={draft.date} onChange={(e) => set({ date: e.target.value })} />
      </label>
      <div className="grid grid-cols-2 gap-2">
        <label>
          <span className={label}>Début</span>
          <Input type="time" step={300} value={draft.start} onChange={(e) => set({ start: e.target.value })} />
        </label>
        <label>
          <span className={label}>Fin</span>
          <Input type="time" step={300} value={draft.end} onChange={(e) => set({ end: e.target.value })} />
        </label>
      </div>
      {draft.id === null && (
        <label>
          <span className={label}>Répéter</span>
          <Select value={draft.repeatWeeks} onChange={(e) => set({ repeatWeeks: Number(e.target.value) })}>
            <option value={0}>Jamais</option>
            {[1, 2, 3, 4, 6, 8, 12].map((n) => (
              <option key={n} value={n}>
                Chaque semaine, {n} fois de plus
              </option>
            ))}
          </Select>
        </label>
      )}
      <div>
        <span className={label}>Couleur</span>
        <div className="flex gap-2">
          {(Object.keys(CALENDAR_COLORS) as CalendarColor[]).map((c) => (
            <button
              key={c}
              type="button"
              aria-label={c}
              aria-pressed={draft.color === c}
              onClick={() => set({ color: c })}
              className={cn(
                "h-5 w-5 rounded-full",
                draft.color === c && "ring-2 ring-white ring-offset-2 ring-offset-[#2a2a2c]",
              )}
              style={{ background: CALENDAR_COLORS[c] }}
            />
          ))}
        </div>
      </div>
      <label>
        <span className={label}>Note (privée)</span>
        <Textarea value={draft.note} maxLength={2000} rows={3} onChange={(e) => set({ note: e.target.value })} />
      </label>

      <div className="flex items-center gap-2 pt-1">
        {draft.id !== null && (
          <Button
            size="sm"
            variant="ghost"
            icon={<Trash2 size={13} />}
            disabled={busy}
            onClick={onDelete}
            aria-label="Supprimer"
          >
            Supprimer
          </Button>
        )}
        <Button
          size="sm"
          variant="primary"
          className="ml-auto"
          loading={busy}
          onClick={onSave}
          data-testid="calendar-save"
        >
          {draft.id === null ? "Ajouter" : "Enregistrer"}
        </Button>
      </div>
    </div>
  );
}
