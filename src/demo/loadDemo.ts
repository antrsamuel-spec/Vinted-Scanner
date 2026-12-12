import { ingestListings } from "@/services/tracking/ingest";
import { scanner } from "@/services/scanner/scanner";
import { db } from "@/database/db";
import { generateDemoListings } from "./generateDemo";

/** Loads the synthetic demo dataset. Only ever called from an explicit user action. */
export async function loadDemoData(): Promise<number> {
  const listings = generateDemoListings();
  const res = await ingestListings(listings);
  await db.imports.add({
    at: Date.now(),
    source: "demo",
    fileName: "Synthetic demo dataset",
    received: listings.length,
    accepted: listings.length,
    rejected: 0,
    created: res.created,
    updated: res.updated,
    duplicates: res.duplicates,
    errors: [],
  });
  await scanner.analyseNow("import");
  return res.created;
}
