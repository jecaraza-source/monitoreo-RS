import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { itemAccounts, toMention } from "./apify.ts";
import { catalogAuthorSchema, sameAccount } from "./catalog-author.ts";
import { rssBridgeConfigSchema, rssBridgeConnector } from "./rss-bridge.ts";

const linkedX = { id: "00000000-0000-4000-a000-0000000000aa", platform: "x" as const, handle: "jesusvazque0774", name: "Jesus Vazquez" };
const linkedFb = { ...linkedX, platform: "meta" as const, handle: "https://www.facebook.com/profile.php?id=61596709958008" };
const now = new Date("2026-12-16T15:00:00Z");

describe("catalog-linked author", () => {
  it("tags the linked account's items and leaves other accounts anonymous", () => {
    const own = toMention({ id: "1", text: "Inauguramos el pozo", author: { userName: "JesusVazque0774" }, createdAt: "2026-12-16T10:00:00Z" }, now, linkedX)!;
    assert.deepEqual(own.author, { platform: "x", handle: "jesusvazque0774", displayName: null, followers: null, kind: null, vouched: false });
    const reply = toMention({ id: "2", text: "¿Y el agua?", author: { userName: "vecino_123" } }, now, linkedX)!;
    assert.equal(reply.author, null, "a reply by someone else is not attributed");
    const noAccount = toMention({ id: "3", text: "Sin cuenta en el item" }, now, linkedX)!;
    assert.equal(noAccount.author?.handle, "jesusvazque0774", "a task that reads one account: items without an account are its own");
    assert.equal(toMention({ id: "4", text: "x", author: { userName: "jesusvazque0774" } }, now)!.author, null, "without a link, never an author");
  });

  it("matches Facebook profiles by URL or id", () => {
    assert.ok(sameAccount(itemAccounts({ facebookUrl: "https://www.facebook.com/profile.php?id=61596709958008" }), linkedFb));
    assert.ok(sameAccount(["61596709958008"], linkedFb));
    assert.ok(!sameAccount(["https://www.facebook.com/otra.pagina"], linkedFb));
  });

  it("is only set by the server, with a catalog id", () => {
    assert.equal(catalogAuthorSchema.safeParse({ platform: "x", handle: "a", name: "A" }).success, false, "no id, no link");
    assert.equal(catalogAuthorSchema.safeParse({ ...linkedX, platform: "reddit" }).success, false, "only catalog platforms");
  });

  it("tags every item of a linked feed bridge", async () => {
    const feed = `<?xml version="1.0"?><rss version="2.0"><channel><title>X - jesusvazque0774</title>
      <item><title>Hoy en la colonia Centro</title><link>https://x.com/jesusvazque0774/status/1</link><guid>1</guid><pubDate>Wed, 16 Dec 2026 10:00:00 GMT</pubDate></item>
    </channel></rss>`;
    const config = rssBridgeConfigSchema.parse({ url: "https://rsshub.example.mx/twitter/user/jesusvazque0774", network: "x", author: linkedX });
    const r = await rssBridgeConnector.fetchSince({ id: "s", cursor: {}, config }, new Date("2026-12-16T00:00:00Z"), {
      fetch: (async () => new Response(feed)) as unknown as typeof fetch,
      now: () => now,
    });
    assert.equal(r.mentions[0].author?.handle, "jesusvazque0774");
  });
});
