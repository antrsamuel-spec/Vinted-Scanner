import type { ProfileFilters, RuleCondition, RuleGroup, SearchProfile } from "@/types";
import { createProfile } from "./defaults";
import { newId } from "@/utils/id";

/**
 * Ready-to-run starter profiles: each is a specific, liquid resale niche with its
 * own Vinted search text, price range, brand and keyword filters, and profit
 * requirements, so "Run my searches" works without editing anything.
 *
 * Price caps are set so that the typical resale price of the niche (median of
 * similar listings + 10%) leaves a profit after buyer protection, shipping and
 * packaging. Keywords and exclusions are multilingual because Vinted titles are
 * written in the seller's language. No condition filter is set on purpose: a
 * listing whose condition the source did not report would otherwise be hidden;
 * damage words are excluded instead. They are starting points from general
 * resale knowledge; "Best profiles from your data" tunes to what you capture.
 */

const c = (metric: string, operator: RuleCondition["operator"], value: number): RuleCondition => ({ kind: "condition", id: newId("c"), metric, operator, value });
const group = (combinator: "AND" | "OR", children: RuleGroup["children"]): RuleGroup => ({ kind: "group", id: newId("g"), combinator, children });

/** Damage words in English, German, French, Spanish, Italian and Dutch. */
const DAMAGE = ["damaged", "defect", "defective", "stain", "stains", "hole", "holes", "broken", "beschadigt", "defekt", "fleck", "flecken", "loch", "tache", "taches", "trou", "abime", "dechire", "roto", "mancha", "agujero", "macchia", "buco", "rotto", "kapot", "vlek", "gat"];
/** Words that usually mark replicas or look-alikes. */
const NOT_ORIGINAL = ["replica", "fake", "rep", "dupe", "inspired", "imitation", "copy", "kopie", "nachbau", "contrefacon"];
const OUTERWEAR = ["jacket", "jacke", "veste", "blouson", "giacca", "giubbotto", "chaqueta", "chamarra", "jas", "kurtka", "coat", "mantel", "manteau", "parka", "puffer", "doudoune", "daunenjacke", "fleece", "polaire"];

export interface ProfileTemplate {
  name: string;
  description: string;
  /** Short facts shown on the template card. */
  facts: string[];
  build: () => Partial<SearchProfile>;
}

const filters = (f: Partial<ProfileFilters>): ProfileFilters => ({ ...createProfile().filters, ...f });

export const PROFILE_TEMPLATES: ProfileTemplate[] = [
  {
    name: "Levi's 501 under €20",
    description: "The most traded jeans on Vinted. Bought at up to €20, they typically resell for €30–40 and sell in every size.",
    facts: ["Search: levis 501", "€5–20", "≥ €8 net profit"],
    build: () => ({
      filters: filters({ searchText: "levis 501", brands: ["Levi's"], keywords: ["501"], excludeKeywords: DAMAGE, priceMin: 5, priceMax: 20 }),
      requirements: { minNetProfit: 8 },
      sortMode: "opportunity",
    }),
  },
  {
    name: "Carhartt jackets under €45",
    description: "Detroit, Active and other Carhartt / Carhartt WIP jackets: workwear demand is steady and good jackets resell for €70–120.",
    facts: ["Search: carhartt jacket", "€10–45", "≥ €15 net profit"],
    build: () => ({
      filters: filters({
        searchText: "carhartt jacket",
        brands: ["Carhartt", "Carhartt WIP"],
        keywords: [...OUTERWEAR, "detroit", "active jacket", "michigan", "chore"],
        excludeKeywords: DAMAGE,
        priceMin: 10,
        priceMax: 45,
      }),
      requirements: { minNetProfit: 15 },
      sortMode: "net_profit",
    }),
  },
  {
    name: "Nike Air Force 1: fresh & trending",
    description: "Air Force 1s listed in the last 48 h that are already attracting favourites (10+, or 5+ gained in 24 h). Popular pairs go fast, so act early.",
    facts: ["Search: nike air force 1", "€10–45", "≤ 48 h old", "≥ €10 net profit"],
    build: () => ({
      filters: filters({
        searchText: "nike air force 1",
        brands: ["Nike"],
        keywords: ["air force", "af1"],
        excludeKeywords: [...DAMAGE, ...NOT_ORIGINAL],
        priceMin: 10,
        priceMax: 45,
        maxListingAgeHours: 48,
      }),
      advanced: group("OR", [c("favourites", "gte", 10), c("favourites_gained_24h", "gte", 5)]),
      requirements: { minNetProfit: 10 },
      sortMode: "favourite_growth",
    }),
  },
  {
    name: "Ralph Lauren quick flips under €20",
    description: "Polos, knits and shirts from Ralph Lauren / Polo Ralph Lauren: cheap to buy, quick to sell, and typically resell for €30–45.",
    facts: ["Search: ralph lauren", "€4–20", "≥ €8 net profit"],
    build: () => ({
      filters: filters({
        searchText: "ralph lauren",
        brands: ["Ralph Lauren", "Polo Ralph Lauren", "Polo by Ralph Lauren"],
        keywords: ["polo", "pull", "pullover", "sweater", "jumper", "knit", "strick", "maglione", "jersey", "cardigan", "quarter zip", "half zip", "hoodie", "shirt", "hemd", "chemise", "camicia", "camisa", "overhemd"],
        excludeKeywords: DAMAGE,
        priceMin: 4,
        priceMax: 20,
      }),
      requirements: { minNetProfit: 8 },
      sortMode: "selling_likelihood",
    }),
  },
  {
    name: "The North Face jackets under €50",
    description: "Nuptse, puffers, fleeces and shells: high resale value (€80–180 for Nuptse), so there is room for a large margin.",
    facts: ["Search: the north face jacket", "€15–50", "≥ €15 profit, ≥ 30% margin"],
    build: () => ({
      filters: filters({
        searchText: "the north face jacket",
        brands: ["The North Face"],
        keywords: [...OUTERWEAR, "nuptse", "denali", "himalayan", "1996", "retro", "shell"],
        excludeKeywords: [...DAMAGE, ...NOT_ORIGINAL],
        priceMin: 15,
        priceMax: 50,
      }),
      requirements: { minNetProfit: 15, minMargin: 0.3 },
      sortMode: "margin",
    }),
  },
];

/**
 * General templates: no brand or search of their own; they filter everything
 * captured by your other searches and your own browsing.
 */
export const GENERAL_TEMPLATES: ProfileTemplate[] = [
  {
    name: "Top tier only (80+)",
    description: "Only listings with an opportunity score of 80 or more: strong profit, demand and evidence together.",
    facts: ["Score ≥ 80", "≥ €10 net profit"],
    build: () => ({ requirements: { minOpportunity: 80, minNetProfit: 10 }, sortMode: "opportunity" }),
  },
  {
    name: "Fresh & underpriced",
    description: "Listed in the last 48 h and priced at least 30% below similar listings: bargains that haven't been snapped up yet.",
    facts: ["≤ 48 h old", "30%+ below similar", "≥ €10 net profit"],
    build: () => ({
      filters: filters({ maxListingAgeHours: 48 }),
      advanced: group("AND", [c("discount_vs_market", "gte", 30)]),
      requirements: { minNetProfit: 10 },
      sortMode: "opportunity",
    }),
  },
  {
    name: "Cheap & wanted",
    description: "Under €20 with 10+ favourites: low risk, proven demand.",
    facts: ["≤ €20", "10+ favourites", "≥ €8 net profit"],
    build: () => ({
      filters: filters({ priceMax: 20 }),
      advanced: group("AND", [c("favourites", "gte", 10)]),
      requirements: { minNetProfit: 8 },
      sortMode: "opportunity",
    }),
  },
  {
    name: "Deep discount",
    description: "At least 40% below the median of similar listings, with a solid profit.",
    facts: ["40%+ below similar", "≥ €15 net profit"],
    build: () => ({
      advanced: group("AND", [c("discount_vs_market", "gte", 40)]),
      requirements: { minNetProfit: 15 },
      sortMode: "discount",
    }),
  },
  {
    name: "Trending now",
    description: "Gained 5+ favourites in 24 h, or 20+ favourites within 3 days of listing, and still profitable.",
    facts: ["Favourite momentum", "≥ €10 net profit"],
    build: () => ({
      advanced: group("OR", [
        c("favourites_gained_24h", "gte", 5),
        group("AND", [c("favourites", "gte", 20), { ...c("listing_age_hours", "lt", 72) }]),
      ]),
      requirements: { minNetProfit: 10 },
      sortMode: "favourite_growth",
    }),
  },
];
