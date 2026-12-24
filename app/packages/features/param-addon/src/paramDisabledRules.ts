import type { ParamFieldSpec } from '@3da/core';

type ParamValues = Readonly<Record<string, number | string | boolean>>;

/**
 * A rule matches (the field is DISABLED) when `equals` is set and the dependency equals it,
 * or when `notEquals` is set and the dependency differs from it.
 */
export function matchesDisabledRule(
  rule: NonNullable<ParamFieldSpec['disabledWhen']>,
  values: ParamValues,
): boolean {
  const dep = values[rule.key];
  if (rule.equals !== undefined && dep === rule.equals) return true;
  if (rule.notEquals !== undefined && dep !== rule.notEquals) return true;
  return false;
}

/** Returns the reason a field is disabled for the given values, or undefined when it is editable. */
export function resolveDisabledReason(
  field: ParamFieldSpec,
  values: ParamValues,
): string | undefined {
  if (field.disabledWhen && matchesDisabledRule(field.disabledWhen, values)) {
    return field.disabledWhen.reason;
  }
  if (field.disabledWhenAny) {
    const matched = field.disabledWhenAny.find((rule) => matchesDisabledRule(rule, values));
    if (matched) return matched.reason;
  }
  return undefined;
}
