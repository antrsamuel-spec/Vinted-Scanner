import type { ProfileFilters, RuleCondition, RuleGroup, SearchProfile } from "@/types";
import { createProfile } from "./defaults";
import { newId } from "@/utils/id";

/**
 * Starter profiles: general resale heuristics to start from, not tuned to anyone's
 * data. Add keywords to a template to use it with "Run my searches"; the advanced
 * conditions are applied to whatever has been captured.
 */
const c = (metric: string, operator: RuleCondition["operator"], value: number): RuleCondition => ({ kind: "condition", id: newId("c"), metric, operator, value });
const group = (combinator: "AND" | "OR", children: RuleGroup["children"]): RuleGroup => ({ kind: "group", id: newId("g"), combinator, children });

export interface ProfileTemplate {
  name: string;
  description: string;
  build: (minProfit: number) => Partial<SearchProfile>;
}

const filters = (f: Partial<ProfileFilters>): ProfileFilters => ({ ...createProfile().filters, ...f });

export const PROFILE_TEMPLATES: ProfileTemplate[] = [
  {
    name: "Fresh & trending",
    description: "Listed in the last 24 h with 20+ favourites already, and at least your minimum net profit. Catches items people want before they sell.",
    build: (minProfit) => ({
      filters: filters({ maxListingAgeHours: 24 }),
      advanced: group("AND", [c("favourites", "gte", 20)]),
      requirements: { minNetProfit: minProfit },
      sortMode: "favourite_growth",
    }),
  },
  {
    name: "Underpriced vs. similar listings",
    description: "Priced at least 30% below the median of similar listings, with an opportunity score of 60+. The classic flip.",
    build: (minProfit) => ({
      advanced: group("AND", [c("discount_vs_market", "gte", 30)]),
      requirements: { minNetProfit: minProfit, minOpportunity: 60 },
      sortMode: "discount",
    }),
  },
  {
    name: "Quick flips under €20",
    description: "Cheap items (≤ €20) that should sell fast: selling likelihood 60+ and at least €8 net profit. Low risk, high turnover.",
    build: () => ({
      filters: filters({ priceMax: 20 }),
      requirements: { minNetProfit: 8, minSellingLikelihood: 60 },
      sortMode: "selling_likelihood",
    }),
  },
  {
    name: "High-margin finds",
    description: "Net margin of 50%+ and €20+ profit, in very good or new condition, so there is room to negotiate and still profit.",
    build: (minProfit) => ({
      filters: filters({ conditions: ["new_with_tags", "new_without_tags", "very_good"] }),
      requirements: { minNetProfit: Math.max(20, minProfit), minMargin: 0.5 },
      sortMode: "margin",
    }),
  },
  {
    name: "Momentum & price cuts",
    description: "Gained 10+ favourites in 24 h, or the price was cut by 15%+, and still profitable. Sellers who drop prices often accept offers.",
    build: (minProfit) => ({
      advanced: group("OR", [c("favourites_gained_24h", "gte", 10), c("price_drop", "gte", 15)]),
      requirements: { minNetProfit: minProfit },
      sortMode: "opportunity",
    }),
  },
];
