import Decimal from "decimal.js";
import { z } from "zod";

// A tool the planner may use in a plan. The code reads `cost` and `sensitive` to judge a plan before running it.
export type PlanTool = {
  description: string;
  schema: z.ZodObject; // arguments, one field per name
  cost: number; // abstract units: here, 2 per call to the price source, 10 for an order
  sensitive?: boolean; // changes something outside: needs a human "yes"
  run: (args: any) => unknown;
};

const DecimalText = z.string().regex(/^-?\d+(\.\d+)?$/, 'nombre décimal avec un point, ex. "61.42"');
const Isin = z.string().regex(/^[A-Z]{2}[A-Z0-9]{9}\d$/, "ISIN de 12 caractères attendu");

const PRICES: Record<string, string> = { FR0000120271: "61.42", FR0000131104: "58.10" };

// `journal` records what really ran: tests and examples read it to prove that nothing ran too early.
export function makeTools(journal: string[] = []): Record<string, PlanTool> {
  return {
    get_price: {
      description: 'Cours d\'un titre. Arguments : {"isin": texte}.',
      schema: z.object({ isin: Isin }),
      cost: 2,
      run: ({ isin }: { isin: string }) => {
        journal.push(`get_price ${isin}`);
        if (!(isin in PRICES)) throw new Error(`ISIN inconnu : ${isin}`);
        return PRICES[isin];
      },
    },
    multiply: {
      description: 'Produit exact de deux nombres en texte. Arguments : {"a": texte, "b": texte}.',
      schema: z.object({ a: DecimalText, b: DecimalText }),
      cost: 0,
      run: ({ a, b }: { a: string; b: string }) => {
        journal.push(`multiply ${a} ${b}`);
        return new Decimal(a).mul(b).toString();
      },
    },
    add: {
      description: 'Somme exacte de deux nombres en texte. Arguments : {"a": texte, "b": texte}.',
      schema: z.object({ a: DecimalText, b: DecimalText }),
      cost: 0,
      run: ({ a, b }: { a: string; b: string }) => {
        journal.push(`add ${a} ${b}`);
        return new Decimal(a).add(b).toString();
      },
    },
    send_order: {
      description: 'Passe un ordre d\'achat (100 titres au plus). Arguments : {"isin": texte, "quantity": entier}.',
      schema: z.object({ isin: Isin, quantity: z.number().int().positive().max(100) }),
      cost: 10,
      sensitive: true,
      run: ({ isin, quantity }: { isin: string; quantity: number }) => {
        journal.push(`send_order ${isin} ${quantity}`);
        return `ordre enregistré : ${quantity} x ${isin}`;
      },
    },
  };
}
