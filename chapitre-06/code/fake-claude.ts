// Stands in for `claude` in tests: prints stream-json lines and exits. The first argument chooses the scenario.
const delta = (text: string) =>
  JSON.stringify({ type: "stream_event", event: { type: "content_block_delta", delta: { type: "text_delta", text } } });
const mode = process.argv[2];
if (mode === "ok") {
  console.log(delta("Le TWR "));
  console.log(delta("neutralise."));
  console.log(JSON.stringify({ type: "result", is_error: false, result: "Le TWR neutralise." }));
  process.exit(0);
}
if (mode === "not-logged-in") {
  console.log(JSON.stringify({ type: "result", is_error: true, result: "Not logged in" }));
  process.exit(1);
}
if (mode === "crash") process.exit(3);
