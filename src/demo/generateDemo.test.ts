import { describe, expect, it } from "vitest";
import { generateDemoListings } from "./generateDemo";
import { ScoutDatabase } from "@/database/db";
import { ingestListings } from "@/services/tracking/ingest";

describe("demo generator", () => {
  it("is deterministic, fully labelled as demo, and ingests cleanly", async () => {
    const now = Date.UTC(2026, 11, 12);
    const a = generateDemoListings({ now });
    const b = generateDemoListings({ now });
    expect(a).toEqual(b);
    expect(a.every((l) => l.source === "demo" && l.platform === "demo" && l.url === undefined)).toBe(true);
    const db = new ScoutDatabase(`demo-${Math.random()}`);
    const res = await ingestListings(a, db);
    expect(res.created).toBe(240);
    db.close();
  });
});
