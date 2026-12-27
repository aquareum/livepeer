import DefaultPage from "keycloakify/login/DefaultPage";
import { Suspense, lazy } from "react";

import { classes } from "./classes";
import { useI18n } from "./i18n";
import type { KcContext } from "./KcContext";
import Template from "./Template";

const UserProfileFormFields = lazy(() => import("keycloakify/login/UserProfileFormFields"));
const Login = lazy(() => import("./pages/Login"));
const Register = lazy(() => import("./pages/Register"));
const LoginIdpLinkConfirm = lazy(() => import("./pages/LoginIdpLinkConfirm"));
const LoginPageExpired = lazy(() => import("./pages/LoginPageExpired"));
const WebauthnRegister = lazy(() => import("./pages/WebauthnRegister"));
const DeleteCredential = lazy(() => import("./pages/DeleteCredential"));
const Error = lazy(() => import("./pages/Error"));

// One password field with a way to see it, not two to keep in step.
const doMakeUserConfirmPassword = false;

/**
 * Every page Keycloak can show while someone signs in. The ones people meet are drawn here; the rest are
 * Keycloak's own, in our card and with our classes, and never with Keycloak's stylesheet.
 */
export default function KcPage({ kcContext }: { kcContext: KcContext }) {
  const { i18n } = useI18n({ kcContext });
  const shared = { i18n, classes, Template, doUseDefaultCss: false } as const;

  return (
    <Suspense>
      {(() => {
        switch (kcContext.pageId) {
          case "login.ftl":
            return <Login kcContext={kcContext} {...shared} />;
          case "register.ftl":
            return <Register kcContext={kcContext} {...shared} UserProfileFormFields={UserProfileFormFields} doMakeUserConfirmPassword={doMakeUserConfirmPassword} />;
          case "login-idp-link-confirm.ftl":
            return <LoginIdpLinkConfirm kcContext={kcContext} {...shared} />;
          case "login-page-expired.ftl":
            return <LoginPageExpired kcContext={kcContext} {...shared} />;
          case "webauthn-register.ftl":
            return <WebauthnRegister kcContext={kcContext} {...shared} />;
          case "delete-credential.ftl":
            return <DeleteCredential kcContext={kcContext} {...shared} />;
          case "error.ftl":
            return <Error kcContext={kcContext} {...shared} />;
          default:
            return <DefaultPage kcContext={kcContext} {...shared} UserProfileFormFields={UserProfileFormFields} doMakeUserConfirmPassword={doMakeUserConfirmPassword} />;
        }
      })()}
    </Suspense>
  );
}
