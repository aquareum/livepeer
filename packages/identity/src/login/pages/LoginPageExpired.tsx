import { Button } from "@livepeer/ui";
import type { PageProps } from "keycloakify/login/pages/PageProps";
import { useEffect } from "react";

import { Shell, instanceName } from "../components/shell";
import type { I18n } from "../i18n";
import type { KcContext } from "../KcContext";

/** A step left open too long, or reached with the browser's back button. Two ways on, and the likelier one first. */
export default function LoginPageExpired({ kcContext, i18n }: PageProps<Extract<KcContext, { pageId: "login-page-expired.ftl" }>, I18n>) {
  const { url } = kcContext;
  const { msg, msgStr } = i18n;
  const name = instanceName(kcContext);

  useEffect(() => {
    document.title = `${msgStr("pageExpiredTitle")} · ${name}`;
  }, [msgStr, name]);

  return (
    <Shell kcContext={kcContext} title={msg("pageExpiredTitle")} lead="Pick up where you were, or start signing in again.">
      <div className="mt-7 flex flex-col gap-2">
        <Button asChild variant="primary" size="lg" className="w-full">
          <a id="loginContinueLink" href={url.loginAction}>
            Carry on
          </a>
        </Button>
        <Button asChild variant="outline" size="lg" className="w-full">
          <a id="loginRestartLink" href={url.loginRestartFlowUrl}>
            Start again
          </a>
        </Button>
      </div>
    </Shell>
  );
}
