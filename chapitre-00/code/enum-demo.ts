// Mistake 2: a TypeScript feature that adds code (enum). Node only removes the types, it does not rewrite code.
enum Color {
  Red,
  Green,
}
console.log(Color.Red);
