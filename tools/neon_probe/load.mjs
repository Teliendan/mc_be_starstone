// Load the probe BP under Starstone's DIAG mock: imports resolve, startup registers the components.
import path from "node:path";
import { register } from "node:module";
import { pathToFileURL } from "node:url";
const mockDir = pathToFileURL(path.resolve("mods/starstone/tools/diag/mock") + "/").href;
register(mockDir + "hooks.mjs", import.meta.url);
const mock = await import(mockDir + "server.mjs");
await import(pathToFileURL(path.resolve("temp/neon-letters/out/starstone_bp/scripts/main.js")).href);
console.log("loaded; mock exports:", Object.keys(mock).length);
