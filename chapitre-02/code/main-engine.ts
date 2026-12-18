import { chooseEngine, subscription, api } from "./engine.ts";

const ask = [{ role: "user" as const, content: "Explique le TWR." }];

// Prints the name and the first line of an error, without the machine-specific path.
const show = (label: string, e: unknown) => {
  const err = e as Error & { code?: string };
  const message = err.message.split("\n")[0].replace(/ imported from .*/, "");
  console.log(`${label}\n  -> ${err.code ?? err.name} : ${message}`);
};

// 1. The simulation replays its script in order, then runs out.
const engine = chooseEngine(["Première réponse.", "Seconde réponse."]);
console.log(await engine("s", ask));
console.log(await engine("s", ask));
try {
  await engine("s", ask);
} catch (e) {
  show("Troisième appel, script épuisé", e);
}

// 2. An unknown engine name is refused at once.
process.env.ENGINE = "mistral";
try {
  chooseEngine();
} catch (e) {
  show("ENGINE=mistral", e);
}
delete process.env.ENGINE;

// 3. Subscription engine, but the claude executable cannot be found.
process.env.CLAUDE_BIN = "claude-n-existe-pas";
try {
  await subscription("s", ask);
} catch (e) {
  show("CLAUDE_BIN=claude-n-existe-pas", e);
}

// 4. Subscription engine, but the program answers something that is not claude's JSON.
//    Here the program is node itself, which rejects the options and prints nothing on stdout.
process.env.CLAUDE_BIN = process.execPath;
try {
  await subscription("s", ask);
} catch (e) {
  show("CLAUDE_BIN=node", e);
}

// 5. API engine, but the SDK is not installed in this folder.
try {
  await api("s", ask);
} catch (e) {
  show("api sans npm install @anthropic-ai/sdk", e);
}
