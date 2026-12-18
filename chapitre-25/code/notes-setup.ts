import { readdirSync, readFileSync } from "node:fs";
import { createNoteIndex, lexicalEmbedder } from "./rag.ts";

/** Indexes every note of the notes/ folder (the role of the upload action of the project: one source per file). */
export async function indexedNotes(verbose = false) {
  const index = createNoteIndex(lexicalEmbedder);
  for (const file of readdirSync(new URL("./notes/", import.meta.url)).filter((f) => f.endsWith(".md")).sort()) {
    const n = await index.add(file, readFileSync(new URL(`./notes/${file}`, import.meta.url), "utf8"));
    if (verbose) console.log(`Indexé : ${file}, ${n} extrait(s)`);
  }
  return index;
}
