import { useEffect, useMemo, useState, type FormEvent } from "react";
import { CalendarCheck2, ChevronLeft, ChevronRight, Clock3 } from "lucide-react";
import { bookSlot, getOpenSlots, type PublicSlot } from "@/api/calendar";
import { Button, Field, Input, LoadingState, Textarea, cn } from "@/components/ui";
import { toApiError } from "@/lib/api";
import { AppScroll } from "../shared/AppScroll";

const dayKey = (d: Date) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
const sameDay = (a: Date, b: Date) => dayKey(a) === dayKey(b);
const monthTitle = new Intl.DateTimeFormat("fr-FR", { month: "long", year: "numeric" });
const longDay = new Intl.DateTimeFormat("fr-FR", { weekday: "long", day: "numeric", month: "long" });
const hour = new Intl.DateTimeFormat("fr-FR", { hour: "2-digit", minute: "2-digit" });
const WEEKDAYS = ["L", "M", "M", "J", "V", "S", "D"];

/** Jours affichés du mois (semaines complètes, lundi en premier). */
function monthGrid(month: Date): Date[] {
  const first = new Date(month.getFullYear(), month.getMonth(), 1);
  const start = new Date(first);
  start.setDate(1 - ((first.getDay() + 6) % 7));
  return Array.from({ length: 42 }, (_, i) => new Date(start.getFullYear(), start.getMonth(), start.getDate() + i));
}

/** Mini-calendrier mensuel façon Calendrier macOS : aujourd'hui en rouge, point orange = créneaux libres. */
function MiniMonth({
  month,
  onMonth,
  selected,
  onSelect,
  busyDays,
}: {
  month: Date;
  onMonth: (d: Date) => void;
  selected: Date;
  onSelect: (d: Date) => void;
  busyDays: Set<string>;
}) {
  const today = new Date();
  const days = monthGrid(month);
  const shift = (n: number) => onMonth(new Date(month.getFullYear(), month.getMonth() + n, 1));
  return (
    <div className="select-none">
      <div className="mb-2 flex items-center justify-between px-1">
        <span className="text-[14px] font-semibold capitalize">{monthTitle.format(month)}</span>
        <span className="flex gap-0.5">
          <button
            type="button"
            aria-label="Mois précédent"
            onClick={() => shift(-1)}
            className="grid h-6 w-6 place-items-center rounded-md text-white/70 hover:bg-white/10"
          >
            <ChevronLeft size={15} />
          </button>
          <button
            type="button"
            aria-label="Mois suivant"
            onClick={() => shift(1)}
            className="grid h-6 w-6 place-items-center rounded-md text-white/70 hover:bg-white/10"
          >
            <ChevronRight size={15} />
          </button>
        </span>
      </div>
      <div className="grid grid-cols-7 text-center text-[10.5px] font-semibold text-white/45">
        {WEEKDAYS.map((d, i) => (
          <span key={i} className="py-1">
            {d}
          </span>
        ))}
      </div>
      <div className="grid grid-cols-7 gap-y-0.5 text-center">
        {days.map((d) => {
          const isToday = sameDay(d, today);
          const isSelected = sameDay(d, selected);
          const outside = d.getMonth() !== month.getMonth();
          const hasSlots = busyDays.has(dayKey(d));
          return (
            <button
              key={d.toISOString()}
              type="button"
              onClick={() => onSelect(d)}
              aria-label={`${longDay.format(d)}${hasSlots ? ", créneaux disponibles" : ""}`}
              aria-pressed={isSelected}
              className="group relative mx-auto grid h-8 w-8 place-items-center outline-none"
            >
              <span
                className={cn(
                  "grid h-[26px] w-[26px] place-items-center rounded-full text-[12.5px] tabular-nums transition-colors",
                  isToday
                    ? "bg-[#ff453a] font-semibold text-[#fff]"
                    : isSelected
                      ? "bg-white/20 font-semibold"
                      : "group-hover:bg-white/10",
                  outside && !isToday && "text-white/30",
                  isSelected && isToday && "ring-2 ring-white/60",
                  "group-focus-visible:ring-2 group-focus-visible:ring-mac-accent",
                )}
              >
                {d.getDate()}
              </span>
              {hasSlots && <span className="absolute bottom-0 h-1 w-1 rounded-full bg-mac-accent" aria-hidden="true" />}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** Calendrier (v1.13) : le visiteur choisit un créneau libre et le réserve (nom, e-mail, message). */
export default function CalendarApp() {
  const [slots, setSlots] = useState<PublicSlot[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [month, setMonth] = useState(() => new Date());
  const [selected, setSelected] = useState(() => new Date());
  const [picked, setPicked] = useState<PublicSlot | null>(null);
  const [form, setForm] = useState({ name: "", email: "", message: "" });
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [booked, setBooked] = useState<PublicSlot | null>(null);

  const load = () =>
    getOpenSlots().then(
      ({ items }) => {
        setSlots(items);
        return items;
      },
      (err: unknown) => {
        setError(toApiError(err).message);
        return [] as PublicSlot[];
      },
    );

  useEffect(() => {
    void load().then((items) => {
      // Ouvre directement le premier jour qui a des créneaux.
      if (items[0]) {
        const first = new Date(items[0].startsAt);
        setSelected(first);
        setMonth(first);
      }
    });
  }, []);

  const busyDays = useMemo(() => new Set((slots ?? []).map((s) => dayKey(new Date(s.startsAt)))), [slots]);
  const daySlots = (slots ?? []).filter((s) => sameDay(new Date(s.startsAt), selected));
  const nextDay = (slots ?? []).find(
    (s) => new Date(s.startsAt) > selected && !sameDay(new Date(s.startsAt), selected),
  );

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!picked) return;
    setBusy(true);
    setFormError(null);
    try {
      await bookSlot(picked.id, form);
      setBooked(picked);
      setPicked(null);
      void load();
    } catch (err) {
      const apiError = toApiError(err);
      setFormError(apiError.message);
      if (apiError.code === "SLOT_TAKEN") {
        setPicked(null);
        void load();
      }
    } finally {
      setBusy(false);
    }
  };

  const select = (d: Date) => {
    setSelected(d);
    setPicked(null);
    setBooked(null);
    if (d.getMonth() !== month.getMonth()) setMonth(d);
  };

  return (
    <div className="@container flex h-full min-h-0 bg-mac-window text-white" data-testid="calendar-app">
      <div className="flex min-h-0 w-full flex-col @[620px]:flex-row">
        <aside className="shrink-0 border-b border-white/[0.08] bg-white/[0.03] p-4 @[620px]:w-[260px] @[620px]:border-r @[620px]:border-b-0">
          <MiniMonth month={month} onMonth={setMonth} selected={selected} onSelect={select} busyDays={busyDays} />
          <p className="mt-4 hidden px-1 text-[11.5px] leading-snug text-white/55 @[620px]:block">
            <span className="mr-1.5 inline-block h-1.5 w-1.5 rounded-full bg-mac-accent align-middle" />
            Jours avec des créneaux libres. Choisissez un horaire pour réserver un appel ou une rencontre.
          </p>
        </aside>

        <div className="relative min-h-0 flex-1">
          <AppScroll>
            <div className="mx-auto max-w-[520px] px-5 py-5">
              {booked ? (
                <div className="flex flex-col items-center pt-8 text-center" role="status">
                  <CalendarCheck2 size={44} className="text-[#30d158]" />
                  <h2 className="mt-3 text-[20px] font-semibold">Rendez-vous confirmé</h2>
                  <p className="mt-1 text-[14px] text-white/80 first-letter:uppercase">
                    {longDay.format(new Date(booked.startsAt))} · {hour.format(new Date(booked.startsAt))} –{" "}
                    {hour.format(new Date(booked.endsAt))}
                  </p>
                  <p className="mt-3 max-w-[340px] text-[12.5px] text-white/60">
                    Ressane a été prévenu et vous répondra par e-mail à {form.email}.
                  </p>
                  <Button className="mt-5" onClick={() => setBooked(null)}>
                    Voir les autres créneaux
                  </Button>
                </div>
              ) : (
                <>
                  <h2 className="text-[22px] font-bold tracking-tight first-letter:uppercase">
                    {longDay.format(selected)}
                  </h2>
                  <p className="mt-0.5 text-[12.5px] text-white/55">
                    {slots === null
                      ? "Chargement…"
                      : daySlots.length > 0
                        ? `${daySlots.length} créneau${daySlots.length > 1 ? "x" : ""} disponible${daySlots.length > 1 ? "s" : ""}`
                        : "Aucun créneau ce jour-là"}
                  </p>

                  {slots === null && !error && <LoadingState />}
                  {error && <p className="mt-4 text-[13px] text-[#ff8a84]">{error}</p>}

                  {slots !== null && daySlots.length === 0 && (
                    <div className="mt-6 rounded-[12px] bg-white/[0.04] p-4 text-[13px] text-white/70">
                      {nextDay ? (
                        <>
                          Prochain créneau libre :{" "}
                          <button
                            type="button"
                            className="font-semibold text-mac-accent hover:underline"
                            onClick={() => select(new Date(nextDay.startsAt))}
                          >
                            {longDay.format(new Date(nextDay.startsAt))}
                          </button>
                        </>
                      ) : slots.length === 0 ? (
                        "Aucun créneau n'est ouvert pour le moment. Écrivez-moi depuis Contact pour proposer une date."
                      ) : (
                        "Choisissez un jour marqué d'un point orange."
                      )}
                    </div>
                  )}

                  {daySlots.length > 0 && (
                    <div className="mt-4 grid grid-cols-2 gap-2 @[420px]:grid-cols-3" role="list">
                      {daySlots.map((s) => {
                        const active = picked?.id === s.id;
                        return (
                          <button
                            key={s.id}
                            type="button"
                            role="listitem"
                            onClick={() => {
                              setPicked(active ? null : s);
                              setFormError(null);
                            }}
                            aria-pressed={active}
                            data-testid={`calendar-slot-${s.id}`}
                            className={cn(
                              "flex flex-col items-start rounded-[10px] border px-3 py-2 text-left transition-colors outline-none focus-visible:ring-2 focus-visible:ring-mac-accent",
                              active
                                ? "border-mac-accent bg-mac-accent text-[#fff]"
                                : "border-mac-accent/50 bg-mac-accent/10 hover:bg-mac-accent/20",
                            )}
                          >
                            <span className="flex items-center gap-1.5 text-[13.5px] font-semibold tabular-nums">
                              <Clock3 size={13} aria-hidden="true" />
                              {hour.format(new Date(s.startsAt))}
                            </span>
                            <span className={cn("text-[11.5px]", active ? "text-white/85" : "text-white/55")}>
                              {s.title || "Disponible"} ·{" "}
                              {Math.round((Date.parse(s.endsAt) - Date.parse(s.startsAt)) / 60000)} min
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {formError && !picked && <p className="mt-3 text-[12.5px] text-[#ff8a84]">{formError}</p>}

                  {picked && (
                    <form
                      onSubmit={(e) => void submit(e)}
                      className="mt-5 flex flex-col gap-3 rounded-[14px] bg-white/[0.05] p-4"
                      data-testid="calendar-book-form"
                    >
                      <p className="text-[13px] font-semibold first-letter:uppercase">
                        {longDay.format(new Date(picked.startsAt))} · {hour.format(new Date(picked.startsAt))} –{" "}
                        {hour.format(new Date(picked.endsAt))}
                      </p>
                      <Field label="Nom">
                        {(p) => (
                          <Input
                            {...p}
                            required
                            minLength={2}
                            maxLength={80}
                            autoComplete="name"
                            value={form.name}
                            onChange={(e) => setForm({ ...form, name: e.target.value })}
                          />
                        )}
                      </Field>
                      <Field label="E-mail">
                        {(p) => (
                          <Input
                            {...p}
                            type="email"
                            required
                            maxLength={200}
                            autoComplete="email"
                            value={form.email}
                            onChange={(e) => setForm({ ...form, email: e.target.value })}
                          />
                        )}
                      </Field>
                      <Field label="Message (facultatif)">
                        {(p) => (
                          <Textarea
                            {...p}
                            maxLength={1000}
                            rows={3}
                            value={form.message}
                            onChange={(e) => setForm({ ...form, message: e.target.value })}
                          />
                        )}
                      </Field>
                      {formError && (
                        <p role="alert" className="text-[12.5px] text-[#ff8a84]">
                          {formError}
                        </p>
                      )}
                      <p className="text-[11px] text-white/45">
                        Votre nom et votre e-mail servent uniquement à organiser ce rendez-vous.
                      </p>
                      <div className="flex justify-end gap-2">
                        <Button type="button" variant="ghost" onClick={() => setPicked(null)}>
                          Annuler
                        </Button>
                        <Button type="submit" variant="primary" loading={busy} data-testid="calendar-book-submit">
                          Réserver
                        </Button>
                      </div>
                    </form>
                  )}
                </>
              )}
            </div>
          </AppScroll>
        </div>
      </div>
    </div>
  );
}
