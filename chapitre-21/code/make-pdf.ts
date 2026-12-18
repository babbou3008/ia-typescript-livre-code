// Builds a small text-only PDF by hand (Helvetica, one text block per page).
// Only used to get test files without any download: real PDFs come from your users.

// WinAnsi bytes: Latin-1 letters keep their code, the euro sign is 0x80.
const toWinAnsi = (text: string): Buffer =>
  Buffer.from([...text].map((c) => (c === "€" ? 0x80 : c.charCodeAt(0) & 0xff)));

const escapePdf = (b: Buffer): Buffer => Buffer.from(b.toString("latin1").replace(/([\\()])/g, "\\$1"), "latin1");

export function makePdf(pages: string[][]): Buffer {
  const objects: Buffer[] = [];
  const add = (body: Buffer | string) => objects.push(Buffer.isBuffer(body) ? body : Buffer.from(body, "latin1"));
  const pageIds = pages.map((_, i) => 4 + i * 2);
  add("<< /Type /Catalog /Pages 2 0 R >>"); // object 1
  add(`<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(" ")}] /Count ${pages.length} >>`); // object 2
  add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>"); // object 3
  pages.forEach((lines, i) => {
    const text = lines.map((line, n) => `BT /F1 12 Tf 56 ${760 - n * 18} Td (${escapePdf(toWinAnsi(line)).toString("latin1")}) Tj ET`).join("\n");
    add(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R >> >> /Contents ${5 + i * 2} 0 R >>`);
    add(`<< /Length ${Buffer.byteLength(text, "latin1")} >>\nstream\n${text}\nendstream`);
  });
  const parts: Buffer[] = [Buffer.from("%PDF-1.4\n", "latin1")];
  const offsets: number[] = [];
  let length = parts[0].length;
  objects.forEach((body, i) => {
    offsets.push(length);
    const chunk = Buffer.concat([Buffer.from(`${i + 1} 0 obj\n`, "latin1"), body, Buffer.from("\nendobj\n", "latin1")]);
    parts.push(chunk);
    length += chunk.length;
  });
  const xref = ["xref", `0 ${objects.length + 1}`, "0000000000 65535 f "]
    .concat(offsets.map((o) => `${String(o).padStart(10, "0")} 00000 n `))
    .join("\n");
  parts.push(Buffer.from(`${xref}\ntrailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${length}\n%%EOF\n`, "latin1"));
  return Buffer.concat(parts);
}

// A fictional fund factsheet: the figures are invented.
export const sampleFactsheet = (): Buffer =>
  makePdf([
    ["Fonds Horizon Actions France (fonds fictif)", "Document d'information - exemple pour ce livre", "", "Objectif : suivre le marché des grandes valeurs françaises.", "Devise du fonds : euro."],
    ["Frais", "", "Les frais de gestion annuels sont de 0,80 % de l'encours.", "Les frais d'entrée sont de 2,00 % au maximum.", "Aucun frais de sortie n'est prélevé."],
    ["Risques", "", "Le capital n'est pas garanti : vous pouvez perdre une partie de votre mise.", "Indicateur de risque : 5 sur 7."],
  ]);
