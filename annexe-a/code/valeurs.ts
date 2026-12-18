const positions = [
  { isin: "FR0000120271", name: "TotalEnergies", quantity: 100, price: 61.42 },
  { isin: "FR0000131104", name: "BNP Paribas", quantity: 50, price: 72.1 },
];

// map transforms, filter keeps, reduce folds everything into one value
const values = positions.map((p) => ({ name: p.name, value: p.quantity * p.price }));
const big = values.filter((v) => v.value > 5000);
const total = values.reduce((sum, v) => sum + v.value, 0);
console.log(values, big.length, total);

// destructuring, default value, nullish operators
const { name, comment = "aucun" } = positions[0] as { name: string; comment?: string };
const missing: { rate?: number } = {};
console.log(name, comment, missing.rate ?? "pas de taux", missing.rate?.toFixed(2));

// a Map keeps one entry per key; an ISO text is the format to store a date
const byIsin = new Map(positions.map((p) => [p.isin, p]));
console.log(byIsin.get("FR0000131104")?.name, new Date("2026-11-20").toISOString());

// floating-point numbers are approximations (chapter 7)
console.log(0.1 + 0.2, 0.1 + 0.2 === 0.3, 120 * 61.42);
