import { useMemo, useState } from "react";
import { ArrowDownUp, Copy } from "lucide-react";
import { Input, cn } from "@/components/ui";
import { toast } from "@/store/toasts";

/** Noms français des 33 caractères de contrôle ASCII (0–31 et 127). */
const CONTROL: Record<number, [string, string]> = {
  0: ["NUL", "Caractère nul"],
  1: ["SOH", "Début d'en-tête"],
  2: ["STX", "Début de texte"],
  3: ["ETX", "Fin de texte"],
  4: ["EOT", "Fin de transmission"],
  5: ["ENQ", "Demande"],
  6: ["ACK", "Accusé de réception"],
  7: ["BEL", "Sonnerie"],
  8: ["BS", "Retour arrière"],
  9: ["HT", "Tabulation horizontale"],
  10: ["LF", "Saut de ligne"],
  11: ["VT", "Tabulation verticale"],
  12: ["FF", "Saut de page"],
  13: ["CR", "Retour chariot"],
  14: ["SO", "Hors code"],
  15: ["SI", "En code"],
  16: ["DLE", "Échappement de liaison"],
  17: ["DC1", "Commande d'appareil 1"],
  18: ["DC2", "Commande d'appareil 2"],
  19: ["DC3", "Commande d'appareil 3"],
  20: ["DC4", "Commande d'appareil 4"],
  21: ["NAK", "Accusé de réception négatif"],
  22: ["SYN", "Synchronisation"],
  23: ["ETB", "Fin de bloc de transmission"],
  24: ["CAN", "Annulation"],
  25: ["EM", "Fin de support"],
  26: ["SUB", "Substitution"],
  27: ["ESC", "Échappement"],
  28: ["FS", "Séparateur de fichiers"],
  29: ["GS", "Séparateur de groupes"],
  30: ["RS", "Séparateur d'enregistrements"],
  31: ["US", "Séparateur d'unités"],
  32: ["SP", "Espace"],
  127: ["DEL", "Suppression"],
};

const describe = (code: number): string => {
  if (CONTROL[code]) return CONTROL[code][1];
  const c = String.fromCharCode(code);
  if (/[0-9]/.test(c)) return `Chiffre ${c}`;
  if (/[A-Z]/.test(c)) return `Lettre majuscule ${c}`;
  if (/[a-z]/.test(c)) return `Lettre minuscule ${c}`;
  return "Ponctuation / symbole";
};

const bits = (n: number) => n.toString(2).padStart(8, "0");
const encoder = new TextEncoder();

/** Texte → octets UTF-8 (ASCII pur = 1 octet par caractère), chacun sur 8 bits. */
const toBinary = (text: string): string => [...encoder.encode(text)].map(bits).join(" ");

/** 8 bits par octet (espaces et sauts de ligne ignorés) → texte UTF-8, sinon Latin-1. */
function fromBinary(binary: string): { text: string; error: string | null } {
  const clean = binary.replace(/\s+/g, "");
  if (!clean) return { text: "", error: null };
  if (/[^01]/.test(clean)) return { text: "", error: "Seuls 0, 1 et les espaces sont acceptés." };
  if (clean.length % 8 !== 0)
    return { text: "", error: `${clean.length} bits : il faut un multiple de 8 (un octet = 8 bits).` };
  const bytes = new Uint8Array(clean.match(/.{8}/g)!.map((b) => parseInt(b, 2)));
  try {
    return { text: new TextDecoder("utf-8", { fatal: true }).decode(bytes), error: null };
  } catch {
    return { text: String.fromCharCode(...bytes), error: null };
  }
}

/** Traducteur binaire 8 bits ⇄ texte, avec la table ASCII (0–127) en français. */
export default function BinaryApp() {
  const [text, setText] = useState("Bonjour");
  const [binary, setBinary] = useState(() => toBinary("Bonjour"));
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState("");

  const onText = (value: string) => {
    setText(value);
    setBinary(toBinary(value));
    setError(null);
  };
  const onBinary = (value: string) => {
    setBinary(value);
    const decoded = fromBinary(value);
    setError(decoded.error);
    if (!decoded.error) setText(decoded.text);
  };
  const copy = async (value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      toast.success("Copié");
    } catch {
      toast.error("Copie impossible");
    }
  };

  const rows = useMemo(() => {
    const q = filter.trim().toLowerCase();
    return Array.from({ length: 128 }, (_, code) => code).filter((code) => {
      if (!q) return true;
      const char = CONTROL[code]?.[0] ?? String.fromCharCode(code);
      return (
        String(code) === q ||
        bits(code).startsWith(q) ||
        char.toLowerCase() === q ||
        describe(code).toLowerCase().includes(q)
      );
    });
  }, [filter]);

  const area =
    "min-h-[96px] w-full resize-y rounded-[8px] bg-white/[0.06] p-2.5 text-[13px] text-white outline-none hairline focus:ring-2 focus:ring-[#ff9f0a]/60";

  return (
    <div
      className="flex h-full flex-col gap-3 overflow-y-auto bg-mac-window p-4 text-white @container"
      data-testid="binary-app"
    >
      <div className="grid gap-3 @[720px]:grid-cols-[1fr_auto_1fr]">
        <label className="grid gap-1 text-[12px] text-white/65">
          <span className="flex items-center justify-between">
            Texte
            <button type="button" className="text-accent-soft hover:underline" onClick={() => void copy(text)}>
              <Copy size={11} className="mr-1 inline" />
              Copier
            </button>
          </span>
          <textarea
            value={text}
            onChange={(e) => onText(e.target.value)}
            className={area}
            spellCheck={false}
            data-testid="binary-text"
          />
        </label>
        <ArrowDownUp
          size={18}
          className="self-center justify-self-center text-white/40 @[720px]:rotate-90"
          aria-hidden="true"
        />
        <label className="grid gap-1 text-[12px] text-white/65">
          <span className="flex items-center justify-between">
            Binaire (8 bits par caractère)
            <button type="button" className="text-accent-soft hover:underline" onClick={() => void copy(binary)}>
              <Copy size={11} className="mr-1 inline" />
              Copier
            </button>
          </span>
          <textarea
            value={binary}
            onChange={(e) => onBinary(e.target.value)}
            className={cn(area, "font-mono", error && "ring-2 ring-[#ff453a]/70")}
            spellCheck={false}
            data-testid="binary-bits"
          />
          {error && (
            <span role="alert" className="text-[#ff8a84]">
              {error}
            </span>
          )}
        </label>
      </div>
      <p className="text-[11.5px] text-white/50">
        Les lettres accentuées (é, à, ç…) ne sont pas dans l'ASCII : elles sont codées en UTF-8, sur deux octets.
      </p>

      <section aria-labelledby="ascii-title" className="flex min-h-0 flex-col gap-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="ascii-title" className="text-[14px] font-semibold">
            Table ASCII
          </h2>
          <Input
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            placeholder="Rechercher (65, A, 01000001, espace…)"
            aria-label="Rechercher dans la table ASCII"
            className="w-[260px]"
            data-testid="binary-filter"
          />
        </div>
        <div className="overflow-x-auto rounded-[8px] hairline">
          <table className="w-full min-w-[460px] text-[12.5px]" data-testid="ascii-table">
            <thead className="bg-white/[0.05] text-left text-white/55">
              <tr>
                {["Décimal", "Hexa", "Binaire", "Caractère", "Description"].map((h) => (
                  <th key={h} scope="col" className="px-2.5 py-1.5 font-medium">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((code) => {
                const printable = !CONTROL[code];
                return (
                  <tr
                    key={code}
                    className={cn("cursor-pointer odd:bg-white/[0.025] hover:bg-[#ff9f0a]/15")}
                    onClick={() => onText(text + String.fromCharCode(code))}
                    title="Ajouter au texte"
                  >
                    <td className="px-2.5 py-1 tabular-nums text-white/75">{code}</td>
                    <td className="px-2.5 py-1 font-mono text-white/60">
                      {code.toString(16).toUpperCase().padStart(2, "0")}
                    </td>
                    <td className="px-2.5 py-1 font-mono text-white/90">{bits(code)}</td>
                    <td
                      className={cn(
                        "px-2.5 py-1 font-mono",
                        printable ? "text-[15px] text-white" : "text-[11px] text-white/55",
                      )}
                    >
                      {printable ? String.fromCharCode(code) : CONTROL[code]![0]}
                    </td>
                    <td className="px-2.5 py-1 text-white/70">{describe(code)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
