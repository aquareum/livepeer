/**
 * Who Keycloak is asking to confirm it is them, or null on an ordinary sign-in. It asks when an app sends
 * someone it already knows back to sign in again, as the operator console does before a change
 * (`docs/sign-in-keycloak.md`, "Asking again at the moment of a change"). The page then has no field for
 * who they are, only for proving it.
 */
export function confirmingAs(page: { usernameHidden?: boolean | undefined; auth?: { showUsername?: boolean | undefined; attemptedUsername?: string | undefined } | undefined }): string | null {
  const name = page.auth?.attemptedUsername?.trim();
  return page.usernameHidden === true && page.auth?.showUsername === true && name ? name : null;
}
