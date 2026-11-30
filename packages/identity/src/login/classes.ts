import type { ClassKey } from "keycloakify/login";

/**
 * Keycloak's pages are drawn with its own class names. These give each one ours, so a page this theme has
 * not redrawn by hand (a one-time code, a passkey to register, a session that timed out) still uses the
 * app's fields, buttons and type. The four pages people meet most are redrawn in `pages/`.
 */
const FIELD =
  "h-12 w-full rounded-field border border-input bg-transparent px-3.5 text-lead text-foreground outline-none transition-[border-color,box-shadow] duration-200 placeholder:text-subtle-foreground focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/40 aria-[invalid=true]:border-destructive disabled:opacity-50";

export const FIELD_CLASS = FIELD;
export const LABEL_CLASS = "mb-1.5 block text-caption font-medium text-foreground";
export const ERROR_CLASS = "block text-caption text-destructive";

export const classes = {
  kcFormClass: "flex flex-col gap-4",
  kcFormGroupClass: "flex flex-col gap-1.5",
  // A required field's mark sits beside its label, quietly: nearly every field here is required.
  kcLabelWrapperClass: "flex items-baseline gap-1 text-caption text-subtle-foreground",
  kcInputWrapperClass: "contents",
  kcLabelClass: "text-caption font-medium text-foreground",
  kcInputClass: FIELD,
  kcTextareaClass: `${FIELD} h-auto py-2.5`,
  kcInputErrorMessageClass: ERROR_CLASS,
  kcInputHelperTextBeforeClass: "text-caption text-muted-foreground",
  kcInputHelperTextAfterClass: "text-caption text-muted-foreground",
  kcInputGroup: "relative flex items-center [&>input]:pr-12",
  kcFormPasswordVisibilityButtonClass:
    "absolute right-1.5 flex size-9 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-hover hover:text-foreground",
  kcFormPasswordVisibilityIconShow: "kc-icon kc-icon-eye",
  kcFormPasswordVisibilityIconHide: "kc-icon kc-icon-eye-off",
  kcFormOptionsClass: "contents",
  kcFormOptionsWrapperClass: "text-center text-body text-muted-foreground [&_a]:text-foreground [&_a]:underline [&_a]:underline-offset-2",
  kcFormButtonsClass: "mt-2 flex flex-col gap-2",
  kcFormButtonsWrapperClass: "flex flex-col gap-2",
  kcButtonClass:
    "inline-flex h-12 cursor-pointer select-none items-center justify-center rounded-full px-6 text-lead font-medium transition-[background-color,color,transform,opacity] duration-200 ease-out-expo active:scale-[0.97] disabled:pointer-events-none disabled:opacity-40",
  kcButtonPrimaryClass: "bg-primary text-primary-foreground hover:bg-primary/88",
  kcButtonDefaultClass: "border border-hairline bg-transparent text-foreground hover:bg-hover",
  kcButtonSecondaryClass: "bg-secondary text-secondary-foreground hover:bg-accent",
  kcButtonBlockClass: "w-full",
  kcButtonLargeClass: "",
  kcCheckboxInputClass: "size-4 accent-[var(--primary)]",
  kcInputClassCheckbox: "flex items-center gap-2 text-body",
  kcInputClassRadio: "flex items-center gap-2 text-body",
  kcSrOnlyClass: "sr-only",
  kcSelectAuthListClass: "flex flex-col gap-2",
  kcSelectAuthListItemClass: "flex w-full cursor-pointer items-center gap-3 rounded-field border border-hairline p-3 text-left transition-colors hover:bg-hover",
  kcSelectAuthListItemHeadingClass: "text-body font-medium text-foreground",
  kcSelectAuthListItemDescriptionClass: "text-caption text-muted-foreground",
  kcSelectAuthListItemBodyClass: "flex-1",
  kcRecoveryCodesList: "grid grid-cols-2 gap-2 font-mono text-body",
} satisfies { [key in ClassKey]?: string };
