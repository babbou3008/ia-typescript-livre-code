import { ndjson } from "./stream.ts";

// Two lines as Ollama sends them. The letter "é" takes two bytes in UTF-8.
const bytes = new TextEncoder().encode('{"message":{"content":"déjà"}}\n{"message":{"content":" vu"}}\n');
const cut = bytes.indexOf(0xc3) + 1; // right between the two bytes of the first "é"

async function* pieces(): AsyncGenerator<Uint8Array> {
  yield bytes.slice(0, cut);
  yield bytes.slice(cut, cut + 9);
  yield bytes.slice(cut + 9);
}

// The naive way: decode each chunk alone, split on newlines inside the chunk.
console.log("Version naïve, chunk par chunk :");
try {
  for await (const chunk of pieces()) {
    for (const line of new TextDecoder().decode(chunk).split("\n")) if (line.trim()) console.log("  ", JSON.parse(line));
  }
} catch (e) {
  console.log("   erreur :", (e as Error).name);
}

console.log("Avec un tampon :");
for await (const line of ndjson(pieces())) console.log("  ", line);

// The same cut, seen at the level of the characters only.
const word = (text: string) => /"content":"([^"]*)"/.exec(text)?.[1];
const left = bytes.slice(0, cut);
const right = bytes.slice(cut);
const separate = new TextDecoder().decode(left) + new TextDecoder().decode(right);
const decoder = new TextDecoder();
const together = decoder.decode(left, { stream: true }) + decoder.decode(right, { stream: true });
console.log("Lettre coupée en deux, décodage séparé  :", JSON.stringify(word(separate)));
console.log("Lettre coupée en deux, un seul décodeur :", JSON.stringify(word(together)));
