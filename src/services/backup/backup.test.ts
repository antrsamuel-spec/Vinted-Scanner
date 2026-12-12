import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ScoutDatabase } from "@/database/db";
import { capturedProductIds, clearAllData, deleteProducts, exportDatabase, restoreBackup, validateBackup } from "./backup";
import { ingestListings } from "@/services/tracking/ingest";

let database: ScoutDatabase;
beforeEach(async () => {
  database = new ScoutDatabase(`backup-${Math.random()}`);
  await database.open();
});
afterEach(() => database.close());

const seed = () =>
  ingestListings(
    [
      {
        platform: "vinted", externalId: "1", title: "Jacket", condition: "good", price: 30, currency: "EUR", favourites: 2, views: null,
        images: [], status: "active", statusReported: false, observedAt: 1000, source: "import-json",
      },
    ],
    database,
  );

describe("backup", () => {
  it("round-trips export → validate → restore (replace)", async () => {
    await seed();
    await database.watchlists.put({ id: "w1", name: "Jackets", colour: "#fff", createdAt: 1 });
    const file = await exportDatabase(database);
    expect(file.counts.products).toBe(1);
    const validated = validateBackup(JSON.stringify(file));
    await clearAllData(database);
    expect(await database.products.count()).toBe(0);
    await restoreBackup(validated, "replace", database);
    expect(await database.products.count()).toBe(1);
    expect(await database.snapshots.count()).toBe(1);
    expect((await database.watchlists.get("w1"))?.name).toBe("Jackets");
  });

  it("merge does not duplicate snapshots", async () => {
    await seed();
    const validated = validateBackup(JSON.stringify(await exportDatabase(database)));
    await restoreBackup(validated, "merge", database);
    expect(await database.snapshots.count()).toBe(1);
    expect(await database.products.count()).toBe(1);
  });

  it("rejects non-backup files and future formats", () => {
    expect(() => validateBackup("not json")).toThrow(/not valid JSON/);
    expect(() => validateBackup(JSON.stringify({ hello: 1 }))).toThrow(/not a Vinted Scout backup/);
    expect(() => validateBackup(JSON.stringify({ app: "vinted-scout", formatVersion: 99, exportedAt: "", tables: {} }))).toThrow(/newer version/);
  });

  it("skips invalid rows and unknown tables with warnings", () => {
    const v = validateBackup(
      JSON.stringify({ app: "vinted-scout", formatVersion: 1, exportedAt: "x", tables: { products: [{ id: "a", title: "t", price: 1 }, { title: "no id" }], bogus: [] } }),
    );
    expect(v.counts.products).toBe(1);
    expect(v.warnings).toHaveLength(2);
  });
});

describe("deleting listings", () => {
  const listing = (id: string, source: "extension" | "import-json", title = `Item ${id}`, observedAt = 1000) => ({
    platform: "vinted", externalId: id, title, condition: "good" as const, price: 30, currency: "EUR", favourites: 2, views: null,
    images: [], status: "active" as const, statusReported: false, observedAt, source,
  });

  it("removes a listing with all its stored data and leaves others untouched", async () => {
    await ingestListings([listing("1", "extension"), listing("2", "import-json")], database);
    await ingestListings([listing("1", "extension", "Item 1", 2000)], database);
    await database.scoreHistory.add({ productId: "vinted:1", at: 1, opportunity: 50 } as never);
    await database.ruleMatches.put({ ruleId: "r", productId: "vinted:1", firstMatchedAt: 1 } as never);
    await database.notifications.add({ dedupeKey: "k1", productId: "vinted:1", createdAt: 1, read: 0, type: "rule_match", title: "x" } as never);
    await database.saved.put({ productId: "vinted:1", status: "watching", savedAt: 1, watchlistIds: [] } as never);

    expect(await deleteProducts(["vinted:1"], database)).toBe(1);
    expect(await database.products.get("vinted:1")).toBeUndefined();
    expect(await database.snapshots.where("productId").equals("vinted:1").count()).toBe(0);
    expect(await database.scoreHistory.where("productId").equals("vinted:1").count()).toBe(0);
    expect(await database.ruleMatches.where("productId").equals("vinted:1").count()).toBe(0);
    expect(await database.notifications.where("productId").equals("vinted:1").count()).toBe(0);
    expect(await database.saved.get("vinted:1")).toBeUndefined();
    expect(await database.products.get("vinted:2")).toBeDefined();
    expect(await database.snapshots.where("productId").equals("vinted:2").count()).toBe(1);
  });

  it("un-links re-posts of a deleted listing", async () => {
    await ingestListings([listing("1", "extension", "Same jacket")], database);
    await ingestListings([listing("9", "extension", "Same jacket", 2000)], database);
    expect((await database.products.get("vinted:9"))!.duplicateOf).toBe("vinted:1");
    await deleteProducts(["vinted:1"], database);
    expect((await database.products.get("vinted:9"))!.duplicateOf).toBeUndefined();
  });

  it("selects only captured listings, optionally keeping saved ones", async () => {
    await ingestListings([listing("1", "extension"), listing("2", "extension"), listing("3", "import-json")], database);
    await database.saved.put({ productId: "vinted:2", status: "watching", savedAt: 1, watchlistIds: [] } as never);
    expect((await capturedProductIds(false, database)).sort()).toEqual(["vinted:1", "vinted:2"]);
    expect(await capturedProductIds(true, database)).toEqual(["vinted:1"]);
  });
});
