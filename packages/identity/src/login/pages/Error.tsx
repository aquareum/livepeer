import { Button } from "@livepeer/ui";
import { kcSanitize } from "keycloakify/lib/kcSanitize";
import type { PageProps } from "keycloakify/login/pages/PageProps";
import { useEffect } from "react";

import { Shell, instanceName } from "../components/shell";
import type { I18n } from "../i18n";
import type { KcContext } from "../KcContext";

/** Something went wrong that the person can't fix on this page. What Keycloak says about it, and the way back. */
export default function Error({ kcContext, i18n }: PageProps<Extract<KcContext, { pageId: "error.ftl" }>, I18n>) {
  const { message, client, skipLink } = kcContext;
  const { msg, msgStr } = i18n;
  const name = instanceName(kcContext);

  useEffect(() => {
    document.title = `${msgStr("errorTitle")} · ${name}`;
  }, [msgStr, name]);

  return (
    <Shell kcContext={kcContext} title={msg("errorTitle")} lead={<span id="kc-error-message" dangerouslySetInnerHTML={{ __html: kcSanitize(message.summary) }} />}>
      {!skipLink && client?.baseUrl ? (
        <Button asChild variant="primary" size="lg" className="mt-7 w-full">
          <a id="backToApplication" href={client.baseUrl}>
            Back to {name}
          </a>
        </Button>
      ) : null}
    </Shell>
  );
}
