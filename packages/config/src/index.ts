export type { InstanceConfig } from "./generated";
export { ConfigError, validateConfig, type ConfigIssue } from "./validate";
export { hasOwnBrand } from "./brand";
export { PRESET_NAMES, isPresetName, preset, type PresetName } from "./presets";
export { adminOpenToAll, adminPages, isRetiredPortal, mayOpenAdminPage, modeOf, pricingOf, servesStudio, takesReports, type AdminPage, type PaymentsMode } from "./mode";
export { sharedKeyLimits, type SharedKeyLimits } from "./limits";
export { DEFAULT_CONFIG_FILE, loadConfig, type LoadOptions, type LoadedConfig } from "./load";
export { filterCapabilities, isCapabilityEnabled } from "./capabilities";
export {
  capabilitiesFor,
  placeCapability,
  type CapabilityInput,
  type CapabilityKind,
  type CapabilityPlacement,
  type Surface,
} from "./surfaces";
export { colourToHex, parseColour, toHex, type Rgba } from "./colour";

export { SESSION_APPS, capabilityOf, isSessionApp, listedApp, modelOf, type SessionApp } from "./session-apps";
