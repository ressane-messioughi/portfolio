/** Évaluation sûre (sans eval) d'un calcul canonique : + - * / % ( ) et moins unaire. null si invalide. */
export function evaluate(expression: string): number | null {
  const tokens = expression.match(/\d+(?:\.\d*)?|\.\d+|[-+*/%()]/g);
  if (!tokens || tokens.join("") !== expression) return null;
  let i = 0;
  const peek = () => tokens[i];
  const next = () => tokens[i++];

  // expr := term (('+'|'-') term)* ; term := factor (('*'|'/') factor)* ; factor := ('-'|'+') factor | atom '%'*
  const expr = (): number | null => {
    let left = term();
    while (left !== null && (peek() === "+" || peek() === "-")) {
      const op = next();
      const right = term();
      if (right === null) return null;
      left = op === "+" ? left + right : left - right;
    }
    return left;
  };
  const term = (): number | null => {
    let left = factor();
    while (left !== null && (peek() === "*" || peek() === "/")) {
      const op = next();
      const right = factor();
      if (right === null) return null;
      left = op === "*" ? left * right : left / right;
    }
    return left;
  };
  const factor = (): number | null => {
    if (peek() === "-" || peek() === "+") {
      const sign = next();
      const value = factor();
      return value === null ? null : sign === "-" ? -value : value;
    }
    let value: number | null;
    const t = next();
    if (t === "(") {
      value = expr();
      if (next() !== ")") return null;
    } else if (t !== undefined && /^[\d.]/.test(t)) value = Number(t);
    else return null;
    while (value !== null && peek() === "%") {
      next();
      value /= 100;
    }
    return value;
  };

  const result = expr();
  if (result === null || i !== tokens.length || !Number.isFinite(result)) return null;
  return result;
}

const nf = new Intl.NumberFormat("fr-FR", { maximumSignificantDigits: 12 });

/** Affichage français (espaces fines, virgule) ; notation scientifique au-delà de 12 chiffres. */
export function formatNumber(value: number): string {
  if (Math.abs(value) >= 1e12 || (value !== 0 && Math.abs(value) < 1e-9))
    return value.toExponential(6).replace(".", ",");
  return nf.format(value);
}

/** Calcul canonique → affichage (× ÷ −, virgule). */
export const prettyExpression = (expression: string): string =>
  expression.replace(/\*/g, "×").replace(/\//g, "÷").replace(/-/g, "−").replace(/\./g, ",");
