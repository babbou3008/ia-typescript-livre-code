import { simulated } from "./engine.ts";
import { checkUpload } from "./checks.ts";
import { chunkPages, readPdf } from "./pdf.ts";
import { askDocument } from "./ask.ts";
import { fileMessage } from "./blocks.ts";
import { estimateTokens } from "./estimate.ts";
import { samples } from "./samples.ts";

const bytes = samples["fiche.pdf"];
console.log("contrôles :", JSON.stringify(checkUpload("fiche.pdf", bytes)));

// Route A: the whole file as a block, read by the model (page layout, tables, figures included).
const message = fileMessage(bytes, "Quels sont les frais de gestion ? Cite la page.");
const blocks = (message.content as { type: string; source?: { media_type: string; data: string } }[]).map((b) =>
  b.type === "text" ? "text" : `${b.type} (${b.source?.media_type}, ${b.source?.data.length} caractères en base64)`);
console.log("route A, blocs envoyés :", blocks.join(" + "));

// Route B: our own extraction. We control the text, the cut, and what the model may cite.
const pages = await readPdf(bytes);
const chunks = chunkPages(pages, 400);
console.log(`route B, ${pages.length} pages, ${chunks.length} morceaux :`);
for (const c of chunks) console.log(`  pages ${c.fromPage}-${c.toPage}, ${c.text.length} caractères, ~${estimateTokens(c.text)} jetons`);

const question = "Quels sont les frais de gestion ?";
const good = simulated(['{"answer":"0,80 % par an","page":2,"quote":"frais de gestion annuels sont de 0,80 %"}']);
console.log("\nréponse sourcée :", JSON.stringify(await askDocument(pages, chunks, question, good)));

// A model that makes up a figure and a quotation that is not in the document.
const invented = simulated(['{"answer":"0,50 % par an","page":2,"quote":"frais de gestion annuels sont de 0,50 %"}']);
console.log("réponse inventée :", JSON.stringify(await askDocument(pages, chunks, question, invented)));

// A model that quotes the real sentence but writes another figure in its answer.
const mismatch = simulated(['{"answer":"0,50 % par an","page":2,"quote":"frais de gestion annuels sont de 0,80 %"}']);
console.log("chiffre ≠ citation :", JSON.stringify(await askDocument(pages, chunks, question, mismatch)));

// A model that cites a page that does not exist.
const wrongPage = simulated(['{"answer":"0,80 % par an","page":7,"quote":"frais de gestion annuels sont de 0,80 %"}']);
console.log("page inexistante :", JSON.stringify(await askDocument(pages, chunks, question, wrongPage)));
