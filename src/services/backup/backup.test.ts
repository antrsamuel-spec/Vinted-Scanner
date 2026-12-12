import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ScoutDatabase } from "@/database/db";
import { clearAllData, exportDatabase, restoreBackup, validateBackup } from "./backup";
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
