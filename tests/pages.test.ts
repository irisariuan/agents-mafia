import { describe, expect, test } from "bun:test";
import { AppServer } from "../src/app.ts";
import { devOptions, pageRoutes } from "../src/pages.ts";
import { RoomServer } from "../src/server.ts";

// The pages are React apps bundled by Bun; these checks start a real server so the bundles are built.
async function serve(home: "app" | "play", handle: (req: Request) => Promise<Response>) {
  return Bun.serve({ port: 0, routes: pageRoutes(home), development: devOptions(false), fetch: handle });
}

describe("pages", () => {
  test("the admin app serves every page and its scripts, and the API still answers", async () => {
    const app = new AppServer({ adminKey: "k" });
    const srv = await serve("app", (req) => app.handle(req));
    try {
      for (const p of ["/", "/play", "/viewer", "/r/ABC234"]) {
        const r = await fetch(new URL(p, srv.url));
        expect(r.status).toBe(200);
        const html = await r.text();
        expect(html).toContain('<div id="root">');
        const script = /src="([^"]+\.js)"/.exec(html)?.[1];
        expect(script).toBeTruthy();
        expect((await fetch(new URL(script!, srv.url))).status).toBe(200);
        const css = /href="([^"]+\.css)"/.exec(html)?.[1];
        expect(css).toBeTruthy();
        expect(await (await fetch(new URL(css!, srv.url))).text()).toContain("--pc0");
      }
      const home = await (await fetch(srv.url)).text();
      const appJs = await (await fetch(new URL(/src="([^"]+\.js)"/.exec(home)![1]!, srv.url))).text();
      expect(appJs).toContain("Skip to main content");
      expect((await fetch(new URL("/api/admin/options", srv.url), { headers: { "x-admin-key": "k" } })).status).toBe(200);
      expect((await fetch(new URL("/nope", srv.url))).status).toBe(404);
    } finally {
      srv.stop(true);
    }
  }, 30000);

  test("serve puts the player start page at / and refuses odd paths", async () => {
    const rooms = new RoomServer();
    const srv = await serve("play", (req) => rooms.handle(req));
    try {
      expect((await fetch(srv.url)).status).toBe(200);
      expect((await fetch(new URL("/r/../etc", srv.url))).status).toBe(404);
      expect((await fetch(new URL("/i18n.js", srv.url))).status).toBe(404);
    } finally {
      srv.stop(true);
    }
  }, 30000);
});
