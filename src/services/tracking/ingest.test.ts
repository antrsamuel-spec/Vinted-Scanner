import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { NormalizedListing } from "@/types";
import { ScoutDatabase } from "@/database/db";
import { ingestListings } from "./ingest";

let database: ScoutDatabase;
let dbName: string;

beforeEach(async () => {
  dbName = `test-${Math.random()}`;
  database = new ScoutDatabase(dbName);
  await database.open();
});
afterEach(async () => {
  database.close();
});

const T0 = Date.UTC(2026, 11, 1);
const listing = (o: Partial<NormalizedListing> = {}): NormalizedListing => ({
  platform: "vinted",
  externalId: "100",
  title: "Levi's 501",
  brand: "Levi's",
  category: "Jeans",
  condition: "good",
  price: 20,
  currency: "EUR",
  favourites: 5,
  views: null,
  images: ["https://img.example/1.jpg"],
  sellerId: "s1",
  status: "active",
  statusReported: false,
  observedAt: T0,
  source: "import-json",
  ...o,
});

describe("ingestListings", () => {
  it("creates one product and one snapshot for a new listing", async () => {
    const r = await ingestListings([listing()], database);
    expect(r.created).toBe(1);
    expect(await database.products.count()).toBe(1);
    expect(await database.snapshots.count()).toBe(1);
    const p = await database.products.get("vinted:100");
    expect(p?.brandKey).toBe("levi s");
  });

  it("updates instead of duplicating, and records history", async () => {
    await ingestListings([listing()], database);
    const r = await ingestListings([listing({ observedAt: T0 + 3_600_000, price: 17, favourites: 9 })], database);
    expect(r.updated).toBe(1);
    expect(r.created).toBe(0);
    expect(await database.products.count()).toBe(1);
    const p = (await database.products.get("vinted:100"))!;
    expect(p.price).toBe(17);
    expect(p.favourites).toBe(9);
    expect(p.firstObservedPrice).toBe(20);
    expect(p.priceChangeCount).toBe(1);
    expect(p.observationCount).toBe(2);
    expect(p.firstSeenAt).toBe(T0);
  });

  it("ignores a repeated observation at the same timestamp", async () => {
    await ingestListings([listing()], database);
    const r = await ingestListings([listing()], database);
    expect(r.repeatedObservations).toBe(1);
    expect(await database.snapshots.count()).toBe(1);
  });

  it("dedupes within a single batch", async () => {
    const r = await ingestListings([listing(), listing()], database);
    expect(r.created).toBe(1);
    expect(await database.snapshots.count()).toBe(1);
  });

  it("extends history with older imports without overwriting newer data", async () => {
    await ingestListings([listing({ observedAt: T0 + 10_000, price: 15, favourites: 12 })], database);
    await ingestListings([listing({ observedAt: T0, price: 25, favourites: 3, title: "OLD TITLE" })], database);
    const p = (await database.products.get("vinted:100"))!;
    expect(p.price).toBe(15);
    expect(p.title).toBe("Levi's 501");
    expect(p.firstSeenAt).toBe(T0);
    expect(p.firstObservedPrice).toBe(25);
    expect(await database.snapshots.count()).toBe(2);
  });

  it("never erases known fields with missing values", async () => {
    await ingestListings([listing({ description: "Nice", listedAt: T0 - 1000 })], database);
    await ingestListings([listing({ observedAt: T0 + 5000, description: undefined, listedAt: undefined, favourites: null })], database);
    const p = (await database.products.get("vinted:100"))!;
    expect(p.description).toBe("Nice");
    expect(p.listedAt).toBe(T0 - 1000);
    expect(p.favourites).toBe(5);
  });

  it("flags a re-posted listing with a new id as a duplicate", async () => {
    await ingestListings([listing()], database);
    const r = await ingestListings([listing({ externalId: "200", observedAt: T0 + 1000, price: 18 })], database);
    expect(r.duplicates).toBe(1);
    const dup = await database.products.get("vinted:200");
    expect(dup?.duplicateOf).toBe("vinted:100");
  });

  it("persists across a database close and reopen", async () => {
    await ingestListings([listing()], database);
    database.close();
    const reopened = new ScoutDatabase(dbName);
    await reopened.open();
    expect(await reopened.products.count()).toBe(1);
    expect((await reopened.products.get("vinted:100"))?.title).toBe("Levi's 501");
    reopened.close();
    database = new ScoutDatabase(dbName);
  });
});
