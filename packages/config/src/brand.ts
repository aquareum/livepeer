import standard from "../presets/full.json" with { type: "json" };
import type { InstanceConfig } from "./generated";

/**
 * Whether an instance goes by its own name or marks and not the ones every instance starts with. Changing any one
 * of them counts, so an instance half way through a rebrand is already its owner's. Studio says its name only
 * where this is false (design decision 264).
 */
export function hasOwnBrand({ name, logo }: Pick<InstanceConfig, "name" | "logo">): boolean {
  return name !== standard.name || logo?.symbol !== standard.logo.symbol || logo?.wordmark !== standard.logo.wordmark;
}
