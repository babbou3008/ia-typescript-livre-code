import { makePdf, sampleFactsheet } from "./make-pdf.ts";

// Small files used by the examples and the tests.
const PNG_1X1 = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");

export const samples: Record<string, Uint8Array> = {
  "fiche.pdf": sampleFactsheet(),
  "logo.png": PNG_1X1,
  "photo.pdf": PNG_1X1, // a PNG image renamed .pdf
  "gros.pdf": Buffer.concat([Buffer.from("%PDF-1.4\n"), Buffer.alloc(6 * 1024 * 1024)]), // right header, 6 MiB
  "coupe.pdf": sampleFactsheet().subarray(0, 300), // a PDF cut in the middle
  "scan.pdf": makePdf([["Page 1 avec du texte, assez long pour passer."], []]), // page 2 has no text
  "vide.pdf": new Uint8Array(0),
};
