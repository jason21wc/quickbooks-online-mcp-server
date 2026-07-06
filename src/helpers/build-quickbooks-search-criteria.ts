export interface QuickbooksFilter {
  /** Field/column name to filter on */
  field: string;
  /** Value to match against */
  value: any;
  /** Comparison operator to use (default '=') */
  operator?: string;
}

export interface AdvancedQuickbooksSearchOptions {
  /** Array of filter objects that map to QuickBooks query filters */
  filters?: QuickbooksFilter[];
  /** Alias for filters — accepted by several tool schemas */
  criteria?: QuickbooksFilter[];
  /** Sort ascending by the provided field */
  asc?: string;
  /** Sort descending by the provided field */
  desc?: string;
  /** Maximum number of rows to return */
  limit?: number;
  /** Number of rows to skip from the start of the result set */
  offset?: number;
  /** If true, only a count of rows is returned */
  count?: boolean;
  /** If true, transparently fetches all records. */
  fetchAll?: boolean;
}

/**
 * User-supplied criteria can be one of:
 *  1. A simple criteria object (e.g. { Name: 'Foo' })
 *  2. An array of objects specifying field/value/operator
 *  3. An {@link AdvancedQuickbooksSearchOptions} object that is translated to the array format expected by node-quickbooks
 */
export type QuickbooksSearchCriteriaInput =
  | Record<string, any>
  | Array<Record<string, any>>
  | AdvancedQuickbooksSearchOptions;

/**
 * Mongo-style comparison operators (used by the 8 date-range search handlers,
 * e.g. `{ TxnDate: { $gte: '2026-01-01' } }`) mapped to the operator strings
 * node-quickbooks actually understands. Passing the object through untranslated
 * produced `TxnDate = '[object Object]'` → QBO ValidationFault 4000 (confirmed
 * live 2026-07-05).
 */
const COMPARISON_OPERATORS: Record<string, string> = {
  $gt: ">",
  $gte: ">=",
  $lt: "<",
  $lte: "<=",
  $ne: "!=",
};

function isOperatorObject(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    return false;
  }
  const keys = Object.keys(value);
  return keys.length > 0 && keys.every((k) => k in COMPARISON_OPERATORS);
}

/** Expand one field into node-quickbooks `{field, value, operator}` entries. */
function fieldEntries(field: string, value: unknown): Array<Record<string, any>> {
  if (isOperatorObject(value)) {
    return Object.entries(value).map(([op, v]) => ({
      field,
      value: v,
      operator: COMPARISON_OPERATORS[op],
    }));
  }
  return [{ field, value }];
}

/**
 * Convert various input shapes into the criteria shape that `node-quickbooks` expects.
 *
 * If the input is already an object or array that `node-quickbooks` understands, it is returned untouched.
 * If the input is an {@link AdvancedQuickbooksSearchOptions} instance, it is converted to an array of
 * `{field, value, operator}` objects.
 */
export function buildQuickbooksSearchCriteria(
  input: QuickbooksSearchCriteriaInput
): Record<string, any> | Array<Record<string, any>> {
  // If the user supplied an array we assume they know what they're doing.
  if (Array.isArray(input)) {
    return input as Array<Record<string, any>>;
  }

  // If the input is a plain object that does NOT look like advanced options, forward as-is
  const possibleAdvancedKeys: (keyof AdvancedQuickbooksSearchOptions)[] = [
    "filters",
    "criteria",
    "asc",
    "desc",
    "limit",
    "offset",
    "count",
    "fetchAll",
  ];

  const inputKeys = Object.keys(input || {});
  const isAdvanced = inputKeys.some((k) =>
    possibleAdvancedKeys.includes(k as keyof AdvancedQuickbooksSearchOptions)
  );

  if (!isAdvanced) {
    // Simple criteria object. If any value is a comparison-operator object
    // ({$gte: ...}), the whole criteria must switch to array form — that is
    // the only shape node-quickbooks accepts operators in.
    const simple = input as Record<string, any>;
    if (inputKeys.some((k) => isOperatorObject(simple[k]))) {
      return inputKeys.flatMap((k) => fieldEntries(k, simple[k]));
    }
    return simple;
  }

  // At this point we treat the input as AdvancedQuickbooksSearchOptions
  const options = input as AdvancedQuickbooksSearchOptions;
  const criteriaArr: Array<Record<string, any>> = [];

  // Convert filters (accept both "filters" and "criteria" as the key)
  const filterList = options.filters ?? options.criteria;
  filterList?.forEach((f) => {
    criteriaArr.push({ field: f.field, value: f.value, operator: f.operator });
  });

  // Preserve any plain field filters that were mixed in with advanced keys.
  // Previously an object like { CustomerRef: "123", limit: 10 } was routed into
  // advanced mode by the `limit` key and every non-advanced key (CustomerRef) was
  // silently dropped — returning the first N rows of ALL records as if filtered.
  // Carry those field/value pairs through so the filter is actually applied.
  // `input` is guaranteed non-null here: a null/undefined input has no keys, so
  // isAdvanced is false and we return before this point.
  const source = input as Record<string, any>;
  for (const key of inputKeys) {
    if (!possibleAdvancedKeys.includes(key as keyof AdvancedQuickbooksSearchOptions)) {
      criteriaArr.push(...fieldEntries(key, source[key]));
    }
  }

  // Sorting
  if (options.asc) {
    criteriaArr.push({ field: "asc", value: options.asc });
  }
  if (options.desc) {
    criteriaArr.push({ field: "desc", value: options.desc });
  }

  // Pagination / meta
  if (typeof options.limit === "number") {
    criteriaArr.push({ field: "limit", value: options.limit });
  }
  if (typeof options.offset === "number") {
    criteriaArr.push({ field: "offset", value: options.offset });
  }
  if (options.count) {
    criteriaArr.push({ field: "count", value: true });
  }
  if (options.fetchAll) {
    criteriaArr.push({ field: "fetchAll", value: true });
  }

  // If nothing ended up in the array, return empty object so Quickbooks returns all items.
  return criteriaArr.length > 0 ? criteriaArr : {};
} 