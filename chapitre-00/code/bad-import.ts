// Mistake 1: a type imported like a value. The error only shows up when the file runs.
import { Engine } from "./engine.ts";

const e: Engine = async () => "x";
console.log(await e("s", []));
