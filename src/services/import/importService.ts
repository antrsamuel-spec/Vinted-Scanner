import type { ImportRecord } from "@/types";
import { db, getSettings } from "@/database/db";
import { parseListingPayload } from "@/services/data-providers/importProvider";
import type { ProviderResult } from "@/services/data-providers/types";
import { ingestListings, type IngestResult } from "@/services/tracking/ingest";
import { scanner } from "@/services/scanner/scanner";

export interface ImportPreview {
  result: ProviderResult;
  fileName?: string;
}

export async function previewImport(text: string, fileName?: string, observedAt?: number): Promise<ImportPreview> {
  const settings = await getSettings();
  const result = parseListingPayload(text, { fileName, defaultCurrency: settings.general.currency, observedAt });
  return { result, fileName };
}

export async function commitImport(preview: ImportPreview): Promise<{ ingest: IngestResult; record: ImportRecord }> {
  const ingest = await ingestListings(preview.result.listings);
  const record: ImportRecord = {
    at: Date.now(),
    source: preview.result.listings[0]?.source ?? "import",
    fileName: preview.fileName,
    received: preview.result.received,
    accepted: preview.result.listings.length,
    rejected: preview.result.rejected.length,
    created: ingest.created,
    updated: ingest.updated,
    duplicates: ingest.duplicates,
    errors: preview.result.rejected.slice(0, 50).map((r) => `Record ${r.index + 1}: ${r.reason}`),
  };
  await db.imports.add(record);
  await scanner.analyseNow("import");
  return { ingest, record };
}

export const CSV_TEMPLATE = [
  "id,url,title,brand,category,subcategory,size,condition,colour,material,gender,price,currency,original_price,shipping_price,favourites,views,listed_at,observed_at,seller_id,location,status,images,description",
  '123456789,https://www.vinted.com/items/123456789,"Levi\'s 501 straight jeans",Levi\'s,Jeans,Straight,W32 L32,Very good,Blue,Denim,Men,18.00,EUR,,3.49,24,310,2026-12-10T09:30:00Z,2026-12-11T10:00:00Z,seller_1,Paris,active,https://example.com/photo1.jpg|https://example.com/photo2.jpg,"Classic fit, barely worn"',
].join("\n");

export const JSON_TEMPLATE = JSON.stringify(
  {
    observed_at: "2026-12-11T10:00:00Z",
    listings: [
      {
        id: "123456789",
        url: "https://www.vinted.com/items/123456789",
        title: "Levi's 501 straight jeans",
        brand: "Levi's",
        category: "Jeans",
        size: "W32 L32",
        condition: "Very good",
        price: 18,
        currency: "EUR",
        favourites: 24,
        views: 310,
        listed_at: "2026-12-10T09:30:00Z",
        seller_id: "seller_1",
        status: "active",
        images: ["https://example.com/photo1.jpg"],
      },
    ],
  },
  null,
  2,
);
