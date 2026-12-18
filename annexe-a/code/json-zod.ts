import { z } from "zod";

// JSON.parse returns `any`: nothing guarantees the shape. A schema checks it once, and gives the TypeScript type.
const Order = z.object({ isin: z.string().regex(/^[A-Z]{2}[A-Z0-9]{9}\d$/), quantity: z.number().int().positive() });
type Order = z.infer<typeof Order>;

// An expected failure is returned, not thrown: the compiler forces the caller to handle both cases.
type Result<T> = { ok: true; value: T } | { ok: false; error: string };

function readOrder(text: string): Result<Order> {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { ok: false, error: "JSON illisible" };
  }
  const parsed = Order.safeParse(raw);
  return parsed.success ? { ok: true, value: parsed.data } : { ok: false, error: parsed.error.issues.map((i) => `${i.path.join(".")} : ${i.message}`).join(" ; ") };
}

for (const text of ['{"isin":"FR0000120271","quantity":5}', '{"isin":"FR0000120271","quantity":-5}', "pas du json"]) {
  const result = readOrder(text);
  console.log(result.ok ? `valide : ${result.value.quantity} x ${result.value.isin}` : `refusé : ${result.error}`);
}
