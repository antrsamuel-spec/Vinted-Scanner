import { describe, expect, it } from "vitest";
import { normalizeRecord, parseCondition, parseMoney, parseTimestamp } from "./normalize";
import { parseCsv } from "./csv";
import { parseListingPayload } from "./importProvider";

const opts = { source: "import-json" as const, defaultCurrency: "EUR", observedAt: 1_765_000_000_000 };

describe("parseMoney", () => {
  it.each([
    ["12,50 €", 12.5],
    ["€12.50", 12.5],
    ["1.299,00", 1299],
    ["1,299.00", 1299],
    ["1,299", 1299],
    ["12,5", 12.5],
    [7, 7],
    [{ amount: "9.90", currency_code: "EUR" }, 9.9],
  ])("%s → %s", (input, expected) => {
    expect(parseMoney(input)).toBe(expected);
  });
  it("returns undefined for garbage", () => {
    expect(parseMoney("free")).toBeUndefined();
    expect(parseMoney("")).toBeUndefined();
  });
});

describe("parseCondition / parseTimestamp", () => {
  it("maps common labels in several languages and Vinted status ids", () => {
    expect(parseCondition("New with tags")).toBe("new_with_tags");
    expect(parseCondition("Très bon état")).toBe("very_good");
    expect(parseCondition("Neu ohne Etikett")).toBe("new_without_tags");
    expect(parseCondition("2")).toBe("very_good");
    expect(parseCondition("weird")).toBe("unknown");
  });
  it("accepts ISO, epoch seconds and epoch ms", () => {
    expect(parseTimestamp("2026-12-10T00:00:00Z")).toBe(Date.UTC(2026, 11, 10));
    expect(parseTimestamp(1_765_000_000)).toBe(1_765_000_000_000);
    expect(parseTimestamp(1_765_000_000_000)).toBe(1_765_000_000_000);
  });
});

describe("normalizeRecord", () => {
  it("maps aliased and nested fields", () => {
    const r = normalizeRecord(
      {
        id: 987,
        title: "Nike Air Max 90",
        brand_title: "Nike",
        price: { amount: "45.00", currency_code: "EUR" },
        favourite_count: 31,
        status: "Very good",
        photos: [{ url: "https://img.example/1.jpg" }],
        user: { id: 55, login: "anna", city: "Lyon" },
        url: "https://www.vinted.fr/items/987-nike",
        created_at_ts: 1_764_900_000,
      },
      opts,
    );
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.listing.externalId).toBe("987");
    expect(r.listing.brand).toBe("Nike");
    expect(r.listing.price).toBe(45);
    expect(r.listing.favourites).toBe(31);
    expect(r.listing.condition).toBe("very_good");
    expect(r.listing.status).toBe("active");
    expect(r.listing.statusReported).toBe(false);
    expect(r.listing.sellerId).toBe("55");
    expect(r.listing.location).toBe("Lyon");
    expect(r.listing.images).toEqual(["https://img.example/1.jpg"]);
    expect(r.listing.listedAt).toBe(1_764_900_000_000);
  });

  it("keeps missing engagement metrics as null, never 0", () => {
    const r = normalizeRecord({ title: "Plain tee", price: 5 }, opts);
    expect(r.ok && r.listing.favourites).toBeNull();
    expect(r.ok && r.listing.views).toBeNull();
    expect(r.ok && r.listing.listedAt).toBeUndefined();
  });

  it("reads explicit sold status", () => {
    const r = normalizeRecord({ title: "Bag", price: 20, is_sold: true }, opts);
    expect(r.ok && r.listing.status).toBe("sold");
    expect(r.ok && r.listing.statusReported).toBe(true);
  });

  it("rejects records without a title or price", () => {
    expect(normalizeRecord({ price: 5 }, opts).ok).toBe(false);
    expect(normalizeRecord({ title: "x" }, opts).ok).toBe(false);
    expect(normalizeRecord({ title: "x", price: -3 }, opts).ok).toBe(false);
  });

  it("extracts the item id from a URL when no id field exists", () => {
    const r = normalizeRecord({ title: "x", price: 3, link: "https://www.vinted.de/items/4455-shirt" }, opts);
    expect(r.ok && r.listing.externalId).toBe("4455");
  });
});

describe("CSV", () => {
  it("handles quotes, escaped quotes, newlines and semicolons", () => {
    const rows = parseCsv('a;b;c\n"x;1";"he said ""hi""";"line\nbreak"\n');
    expect(rows).toEqual([
      ["a", "b", "c"],
      ["x;1", 'he said "hi"', "line\nbreak"],
    ]);
  });

  it("imports a CSV payload end to end", () => {
    const csv = "id,title,price,favourites,condition,images\n1,Shirt,\"9,99\",4,Good,https://a.example/1.jpg|https://a.example/2.jpg\n2,,5,1,Good,\n";
    const res = parseListingPayload(csv, { fileName: "x.csv", defaultCurrency: "EUR", observedAt: 1 });
    expect(res.received).toBe(2);
    expect(res.listings).toHaveLength(1);
    expect(res.listings[0].price).toBe(9.99);
    expect(res.listings[0].images).toHaveLength(2);
    expect(res.rejected[0].index).toBe(1);
  });

  it("finds listing arrays and file-level timestamps in JSON payloads", () => {
    const res = parseListingPayload(JSON.stringify({ observed_at: "2026-12-01T00:00:00Z", items: [{ title: "A", price: 1 }] }), { defaultCurrency: "EUR" });
    expect(res.listings[0].observedAt).toBe(Date.UTC(2026, 11, 1));
  });

  it("throws a helpful error for invalid JSON", () => {
    expect(() => parseListingPayload("{oops", { fileName: "a.json", defaultCurrency: "EUR" })).toThrow(/Invalid JSON/);
  });
});
