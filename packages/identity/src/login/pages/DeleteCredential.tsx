import { Button } from "@livepeer/ui";
import type { PageProps } from "keycloakify/login/pages/PageProps";
import { useEffect } from "react";

import { Shell, instanceName } from "../components/shell";
import type { I18n } from "../i18n";
import type { KcContext } from "../KcContext";

/** Taking away a passkey, asked about once. Its name is what its person knows it by, so the question is about that one. */
export default function DeleteCredential({ kcContext }: PageProps<Extract<KcContext, { pageId: "delete-credential.ftl" }>, I18n>) {
  const { url, credentialLabel } = kcContext;
  const name = instanceName(kcContext);

  useEffect(() => {
    document.title = `Remove a passkey · ${name}`;
  }, [name]);

  return (
    <Shell kcContext={kcContext} title="Remove this passkey?" lead={<>“{credentialLabel}” will stop signing you in to {name}. Your other ways to sign in stay as they are.</>}>
      <form action={url.loginAction} method="post" className="mt-7 flex flex-col gap-4">
        <Button type="submit" name="accept" id="kc-accept" value="true" variant="destructive" size="lg" className="w-full">Remove</Button>
        <button type="submit" name="cancel-aia" id="kc-decline" value="true" className="mx-auto cursor-pointer text-body text-muted-foreground transition-colors hover:text-foreground">Keep it</button>
      </form>
    </Shell>
  );
}
