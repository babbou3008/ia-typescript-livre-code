import Decimal from "decimal.js";
import { z } from "zod";
import { tool } from "./agent.ts";

const PRICES: Record<string, string> = { FR0000120271: "61.42", FR0000131104: "58.10" };
const DecimalText = z.string().regex(/^-?\d+(\.\d+)?$/, 'nombre décimal avec un point, ex. "61.42"');

// ISIN check digit (letters become numbers, then the Luhn rule): catches typos and swapped digits.
export function isinIsValid(isin: string): boolean {
  if (!/^[A-Z]{2}[A-Z0-9]{9}\d$/.test(isin)) return false;
  const digits = [...isin].map((c) => (/[A-Z]/.test(c) ? String(c.charCodeAt(0) - 55) : c)).join("");
  let sum = 0;
  for (let i = digits.length - 1, double = false; i >= 0; i--, double = !double) {
    let n = Number(digits[i]);
    if (double) n = n * 2 > 9 ? n * 2 - 9 : n * 2;
    sum += n;
  }
  return sum % 10 === 0;
}

// `strict` adds the check digit test: a wrong ISIN becomes an error the model can read and correct.
export const makeTools = ({ strict }: { strict: boolean }) => ({
  get_price: tool(
    z.object({ isin: z.string() }),
    'Cours d\'un titre. Arguments : {"isin": texte}. Renvoie le cours ou "inconnu".',
    ({ isin }) => {
      if (strict && !isinIsValid(isin)) throw new Error(`ISIN invalide (clé de contrôle incorrecte) : vérifie les 12 caractères`);
      return PRICES[isin] ?? "inconnu";
    },
  ),
  multiply: tool(
    z.object({ a: DecimalText, b: DecimalText }),
    'Produit exact de deux nombres écrits en texte. Arguments : {"a": "10", "b": "61.42"}.',
    ({ a, b }) => new Decimal(a).mul(b).toString(),
  ),
});

// What the trace may keep: names of safe arguments and of safe results (no free text).
export const policy = { args: { get_price: ["isin"], multiply: ["a", "b"] }, results: ["get_price", "multiply"] };
