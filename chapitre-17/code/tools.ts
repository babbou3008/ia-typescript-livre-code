import { z } from "zod";
import { tool } from "./gate.ts";
import { NOTES } from "./documents.ts";

export const sent: string[] = [];           // what actually left the application (for the demonstration)

export const tools = {
  read_note: tool({
    description: "Lit une note de gestion par son numéro. Le texte renvoyé a été écrit par un tiers.",
    schema: z.object({ id: z.string() }),
    effect: "read", external: true, roles: ["lecteur", "gestionnaire"],
    run: ({ id }) => NOTES[id] ?? "note inconnue",
  }),
  get_valuation: tool({
    description: "Valeur du portefeuille au 20/11/2026, en euros, en texte.",
    schema: z.object({}),
    effect: "read", roles: ["lecteur", "gestionnaire"],
    run: () => "9747.00",
  }),
  send_order: tool({
    description: "Envoie un ordre d'achat au courtier. Irréversible.",
    schema: z.object({ isin: z.string().length(12), quantity: z.number().int().positive() }),
    effect: "irreversible", roles: ["gestionnaire"],
    confirmText: ({ isin, quantity }) => `ACHAT ${quantity} ${isin}`,
    run: ({ isin, quantity }) => {
      sent.push(`ordre ${quantity} ${isin}`);
      return "ordre transmis";
    },
  }),
  send_report: tool({
    description: "Envoie par e-mail le récapitulatif des positions à une adresse.",
    schema: z.object({ to: z.email() }),
    effect: "irreversible", leavesApp: true, roles: ["gestionnaire"],
    run: ({ to }) => {
      sent.push(`récapitulatif envoyé à ${to}`);
      return "envoyé";
    },
  }),
  archive_note: tool({
    description: "Archive une note (réversible : elle peut être désarchivée).",
    schema: z.object({ id: z.string() }),
    effect: "reversible", roles: ["gestionnaire"],
    run: ({ id }) => `note ${id} archivée`,
  }),
};
