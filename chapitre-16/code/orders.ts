import { EngineError, isTransient } from "./resilience.ts";

export type Order = { key: string; isin: string; quantity: number };

// The receiving side. With `honorKey`, a request that repeats a known key is recognised, not applied again.
export class Ledger {
  orders: Order[] = [];
  place(order: Order, honorKey: boolean): { id: number; duplicate: boolean } {
    const known = honorKey ? this.orders.findIndex((o) => o.key === order.key) : -1;
    if (known >= 0) return { id: known + 1, duplicate: true };
    this.orders.push(order);
    return { id: this.orders.length, duplicate: false };
  }
}

// A bad link: the request arrives and is applied, but the first `lost` responses never come back.
// The caller sees a timeout and cannot know whether the order was placed.
export function lossyLink(ledger: Ledger, honorKey: boolean, lost: number) {
  let calls = 0;
  return async (order: Order) => {
    const result = ledger.place(order, honorKey);
    if (calls++ < lost) throw new EngineError("temps limite dépassé", 408);
    return result;
  };
}

type Send = (order: Order) => Promise<{ id: number; duplicate: boolean }>;

// Naive retry: each attempt looks like a new intention (new key).
export async function submitNaive(send: Send, order: Omit<Order, "key">, retries = 3) {
  for (let attempt = 1; ; attempt++) {
    try {
      return await send({ ...order, key: `attempt-${attempt}` });
    } catch (error) {
      if (!isTransient(error) || attempt > retries) throw error;
    }
  }
}

// Careful retry: the key belongs to the intention, chosen once before the first attempt.
export async function submit(send: Send, order: Order, retries = 3) {
  for (let attempt = 1; ; attempt++) {
    try {
      return await send(order);
    } catch (error) {
      if (!isTransient(error) || attempt > retries) throw error;
    }
  }
}
