import { join } from "node:path";
import { command, LocalServices, root } from "./local-services.js";

await command(join(root, "node_modules/.bin/tsc"), ["-b"]);
const services = await new LocalServices().start({ mode: "desk" });
console.log(`Ministry desk: ${services.appUrl}`);
console.log(`Inngest Dev Server: ${services.inngestUrl}`);
console.log(`Local logs: ${services.logDirectory}`);
console.log("Ctrl+C stops only these owned services and removes the temporary database.");
