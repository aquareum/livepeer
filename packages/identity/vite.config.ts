import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { keycloakify } from "keycloakify/vite-plugin";
import { defineConfig } from "vite";

// The sign-in pages of the bundle's own identity provider, built into a Keycloak theme (a JAR) that
// deploy/images/identity/Dockerfile puts in the image. `pnpm dev` shows the pages on sample data.
export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    keycloakify({
      themeName: "livepeer",
      accountThemeImplementation: "none",
      // Keycloak 26 and newer, which is the one the image pins.
      keycloakVersionTargets: { "22-to-25": false, "all-other-versions": "livepeer-theme.jar" },
      // What the pages take from the identity service's environment each time it starts. The instance's
      // name comes from the realm.
      environmentVariables: [
        // The instance's square mark: an address a browser can load. Empty shows the name's first letter.
        { name: "IDENTITY_SYMBOL_URL", default: "" },
        // "false" shows the mark as drawn. Otherwise it is drawn in the text colour, as the app draws it.
        { name: "IDENTITY_SYMBOL_TINT", default: "true" },
        // The instance's colour overrides, as `theme` in its config: {"dark":{...},"light":{...}}.
        { name: "IDENTITY_THEME", default: "" },
        // Where someone can look around without an account: the app's address. Empty on an instance with
        // no app to look around, which offers no such way out.
        { name: "IDENTITY_BROWSE_URL", default: "" },
      ],
    }),
  ],
});
