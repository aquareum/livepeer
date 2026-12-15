import { describeService, ApiViewProvider } from "@livepeer/user-app";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";

import { Section } from "@/components/console";
import { apiTabs } from "@/lib/admin-nav";
import { instance } from "@/lib/instance";
import { developerConsole } from "@/lib/surfaces";

/** The API view in the admin. Its links stay here, and it exists while the API or the MCP server is on. */
export default async function ApiViewLayout({ children }: { children: ReactNode }) {
  const config = await instance();
  if (!developerConsole(config.surfaces)) notFound();
  return (
    <ApiViewProvider base="/admin/api">
      <Section title="API" description={describeService(config.surfaces)} tabs={apiTabs(config)}>{children}</Section>
    </ApiViewProvider>
  );
}
