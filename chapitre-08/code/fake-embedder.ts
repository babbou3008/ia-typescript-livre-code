import type { Embedder } from "./rag.ts";
import { STOP_WORDS } from "./rag.ts";

// A deterministic stand-in for a real embedding model, so that every example runs offline.
// It is NOT a good embedder: a hand-written table puts synonyms in the same dimension, which is
// the behaviour we expect from a real model, and unknown words fall into hashed buckets.
const CONCEPTS: string[][] = [
  ["frai", "cout", "coute", "tarif", "prix", "payer", "commission", "gestion"], // cost
  ["risque", "volatilite", "perte", "perdre", "dangereux"],
  ["rachat", "rembours", "vendre", "sortie", "retrait", "recuper", "recuperer"], // getting money out
  ["delai", "jour", "jours", "duree", "temps"],
  ["reclamation", "plainte", "litige", "mecontent"],
  ["conge", "vacance", "absence"],
];
const BUCKETS = 16;

const stem = (w: string) => w.replace(/[sx]$/, "");
const words = (t: string) =>
  (t.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "").match(/[a-z]{3,}/g) ?? []).filter((w) => !STOP_WORDS.has(w));

const hash = (w: string) => [...w].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);

function embedOne(text: string): number[] {
  const v = new Array(CONCEPTS.length + BUCKETS).fill(0);
  for (const raw of words(text)) {
    const w = stem(raw);
    const c = CONCEPTS.findIndex((group) => group.some((g) => w.startsWith(g) || g.startsWith(w)));
    if (c >= 0) v[c] += 1;
    else v[CONCEPTS.length + (hash(w) % BUCKETS)] += 0.3;
  }
  return v;
}

export const fakeEmbedder: Embedder = async (texts) => texts.map(embedOne);
