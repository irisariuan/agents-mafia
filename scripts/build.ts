// Production build: bundles the browser pages (React + Tailwind, minified) into dist/web.
// Start the app on them with `bun run start` (the same as `bun run werewolf ui --prebuilt`).
// Without a build, the server bundles the pages itself when it starts, so this step is optional.
import tailwind from "bun-plugin-tailwind";
import { rm } from "node:fs/promises";

const outdir = "dist/web";
await rm(outdir, { recursive: true, force: true });
const result = await Bun.build({
  entrypoints: ["ui/app.html", "ui/play.html", "ui/viewer.html"],
  outdir,
  minify: true,
  sourcemap: "linked",
  publicPath: "/",
  naming: { entry: "[name].[ext]", chunk: "assets/[name]-[hash].[ext]", asset: "assets/[name]-[hash].[ext]" },
  plugins: [tailwind],
  define: { "process.env.NODE_ENV": JSON.stringify("production") },
});
for (const log of result.logs) console.error(log);
if (!result.success) process.exit(1);
console.log(`Built ${result.outputs.length} files into ${outdir}. Start with: bun run start`);
