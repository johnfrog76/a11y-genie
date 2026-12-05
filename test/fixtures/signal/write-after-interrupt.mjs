// A run whose wait the signal's cleanup ends without an error, as a scan whose page load the closed browser aborts:
// the run then goes on to write its scan folder and print its lines, as it would for a page *not scanned*. Issue
// #301: once the signal is being handled, nothing is written and nothing is printed. The scans folder and the
// record to write are its two arguments. test/cli/interrupt-failure.test.ts sends it a signal.
import { readFileSync } from "node:fs";
import { installInterruptHandler, onInterrupted } from "../../../dist/interrupt.js";
import { reportFailure } from "../../../dist/refusal.js";
import { finish, writeScan } from "../../../dist/scan-command.js";

const [root, recordPath] = process.argv.slice(2);
const record = JSON.parse(readFileSync(recordPath, "utf8"));
const prepared = { root, formats: new Set(["json", "md", "html"]), json: false };

installInterruptHandler();
let end;
const waiting = new Promise((resolve) => (end = resolve));
onInterrupted(async () => {
  end();
  await new Promise((done) => setTimeout(done, 200));
});
process.stdout.write("ready\n");
setInterval(() => {}, 60_000);
try {
  await waiting;
  const folder = writeScan(prepared, record);
  finish(record, prepared, [`Wrote ${folder}`]);
} catch (error) {
  reportFailure(error);
}
