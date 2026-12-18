import Decimal from "decimal.js";
console.log("nombres flottants :", 0.1 * 3, "et", 120 * 61.42);
console.log("décimal exact     :", new Decimal("0.1").mul("3").toString(), "et", new Decimal("120").mul("61.42").toString());
