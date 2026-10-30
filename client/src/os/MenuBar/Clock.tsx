import { useClock } from "@/hooks/useClock";

const dayFormat = new Intl.DateTimeFormat("fr-FR", { weekday: "short", day: "numeric", month: "short" });
const timeFormat = new Intl.DateTimeFormat("fr-FR", { hour: "2-digit", minute: "2-digit" });
const fullFormat = new Intl.DateTimeFormat("fr-FR", { dateStyle: "full", timeStyle: "medium" });

function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** Date et heure façon macOS : « Lun. 26 oct. 18:48 ». */
function formatMenuBarDate(date: Date): { day: string; time: string } {
  const day = capitalize(dayFormat.format(date).replace(/,/g, ""));
  return { day, time: timeFormat.format(date) };
}

export function Clock({ showDate = true }: { showDate?: boolean }) {
  const now = useClock();
  const { day, time } = formatMenuBarDate(now);
  return (
    <time
      dateTime={now.toISOString()}
      title={capitalize(fullFormat.format(now))}
      data-testid="menubar-clock"
      className="tabular-nums whitespace-nowrap"
    >
      {showDate && <span className="mr-[7px]">{day}</span>}
      {time}
    </time>
  );
}
