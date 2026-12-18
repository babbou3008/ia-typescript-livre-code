import { findUnsupportedNumbers, jsonQuantities, quantitiesOf, type Quantity } from "./checks.ts";

// Output guard of the analyst. The comparison itself is the one of chapter 24 (checks.ts, an identical copy):
// every number of the answer must exist in a source WITH THE SAME KIND (a percentage, an amount, a duration, a date).
// What is specific to this chapter is where the sources come from:
//  - a tool result is JSON: the kind of a number comes from the name of its key (`total_eur`, `twr`, `days`...), and an
//    identifier or a label gives no number at all (digits glued to an identifier, as in 3f1c2a7e-..., are not numbers);
//  - a message of the user is text: the kind comes from the unit written next to the number.
function quantitiesOfSource(source: string): Quantity[] {
  if (/^\s*[{[]/.test(source)) {
    try {
      return jsonQuantities(source);
    } catch {
      // not JSON after all: read it as text
    }
  }
  return quantitiesOf(source);
}

/** Numbers of the answer that no source explains. A fraction of a tool (`twr: 0.0251`) is read as 2.51 %, and a written
 *  number is accepted if it is the source rounded to the number of decimals it shows (the user chooses them). */
export function unsupportedNumbers(answer: string, sources: string[]): string[] {
  return findUnsupportedNumbers(answer, sources.flatMap(quantitiesOfSource), { rounding: true });
}
