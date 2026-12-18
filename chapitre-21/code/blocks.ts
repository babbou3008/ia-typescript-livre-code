import type Anthropic from "@anthropic-ai/sdk";
import { sniffMime } from "./checks.ts";

// The content blocks of the Anthropic API for a file. Building them is plain data: no key, no network.
type ImageType = Anthropic.Base64ImageSource["media_type"];

export function fileBlock(bytes: Uint8Array): Anthropic.DocumentBlockParam | Anthropic.ImageBlockParam {
  const mime = sniffMime(bytes);
  const data = Buffer.from(bytes).toString("base64");
  if (mime === "application/pdf") {
    return { type: "document", source: { type: "base64", media_type: "application/pdf", data }, citations: { enabled: true } };
  }
  if (mime) return { type: "image", source: { type: "base64", media_type: mime as ImageType, data } };
  throw new Error("type de fichier non pris en charge : à refuser avant d'arriver ici");
}

// The file goes BEFORE the question, in the same user message.
export function fileMessage(bytes: Uint8Array, question: string): Anthropic.MessageParam {
  return { role: "user", content: [fileBlock(bytes), { type: "text", text: question }] };
}
