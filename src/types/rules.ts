/** Custom rule engine types. */

export type MetricType = "number" | "currency" | "percent" | "hours" | "text" | "enum" | "boolean";

export type NumberOperator = "gt" | "gte" | "lt" | "lte" | "eq" | "between";
export type TextOperator = "contains" | "not_contains" | "equals" | "in" | "not_in" | "matches_any_word";
export type AvailabilityOperator = "is_available" | "is_unavailable";
export type BooleanOperator = "is_true" | "is_false";
export type RuleOperator = NumberOperator | TextOperator | AvailabilityOperator | BooleanOperator;

export interface RuleCondition {
  kind: "condition";
  id: string;
  metric: string;
  operator: RuleOperator;
  /** Number for numeric metrics (percent metrics use whole percent, e.g. 30 = 30%). */
  value?: number | string | string[];
  value2?: number;
  negate?: boolean;
}

export interface RuleGroup {
  kind: "group";
  id: string;
  combinator: "AND" | "OR";
  negate?: boolean;
  children: RuleNode[];
}

export type RuleNode = RuleCondition | RuleGroup;

export interface RuleActions {
  markHighPriority: boolean;
  addToOpportunities: boolean;
  notify: boolean;
}

export interface CustomRule {
  id: string;
  name: string;
  description: string;
  enabled: boolean;
  /** If set, the rule only applies to products matching this profile. */
  profileId?: string;
  root: RuleGroup;
  actions: RuleActions;
  createdAt: number;
  updatedAt: number;
}

/** Three-valued logic result. */
export type Tri = true | false | "unknown";

export interface RuleEvaluation {
  result: Tri;
  /** Metrics that were unavailable and blocked a decision. */
  missingMetrics: string[];
}

export interface RuleMatch {
  ruleId: string;
  productId: string;
  firstMatchedAt: number;
  lastMatchedAt: number;
}
