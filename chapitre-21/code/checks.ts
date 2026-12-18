// Checks done BEFORE sending anything to a model: cheap, local, and independent of the provider.
export const MIMES = ["application/pdf", "image/png", "image/jpeg", "image/gif", "image/webp"] as const;
export type Mime = (typeof MIMES)[number];

// Our own limits, chosen for this application. The provider has its own, which you must read
// in its documentation (they change; they are not verified here).
export type Limits = { maxBytes: number; allowed: readonly Mime[] };
export const DEFAULT_LIMITS: Limits = { maxBytes: 5 * 1024 * 1024, allowed: MIMES };

const startsWith = (bytes: Uint8Array, ...signature: number[]) => signature.every((b, i) => bytes[i] === b);

// The type is read from the first bytes ("magic numbers"), never from the file name.
export function sniffMime(bytes: Uint8Array): Mime | undefined {
  if (startsWith(bytes, 0x25, 0x50, 0x44, 0x46, 0x2d)) return "application/pdf"; // %PDF-
  if (startsWith(bytes, 0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return "image/png";
  if (startsWith(bytes, 0xff, 0xd8, 0xff)) return "image/jpeg";
  if (startsWith(bytes, 0x47, 0x49, 0x46, 0x38)) return "image/gif"; // GIF8
  if (startsWith(bytes, 0x52, 0x49, 0x46, 0x46) && bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50) return "image/webp"; // RIFF....WEBP
  return undefined;
}

const BY_EXTENSION: Record<string, Mime> = {
  pdf: "application/pdf", png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp",
};
export const mimeFromName = (name: string): Mime | undefined => BY_EXTENSION[name.split(".").pop()?.toLowerCase() ?? ""];

// Base64 makes a file about a third bigger: that is the size that travels in the request.
export const base64Size = (bytes: number): number => Math.ceil(bytes / 3) * 4;

export type Verdict = { ok: boolean; mime?: Mime; problems: string[] };

export function checkUpload(name: string, bytes: Uint8Array, limits: Limits = DEFAULT_LIMITS): Verdict {
  const problems: string[] = [];
  const mime = sniffMime(bytes);
  if (bytes.length === 0) problems.push("fichier vide");
  else if (!mime) problems.push("type de fichier non reconnu");
  else if (!limits.allowed.includes(mime)) problems.push(`type refusé : ${mime}`);
  else if (mimeFromName(name) !== mime) problems.push(`le nom dit ${mimeFromName(name) ?? "inconnu"}, le contenu est ${mime}`);
  if (bytes.length > limits.maxBytes) problems.push(`trop gros : ${bytes.length} octets pour ${limits.maxBytes} permis`);
  return { ok: problems.length === 0, mime, problems };
}
