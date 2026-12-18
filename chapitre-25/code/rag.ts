import { z } from "zod";
import { tool, type Tool } from "./agent.ts";
import { looksLikeInjection } from "./guard.ts";

// Adapted from src/agent/rag.ts of PortfolioLab. chunkText and the shape of the search results are the same.
// What is replaced: the Voyage embeddings (voyageEmbedder) by a lexical embedder that runs offline, and the
// PostgreSQL table doc_chunks with its SQL functions index_chunks / match_chunks by an in-memory index.

/** Turns texts into vectors. The real project plugs Voyage AI (1024 dimensions) here. */
export type Embedder = (texts: string[], kind: "document" | "query") => Promise<number[][]>;

const STOPWORDS = new Set(["les", "des", "une", "que", "qui", "dans", "pour", "sur", "est", "sont", "par", "pas", "aux", "avec",
  "dit", "note", "notes", "ses", "son", "elle", "cette", "entre", "vos", "vous", "mes", "quel", "quels", "quelle", "quelles", "comment"]);
const DIMENSIONS = 4096;

/** Offline stand-in for an embedding model: hashes the words of a text (lowercase, no accents, no plural mark)
 *  into a vector. It measures shared words, not meaning: "dividende" matches "dividendes" but not "distribution".
 *  A real embedder is better at paraphrases; the surrounding code does not change. */
export const lexicalEmbedder: Embedder = async (texts) =>
  texts.map((text) => {
    const v = new Array<number>(DIMENSIONS).fill(0);
    const words = text.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").split(/[^a-z0-9]+/);
    for (const w of words) {
      if (w.length < 3 || STOPWORDS.has(w)) continue;
      const stem = w.replace(/[sx]$/, "");
      let h = 2166136261;
      for (const c of stem) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
      v[(h >>> 0) % DIMENSIONS] += 1;
    }
    const norm = Math.hypot(...v) || 1;
    return v.map((x) => x / norm);
  });

const cosine = (a: number[], b: number[]) => a.reduce((s, x, i) => s + x * b[i], 0); // vectors are already unit length

/** Splits by paragraphs into chunks of about `size` characters, with an overlap between chunks. Same as the project. */
export function chunkText(text: string, size = 1200, overlap = 200): string[] {
  const paragraphs = text.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
  const chunks: string[] = [];
  let current = "";
  for (const p of paragraphs) {
    if (current && current.length + p.length > size) {
      chunks.push(current);
      current = current.slice(-overlap); // starts again from the end of the previous chunk
    }
    current = current ? `${current}\n\n${p}` : p;
  }
  if (current) chunks.push(current);
  return chunks;
}

/** What a search returns: the source to cite, the passage, a score, and a flag for suspicious passages. */
export type NoteHit = { source: string; extrait: string; score: string; suspect: boolean };

/** In-memory index of the notes: the role of the doc_chunks table and its two SQL functions. */
export type NoteIndex = {
  /** Indexes a source, replacing its previous chunks (like index_chunks). Returns the number of chunks. */
  add(source: string, text: string): Promise<number>;
  /** The k closest chunks to a query, best first (like match_chunks, which orders by cosine distance). */
  search(query: string, k?: number): Promise<NoteHit[]>;
  size(): number;
};

export function createNoteIndex(embed: Embedder, chunkSize = 350, overlap = 100): NoteIndex {
  let rows: { source: string; content: string; embedding: number[] }[] = [];
  return {
    async add(source, text) {
      const chunks = chunkText(text, chunkSize, overlap);
      rows = rows.filter((r) => r.source !== source);
      if (chunks.length === 0) return 0;
      const vectors = await embed(chunks, "document");
      chunks.forEach((content, i) => rows.push({ source, content, embedding: vectors[i] }));
      return chunks.length;
    },
    async search(query, k = 5) {
      const [q] = await embed([query], "query");
      return rows
        .map((r) => ({ r, similarity: cosine(q, r.embedding) }))
        .sort((a, b) => b.similarity - a.similarity)
        .slice(0, k)
        .map(({ r, similarity }) => ({ source: r.source, extrait: r.content, score: similarity.toFixed(3), suspect: looksLikeInjection(r.content) }));
    },
    size: () => rows.length,
  };
}

/** The `search_notes` tool, in the format of the agent of chapter 7. `onHits` lets the caller keep what was found
 *  (to check the final answer afterwards). The real project exposes the same tool to its analyst (src/agent/rag.ts). */
export function searchNotesTool(index: NoteIndex, onHits: (hits: NoteHit[]) => void = () => {}): Tool {
  return tool(
    z.object({ query: z.string().min(3), k: z.number().int().min(1).max(10).default(5) }),
    "Cherche dans les notes de recherche de l'utilisateur les extraits les plus proches d'une question. " +
      'Arguments : {"query": texte, "k": entier de 1 à 10, facultatif}. Renvoie source, extrait, score et suspect. ' +
      "Cite la source entre crochets dans la réponse.",
    async ({ query, k }) => {
      const hits = await index.search(query, k);
      onHits(hits);
      return hits;
    },
  );
}
