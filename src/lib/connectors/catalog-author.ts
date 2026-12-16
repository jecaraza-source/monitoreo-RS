// An unofficial source (feed bridge, Apify task) that reads ONE account of the
// catalog of verified authors can be linked to that entry. The connector then
// tags the items with that account; the database names them only while the
// catalog entry is in force (upsert_authors), so a revoked entry turns them
// back into a pseudonym. Nothing here vouches on its own.
import { z } from "zod";
import type { AuthorRef, SourceType } from "./types.ts";

export const CATALOG_PLATFORMS = ["rss", "meta", "youtube", "x", "bluesky"] as const satisfies readonly SourceType[];

/** Filled by the server from the catalog (saveSource), never typed by the user. */
export const catalogAuthorSchema = z
  .object({
    id: z.guid(),
    platform: z.enum(CATALOG_PLATFORMS),
    handle: z.string().trim().min(1).max(200),
    name: z.string().trim().max(200),
  })
  .optional();
export type CatalogAuthor = z.infer<typeof catalogAuthorSchema>;

/** The author to tag an item with: the catalog decides its name, not the connector. */
export function catalogAuthorRef(author: NonNullable<CatalogAuthor>): AuthorRef {
  return { platform: author.platform, handle: author.handle, displayName: null, followers: null, kind: null, vouched: false };
}

const normalize = (v: string) => v.trim().toLowerCase().replace(/^@/, "").replace(/\/+$/, "");

/**
 * Whether an item that names its own account belongs to the linked one. Items
 * that name no account are taken as the account's (the task reads only it); an
 * item that names a different account (a comment, a reply, a repost) is not.
 */
export function sameAccount(itemAccounts: string[], author: NonNullable<CatalogAuthor>): boolean {
  const accounts = itemAccounts.map(normalize).filter(Boolean);
  if (accounts.length === 0) return true;
  const handle = normalize(author.handle);
  return accounts.some((a) => a === handle || a.includes(handle) || (a.length >= 4 && handle.includes(a)));
}
