import { Ledger, lossyLink, submit, submitNaive } from "./orders.ts";

// The first response is lost: the order was placed, but the caller sees a timeout and tries again.
const naive = new Ledger();
await submitNaive(lossyLink(naive, true, 1), { isin: "FR0000120271", quantity: 10 });
console.log(`sans clé stable : ${naive.orders.length} ordre(s) enregistré(s)`);

const careful = new Ledger();
const result = await submit(lossyLink(careful, true, 1), { key: "ordre-2026-11-20-001", isin: "FR0000120271", quantity: 10 });
console.log(`avec clé stable : ${careful.orders.length} ordre(s) enregistré(s), 2e envoi reconnu comme doublon : ${result.duplicate}`);
