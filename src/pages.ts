// The browser pages (React + Tailwind, in ui/). By default Bun bundles them when the server starts;
// with --dev it serves them with hot reload; with --prebuilt it serves the files `bun run build` made.
import { existsSync } from "node:fs";
import { join, normalize } from "node:path";
import appPage from "../ui/app.html";
import playPage from "../ui/play.html";
import viewerPage from "../ui/viewer.html";

export type Home = "app" | "play";

/** Routes for Bun.serve. "/" is the admin app (`ui`) or the player start page (`serve`). */
export function pageRoutes(home: Home) {
  return {
    "/": home === "app" ? appPage : playPage,
    "/play": playPage,
    "/r/:code": playPage,
    "/r/:code/": playPage,
    "/viewer": viewerPage,
  };
}

/** Hot reload and browser console logs in the terminal with --dev; bundled and minified otherwise. */
export function devOptions(dev: boolean) {
  return dev ? { hmr: true, console: true } : false;
}

/** The same routes, served from a production build (dist/web by default). */
export function prebuiltRoutes(home: Home, dir = "dist/web") {
  if (!existsSync(join(dir, "app.html"))) throw new Error(`No production build in ${dir}. Run "bun run build" first.`);
  const page = (name: string) => () =>
    new Response(Bun.file(join(dir, name + ".html")), { headers: { "content-type": "text/html; charset=utf-8", "referrer-policy": "no-referrer" } });
  const assets = normalize(join(dir, "assets"));
  return {
    "/": page(home),
    "/play": page("play"),
    "/r/:code": page("play"),
    "/r/:code/": page("play"),
    "/viewer": page("viewer"),
    // File names carry a content hash, so they can be cached for good.
    "/assets/*": (req: Request) => {
      const path = normalize(join(dir, decodeURIComponent(new URL(req.url).pathname)));
      if (!path.startsWith(assets + "/") || !existsSync(path)) return new Response("Not found", { status: 404 });
      return new Response(Bun.file(path), { headers: { "cache-control": "public, max-age=31536000, immutable" } });
    },
  };
}
