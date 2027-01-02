"use client";

import { OPERATOR_ROLE_COPY, type OperatorRole } from "@livepeer/api-client";
import { Button, Row, Section, Sheet } from "@livepeer/ui";
import { useState } from "react";

import { useAccount } from "../shell/account";
import type { Outcome } from "../workspace/shared";

export interface ProfileSettingsProps {
  name: string;
  email: string | null;
  /** Their role on the team that runs the instance. Without one, nothing is said about it. */
  teamRole: OperatorRole | null;
  signOutAction: string;
  /** Signs them out when it is done, so only a refusal comes back. */
  deleteAccount: () => Promise<Outcome | void>;
}

export function ProfileSettings({ name, email, teamRole, signOutAction, deleteAccount }: ProfileSettingsProps) {
  const stays = useAccount()?.kind === "workspace" ? " What you shared with a workspace stays there." : "";
  const [deleting, setDeleting] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const confirm = async () => {
    setBusy(true);
    setError(null);
    try {
      const refused = await deleteAccount();
      if (refused && !refused.ok) {
        setError(refused.error);
        setBusy(false);
      }
    } catch {
      setError("Your account wasn't deleted. Check your connection and try again.");
      setBusy(false);
    }
  };

  return (
    <>
      <Section title="Account">
        <Row label="Name">
          <span className="text-body text-muted-foreground">{name}</span>
        </Row>
        <Row label="Email">
          <span className="text-body text-muted-foreground">{email ?? "Not provided"}</span>
        </Row>
        {teamRole ? (
          <Row label="Role on the team">
            <span className="text-body text-muted-foreground">{OPERATOR_ROLE_COPY[teamRole].name}</span>
          </Row>
        ) : null}
      </Section>
      <form action={signOutAction} method="post" className="mb-10">
        <Button type="submit" variant="outline">Sign out</Button>
      </form>

      <Section title="Delete account" description={`Removes your account, your characters and what you've made here, and signs out every device.${stays} What is left on its balance is lost.`} card={false}>
        <Button variant="destructive" onClick={() => setDeleting(true)}>Delete account</Button>
      </Section>

      <Sheet open={deleting} onOpenChange={(open) => { setDeleting(open); if (!open) setError(null); }} title="Delete your account?" description={`Your characters, conversations and library go, every device is signed out, and what is left on its balance is lost.${stays} This can't be undone.`}>
        {error ? <p role="alert" className="mb-3 text-caption text-destructive">{error}</p> : null}
        <div className="flex gap-2">
          <Button className="flex-1" onClick={() => setDeleting(false)}>Keep my account</Button>
          <Button variant="destructive" className="flex-1" disabled={busy} onClick={confirm}>{busy ? "Deleting…" : "Delete account"}</Button>
        </div>
      </Sheet>
    </>
  );
}
