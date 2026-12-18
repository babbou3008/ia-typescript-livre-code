import { Decimal } from "decimal.js";
import { z } from "zod";
import { tool } from "./agent.ts";

const PRICES: Record<string, string> = { FR0000120271: "61.42", FR0000131104: "58.10" };

// Numbers travel as text: 61.42 stays 61.42, with no rounding error on the way.
const DecimalText = z.string().regex(/^-?\d+(\.\d+)?$/, "nombre décimal avec un point, ex. \"61.42\"");

export const tools = {
  get_price: tool(
    z.object({ isin: z.string() }),
    'Cours d\'un titre. Arguments : {"isin": texte}. Renvoie le cours ou "inconnu".',
    ({ isin }) => PRICES[isin] ?? "inconnu",
  ),
  multiply: tool(
    z.object({ a: DecimalText, b: DecimalText }),
    'Produit exact de deux nombres écrits en texte. Arguments : {"a": "10", "b": "61.42"}.',
    ({ a, b }) => new Decimal(a).mul(b).toString(),
  ),
  send_order: tool(
    z.object({ isin: z.string(), quantity: z.number().int().positive() }),
    'Passe un ordre d\'achat. Arguments : {"isin": texte, "quantity": entier}.',
    ({ isin, quantity }) => `ordre enregistré : ${quantity} x ${isin}`,
    { sensitive: true },
  ),
};
