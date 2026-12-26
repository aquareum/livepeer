import type { InstanceConfig } from "./generated";
import { modelOf } from "./session-apps";

function toPattern(rule: string): RegExp {
  const escaped = rule.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*");
  return new RegExp(`^${escaped}$`);
}

/**
 * Whether the instance offers a discovered app. Block wins over allow; an empty allow list
 * allows everything. A rule for a model holds for every size it is sold in.
 */
export function isCapabilityEnabled(app: string, rules: InstanceConfig["capabilities"]): boolean {
  const block = rules?.block ?? [];
  const allow = rules?.allow ?? [];
  const names = [app, modelOf(app)];
  const holds = (rule: string) => names.some((name) => toPattern(rule).test(name));
  return !block.some(holds) && (allow.length === 0 || allow.some(holds));
}

export function filterCapabilities<T extends { app: string }>(
  offerings: ReadonlyArray<T>,
  rules: InstanceConfig["capabilities"],
): T[] {
  return offerings.filter((offering) => isCapabilityEnabled(offering.app, rules));
}
