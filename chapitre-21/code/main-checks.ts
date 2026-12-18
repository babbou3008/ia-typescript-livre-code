import { checkUpload, base64Size } from "./checks.ts";
import { pagesWithoutText, readPdf } from "./pdf.ts";
import { samples } from "./samples.ts";

// What the application does with each uploaded file, before any model is involved.
for (const [name, bytes] of Object.entries(samples)) {
  const verdict = checkUpload(name, bytes);
  const size = `${bytes.length} octets (base64 : ${base64Size(bytes.length)})`;
  if (!verdict.ok) {
    console.log(`${name.padEnd(10)} REFUSÉ   ${verdict.problems.join(" ; ")}`);
    continue;
  }
  if (verdict.mime !== "application/pdf") {
    console.log(`${name.padEnd(10)} accepté  image ${verdict.mime}, ${size}`);
    continue;
  }
  try {
    const pages = await readPdf(bytes);
    const blank = pagesWithoutText(pages);
    console.log(`${name.padEnd(10)} accepté  PDF de ${pages.length} page(s)${blank.length ? `, sans texte : page(s) ${blank.join(", ")} (scan ? voie image)` : ""}`);
  } catch (error) {
    console.log(`${name.padEnd(10)} REFUSÉ   ${(error as Error).message}`);
  }
}
