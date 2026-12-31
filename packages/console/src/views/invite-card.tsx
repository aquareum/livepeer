"use client";

import type { NewOperatorInvitation, OperatorRole, OperatorTeam } from "@livepeer/api-client";
import { answered, Button, HandOver, MAKING_TITLE, MakingCard, cn, useShownOnce } from "@livepeer/ui";
import { useEffect, useState } from "react";

import { InvitationBadge } from "../components/invitation-badge";
import { PLACES, RolePicker, type Place } from "../components/role-picker";
import { When } from "../components/when";
import type { usePeopleInvitations } from "./people-invitations";

/** An invitation that was just made, and the team with it on. */
export type MadeInvitation = NewOperatorInvitation & { team: OperatorTeam };

export interface InviteCardProps {
  /** What this person may invite someone as: at least one. */
  places: readonly Place[];
  /** The form for someone who only uses the instance, and the link it made. */
  people: ReturnType<typeof usePeopleInvitations>["form"];
  /** The instance's public address. Blank to use the address the console is open at. */
  origin: string;
  invite: (role: OperatorRole) => Promise<{ ok: true; invitation: NewOperatorInvitation; team: OperatorTeam } | { ok: false; error: string }>;
  /** `badge` is where the badge is on the screen. */
  close: (made: MadeInvitation | null, badge: HTMLElement | null) => void;
}

/** Invites someone: a badge with an empty place on one half, and on the other what they join as, then the link to send. */
export function InviteCard({ places, people, origin, invite, close }: InviteCardProps) {
  const [place, setPlace] = useState<Place>(places.includes("none") ? "none" : "member");
  const [invitation, setInvitation] = useState<MadeInvitation | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Only read once a link exists, which is after a click, so the address is the browser's own.
  const made = invitation ? {
    link: `${origin || window.location.origin}${invitation.path}`,
    says: <>It lets one person join as {invitation.role === "owner" ? "an owner" : `a ${invitation.role}`}, until <When at={invitation.expires_at} />.</>,
  } : people.made;
  const once = useShownOnce(made?.link ?? null);
  const { start } = people;
  // Its form starts empty each time it is the one shown.
  useEffect(() => {
    if (place === "none") start();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `start` is made anew each time the page is drawn
  }, [place]);

  const make = async (role: OperatorRole) => {
    setBusy(true);
    setError(null);
    try {
      const result = await answered(invite(role));
      if (result.ok) setInvitation({ ...result.invitation, team: result.team });
      else setError(result.error);
    } catch (cause) {
      setError(cause instanceof Error && cause.message ? cause.message : "The invitation wasn’t made.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <MakingCard
      label="Invitation"
      busy={busy || people.busy}
      picture={<InvitationBadge role={place === "none" ? null : PLACES[place].name} />}
      onClose={(badge) => {
        if (once.mayClose()) close(invitation, badge);
      }}
    >
      {(done) => made ? (
        <HandOver
          once={once}
          title="Send this to them"
          says={made.says}
          after="Send it now. It can’t be shown again."
          loses="Not copied yet. Close anyway, and you’d have to invite again."
          copyLabel="Copy link"
          onDone={done}
        >
          <span className="select-all">{made.link}</span>
        </HandOver>
      ) : (
        <>
          <h2 tabIndex={-1} className={cn(MAKING_TITLE, "mb-4 pr-10")}>Invite someone</h2>
          {places.length < 2 ? null : (
            <RolePicker
              value={place}
              options={places}
              onChange={(next) => {
                setError(null);
                setPlace(next);
              }}
            />
          )}
          {place === "none" ? <div className="mt-4">{people.fields}</div> : (
            <>
              {error ? <p role="alert" className="mt-3 text-[13px] text-destructive">{error}</p> : null}
              <Button size="lg" variant="primary" className="mt-5 w-full" disabled={busy} onClick={() => void make(place)}>{busy ? "Making the link…" : "Make link"}</Button>
            </>
          )}
        </>
      )}
    </MakingCard>
  );
}
