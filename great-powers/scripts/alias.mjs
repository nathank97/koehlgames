// Lets plain Node run the TypeScript sources: "@/x" and "./x" without file endings.
import { registerHooks } from "node:module";
import { existsSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
const src = new URL("../src/", import.meta.url);
registerHooks({
  resolve(spec, ctx, next) {
    let base = null;
    if (spec.startsWith("@/")) base = new URL(spec.slice(2), src);
    else if (spec.startsWith(".") && ctx.parentURL?.startsWith("file:")) base = new URL(spec, ctx.parentURL);
    if (base) for (const end of ["", ".ts", ".tsx", "/index.ts", ".json"]) {
      const f = fileURLToPath(base) + end;
      if (existsSync(f) && /\.[a-z]+$/.test(f)) return { url: pathToFileURL(f).href, shortCircuit: true, ...(f.endsWith(".json") ? { importAttributes: { type: "json" } } : {}) };
    }
    return next(spec, ctx);
  },
});
