import { useCallback, useEffect, useRef, useState } from "react";
import { cn } from "@/components/ui";
import { triggerEgg } from "@/os/eggs/runEgg";
import { useEggsStore } from "@/os/eggs/store";
import { evaluate, formatNumber, prettyExpression } from "./evaluate";

type Key = { label: string; value: string; tone: "fn" | "num" | "op"; wide?: boolean; aria?: string };

const KEYS: Key[] = [
  { label: "AC", value: "clear", tone: "fn", aria: "Tout effacer" },
  { label: "⌫", value: "back", tone: "fn", aria: "Effacer le dernier caractère" },
  { label: "%", value: "%", tone: "fn", aria: "Pour cent" },
  { label: "÷", value: "/", tone: "op", aria: "Diviser" },
  { label: "7", value: "7", tone: "num" },
  { label: "8", value: "8", tone: "num" },
  { label: "9", value: "9", tone: "num" },
  { label: "×", value: "*", tone: "op", aria: "Multiplier" },
  { label: "4", value: "4", tone: "num" },
  { label: "5", value: "5", tone: "num" },
  { label: "6", value: "6", tone: "num" },
  { label: "−", value: "-", tone: "op", aria: "Soustraire" },
  { label: "1", value: "1", tone: "num" },
  { label: "2", value: "2", tone: "num" },
  { label: "3", value: "3", tone: "num" },
  { label: "+", value: "+", tone: "op", aria: "Additionner" },
  { label: "( )", value: "paren", tone: "num", aria: "Parenthèse" },
  { label: "0", value: "0", tone: "num" },
  { label: ",", value: ".", tone: "num", aria: "Virgule" },
  { label: "=", value: "=", tone: "op", aria: "Égal" },
];

const MAX = 60;
const OPS = "+-*/";

/**
 * Calculatrice façon macOS / iOS. v1.13 : un calcul exact suivi de « = » peut déclencher un easter egg
 * (Admin > Easter eggs, déclencheur « Calcul ») : notification, information, fichier, lien…
 */
export default function CalculatorApp() {
  const [expr, setExpr] = useState("");
  const [result, setResult] = useState<string | null>(null);
  const [error, setError] = useState(false);
  const eggs = useEggsStore((s) => s.items);
  const loadEggs = useEggsStore((s) => s.load);
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    void loadEggs();
    root.current?.focus();
  }, [loadEggs]);

  const press = useCallback(
    (value: string) => {
      setError(false);
      if (value === "clear") {
        setExpr("");
        setResult(null);
        return;
      }
      if (value === "back") {
        setResult(null);
        setExpr((e) => e.slice(0, -1));
        return;
      }
      if (value === "=") {
        if (!expr) return;
        const egg = eggs.find((e) => e.trigger.type === "calculator" && e.trigger.expression === expr);
        if (egg) void triggerEgg(egg);
        const value = evaluate(expr);
        if (value === null) setError(true);
        else {
          setResult(formatNumber(value));
          setExpr(String(Number(value.toPrecision(12))).replace("e+", "e"));
        }
        return;
      }
      // Après un résultat : un chiffre recommence, un opérateur continue le calcul.
      const base = result !== null && !OPS.includes(value) && value !== "%" ? "" : expr;
      setResult(null);
      if (base.length >= MAX) return;
      if (value === "paren") {
        const open = (base.match(/\(/g) ?? []).length - (base.match(/\)/g) ?? []).length;
        const last = base.at(-1) ?? "";
        setExpr(base + (open > 0 && /[\d)%]/.test(last) ? ")" : "("));
        return;
      }
      if (OPS.includes(value)) {
        const last = base.at(-1) ?? "";
        if (!base && value !== "-") return;
        if (OPS.includes(last) && !(value === "-" && last !== "-")) {
          setExpr(base.slice(0, -1) + value);
          return;
        }
      }
      if (value === ".") {
        const number = base.split(/[-+*/()%]/).at(-1) ?? "";
        if (number.includes(".")) return;
        if (!number) {
          setExpr(`${base}0.`);
          return;
        }
      }
      setExpr(base + value);
    },
    [expr, result, eggs],
  );

  const onKeyDown = (event: React.KeyboardEvent) => {
    const k = event.key;
    const map: Record<string, string> = {
      Enter: "=",
      "=": "=",
      Backspace: "back",
      Escape: "clear",
      Delete: "clear",
      ",": ".",
      x: "*",
      X: "*",
    };
    const value = map[k] ?? (/^[\d.+\-*/%()]$/.test(k) ? k : null);
    if (!value) return;
    event.preventDefault();
    if (value === "(" || value === ")") {
      setResult(null);
      setExpr((e) => (e.length < MAX ? e + value : e));
      return;
    }
    press(value);
  };

  const preview = !result && expr && /[-+*/%]/.test(expr) ? evaluate(expr) : null;

  return (
    <div
      ref={root}
      tabIndex={-1}
      onKeyDown={onKeyDown}
      className="@container flex h-full min-h-0 flex-col bg-[#1c1c1e] p-3 text-white outline-none select-none"
      data-testid="calculator"
    >
      <output
        aria-live="polite"
        className="flex min-h-[96px] shrink-0 grow flex-col items-end justify-end px-2 pb-3 text-right"
      >
        <span className="w-full truncate text-[17px] text-white/50 tabular-nums" data-testid="calculator-expression">
          {result !== null ? prettyExpression(expr) : preview !== null ? `= ${formatNumber(preview)}` : " "}
        </span>
        <span
          className={cn(
            "w-full truncate font-light tabular-nums",
            (result ?? expr).length > 12 ? "text-[34px]" : "text-[54px]",
            error && "text-[#ff6b5e]",
          )}
          data-testid="calculator-display"
        >
          {error ? "Erreur" : (result ?? (expr ? prettyExpression(expr) : "0"))}
        </span>
      </output>
      <div
        className="grid min-h-0 shrink grid-cols-4 grid-rows-5 gap-2.5"
        style={{ height: "min(100%, calc((100cqw - 24px) * 1.25))" }}
      >
        {KEYS.map((key) => (
          <button
            key={key.value}
            type="button"
            aria-label={key.aria ?? key.label}
            onClick={() => press(key.value === "clear" && expr && result === null ? "clear" : key.value)}
            className={cn(
              "mx-auto aspect-square h-full max-h-full max-w-full rounded-full text-[26px] transition-[filter] active:brightness-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#ff9f0a]",
              key.tone === "num" && "bg-[#333335] text-white",
              key.tone === "fn" && "bg-[#a5a5a5] text-[19px] font-medium text-black",
              key.tone === "op" && "bg-[#ff9f0a] text-[30px] text-white",
            )}
            data-testid={`calc-${key.value}`}
          >
            {key.value === "clear" ? (expr ? "C" : "AC") : key.label}
          </button>
        ))}
      </div>
    </div>
  );
}
