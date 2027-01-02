import { adminOpenToAll, modeOf } from "@livepeer/config";
import { CustomerDetailView } from "@livepeer/console";
import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { ConsoleLink } from "@/components/console";
import { PersonDetail } from "@/components/person-detail";
import { ADMIN_PATHS, COSTS_BY_CUSTOMER } from "@/lib/admin-paths";
import { instance } from "@/lib/instance";
import { createCustomerKeyAction, revokeCustomerKeyAction, setCustomerLimitAction, setCustomerStatusAction } from "@/lib/operator/actions";
import { operatorApi } from "@/lib/operator/client";
import { customerTitle } from "@/lib/operator/page-titles";
import { operators } from "@/lib/operators";
import { consoleListsWorkspaces } from "@/lib/workspaces";

type Props = { params: Promise<{ id: string }> };

export const generateMetadata = async ({ params }: Props): Promise<Metadata> => ({ title: await customerTitle(decodeURIComponent((await params).id)) });

export default async function CustomerPage({ params }: Props) {
  const id = decodeURIComponent((await params).id);
  const config = await instance();
  const { provider } = await operatorApi();
  const back = modeOf(config) !== "merchant" ? { href: COSTS_BY_CUSTOMER, label: "Costs" } : consoleListsWorkspaces(config) ? { href: ADMIN_PATHS.workspaces, label: "Workspaces" } : { href: ADMIN_PATHS.customers, label: "Customers" };
  const customer = provider.features.customers ? await provider.customers.get(id) : null;
  if (!customer) {
    // Anyone else with an account signs in here. If they aren't a customer, their page is under Team.
    if (adminOpenToAll(config) || (await operators().operators()).some((operator) => operator.user_id === id)) redirect(`${ADMIN_PATHS.team}/${encodeURIComponent(id)}`);
    return <PersonDetail id={id} back={back} />;
  }
  const [usage, keys] = await Promise.all([provider.customers.listUsage(id, 20), provider.customers.listKeys(id)]);
  return (
    <CustomerDetailView
      customer={customer}
      usage={usage}
      keys={keys}
      selling={modeOf(config) === "merchant"}
      back={back}
      setStatus={setCustomerStatusAction.bind(null, id)}
      setLimit={setCustomerLimitAction.bind(null, id)}
      createKey={createCustomerKeyAction.bind(null, id)}
      revokeKey={revokeCustomerKeyAction.bind(null, id)}
      Link={ConsoleLink}
      sources={[{ name: "customers.get", source: "mock" }, { name: "customers.listUsage", source: "mock" }, { name: "customers.listKeys", source: "mock" }]}
    />
  );
}
