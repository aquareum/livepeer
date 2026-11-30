import "@fontsource-variable/inter";
import "./main.css";

import { StrictMode, lazy, Suspense } from "react";
import { createRoot } from "react-dom/client";

import { KcPage } from "./kc.gen";
import { applyTheme } from "./login/theme";

// In development there is no Keycloak behind the page: `pnpm dev` shows each page on sample data.
const Preview = lazy(() => import("./preview"));

const kcContext = window.kcContext;
if (kcContext) applyTheme(kcContext.properties.IDENTITY_THEME);

createRoot(document.getElementById("root")!).render(
  <StrictMode>{kcContext ? <KcPage kcContext={kcContext} /> : import.meta.env.DEV ? <Suspense><Preview /></Suspense> : null}</StrictMode>,
);
