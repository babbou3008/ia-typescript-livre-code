// Hypothetical figures, to show the arithmetic: if each step succeeds with probability p, independently
// of the others, a chain of n steps succeeds with probability p to the power n.
const probabilities = [0.99, 0.95, 0.9];
const lengths = [1, 3, 6, 10];
console.log("fiabilité par étape".padEnd(22) + lengths.map((n) => `${n} étape${n > 1 ? "s" : ""}`.padStart(10)).join(""));
for (const p of probabilities) {
  console.log(`${(p * 100).toFixed(0)} %`.padEnd(22) + lengths.map((n) => `${(p ** n * 100).toFixed(1)} %`.padStart(10)).join(""));
}
