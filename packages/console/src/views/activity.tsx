import type { OperatorAuditEntry } from "@livepeer/api-client";
import type { ComponentType } from "react";

import { LinkSwitch } from "../components/link-switch";
import { ConsolePage, Status } from "../components/parts";
import { Table } from "../components/table";
import { When } from "../components/when";
import type { ConsoleLinkProps } from "../shell/console-shell";

/** Changes whose own names wouldn't read right: the code says operator where the console says team, or GPU operator. */
const NAMED: Readonly<Record<string, string>> = {
  setOperatorBlocked: "Block or allow GPU operator",
  setUpPasskey: "Set up a passkey",
  removePasskey: "Remove a passkey",
  revokeOperatorPhone: "Revoke console phone",
  revokeAllOperatorPhones: "Revoke every console phone",
  operator_revoke_device: "Revoke console phone",
  operator_revoke_all_devices: "Revoke every console phone",
  operator_create_invitation: "Invite to team",
  operator_revoke_invitation: "Withdraw team invitation",
  accept_operator_invitation: "Join team",
  operator_add_operator: "Add to team",
  operator_set_operator_role: "Change team role",
  operator_remove_operator: "Remove from team",
  operator_add_team_agent: "Add agent to team",
  operator_set_team_agent_status: "Pause or resume agent",
  operator_replace_team_agent_key: "Replace agent's key",
  operator_remove_team_agent: "Remove agent from team",
  operator_set_team_agent_permissions: "Change what agent can do",
  setTeamAgentPermissions: "Change what agent can do",
  agent_change: "Change on its own",
  operator_close_finding: "Mark agent's finding done",
  closeFinding: "Mark agent's finding done",
  operator_approve_proposal: "Approve agent's change",
  approveProposal: "Approve agent's change",
  decline_proposal: "Decline agent's change",
  operator_create_person_invitation: "Invite people",
  operator_revoke_person_invitation: "Withdraw invitation",
  operator_set_user_status: "Suspend or resume account",
  setUserStatus: "Suspend or resume account",
  setWorkspaceStatus: "Suspend or resume workspace",
  topUpUser: "Add credit",
  operator_top_up_user: "Add credit",
  topUpWorkspace: "Add credit to workspace",
  updateCapability: "Change model",
  operator_set_capability: "Change model",
  operator_set_capability_enabled: "Change model",
  resetCapabilities: "Reset models",
  operator_reset_capabilities: "Reset models",
  saveInstanceSettings: "Change settings",
  resetInstanceSettings: "Reset settings",
  operator_resolve_result_report: "Decide report",
  operator_resolve_report: "Decide report",
  resolveReport: "Decide report",
};

/** A change's name in words: "cancelJob" and "operator_cancel_job" are both "Cancel job". */
export function changeName(operation: string | null): string {
  if (!operation) return "Change";
  const words = NAMED[operation] ?? operation.replace(/^operator_/, "").replace(/([a-z])([A-Z])/g, "$1 $2").replace(/_/g, " ").toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

const FAILED = "failed: ";

export interface ActivityViewProps {
  entries: ReadonlyArray<OperatorAuditEntry>;
  /** Everyone with a change in the record. */
  people: ReadonlyArray<{ id: string; name: string }>;
  /** Whose changes are shown, or null for everyone's. */
  person: string | null;
  /** The names behind the ids changes were made to, where they are known. */
  names: Readonly<Record<string, string>>;
  /** Where the entries before these are, and where the newest are when these aren't them. */
  older: string | null;
  newest: string | null;
  hrefOf: (person: string | null) => string;
  Link: ComponentType<ConsoleLinkProps>;
}

const EVERYONE = "";

/** Who changed what in the console, and when, newest first. */
export function ActivityView({ entries, people, person, names, older, newest, hrefOf, Link }: ActivityViewProps) {
  const step = "text-[13px] font-medium underline underline-offset-4";
  return (
    <ConsolePage title="Activity" description="Every change made to this instance, from the console, a phone or the API. The newest 10,000 are kept.">
      {people.length > 1 || person ? (
        <div className="mb-3 overflow-x-auto">
          <LinkSwitch
            name="Changes by"
            value={person ?? EVERYONE}
            options={[{ value: EVERYONE, label: "Everyone", href: hrefOf(null) }, ...people.map(({ id, name }) => ({ value: id, label: name, href: hrefOf(id) }))]}
            Link={Link}
          />
        </div>
      ) : null}
      <Table
        caption="Changes"
        rows={entries}
        rowKey={(entry) => entry.id}
        empty={person || newest ? "No changes here." : "Nothing has been changed yet. Each change to keys, funding, models, settings and the team appears here."}
        columns={[
          { key: "at", header: "When", cell: (entry) => <When at={entry.at} />, mono: true, wide: true },
          {
            key: "who",
            header: "Who",
            cell: (entry) => (
              <span className="flex flex-col whitespace-nowrap">
                <span>{entry.user_name}</span>
                {entry.device_name ? <span className="text-[12px] text-subtle-foreground">{entry.device_name}</span> : null}
              </span>
            ),
          },
          {
            key: "what",
            header: "What",
            cell: (entry) => {
              const failed = entry.detail?.startsWith(FAILED) ?? false;
              // Some are sentences and some a word or two. In a list they all go without a full stop.
              const detail = (failed ? entry.detail?.slice(FAILED.length) : entry.detail)?.replace(/\.$/, "");
              return (
                <span className="flex flex-col">
                  <span className="flex items-center gap-2 font-medium">{changeName(entry.operation)}{failed ? <Status value="failed" /> : null}</span>
                  {detail ? <span className="break-words text-[12px] text-muted-foreground">{detail.charAt(0).toUpperCase() + detail.slice(1)}</span> : null}
                  {/* A phone has no room for the columns on either side, so what they say goes under the change. */}
                  <span className="break-words text-[12px] text-subtle-foreground md:hidden">{entry.target ? <>{names[entry.target] ?? entry.target} · </> : null}<When at={entry.at} /></span>
                </span>
              );
            },
          },
          { key: "target", header: "To", cell: (entry) => (entry.target ? names[entry.target] ?? <span className="break-all font-mono text-[12px] text-muted-foreground">{entry.target}</span> : null), wide: true },
        ]}
      />
      {older || newest ? (
        <nav aria-label="More changes" className="mt-4 flex gap-5">
          {newest ? <Link href={newest} className={step}>Newest</Link> : null}
          {older ? <Link href={older} className={step}>Older</Link> : null}
        </nav>
      ) : null}
    </ConsolePage>
  );
}
