import { extractText, getDocumentProxy } from "unpdf";

export class PdfError extends Error {}

// Text of each page (index 0 = page 1). A damaged file becomes a PdfError with a plain message.
export async function readPdf(bytes: Uint8Array): Promise<string[]> {
  try {
    // PDF.js takes ownership of the buffer it receives: give it a copy.
    // verbosity 0: PDF.js stays quiet instead of printing its own warnings on damaged files.
    const pdf = await getDocumentProxy(new Uint8Array(bytes), { verbosity: 0 });
    const { text } = await extractText(pdf, { mergePages: false });
    return text.map((t) => t.trim());
  } catch (error) {
    throw new PdfError(`PDF illisible : ${error instanceof Error ? error.message.split("\n")[0] : String(error)}`);
  }
}

// A page with almost no text is probably an image (a scan): the text route cannot read it.
export const pagesWithoutText = (pages: string[], minChars = 20): number[] =>
  pages.flatMap((text, i) => (text.length < minChars ? [i + 1] : []));

export type Chunk = { fromPage: number; toPage: number; text: string };

// Groups pages into chunks of at most `maxChars`. A chunk never cuts a page, except a single page
// longer than the limit, which is cut at line breaks. Every page keeps a "[page N]" marker.
export function chunkPages(pages: string[], maxChars: number): Chunk[] {
  const chunks: Chunk[] = [];
  let current: Chunk | undefined;
  const push = (page: number, text: string) => {
    const piece = `[page ${page}]\n${text}`;
    if (current && current.text.length + piece.length + 2 <= maxChars) {
      current.text += "\n\n" + piece;
      current.toPage = page;
    } else {
      current = { fromPage: page, toPage: page, text: piece };
      chunks.push(current);
    }
  };
  pages.forEach((text, i) => {
    if (text.length + 12 <= maxChars) return push(i + 1, text);
    let part = "";
    for (const line of text.split("\n")) {
      if (part && part.length + line.length + 1 > maxChars - 12) {
        push(i + 1, part);
        current = undefined; // a cut page never shares its chunk with the next piece
        part = "";
      }
      part += (part ? "\n" : "") + line;
    }
    if (part) push(i + 1, part);
  });
  return chunks;
}
