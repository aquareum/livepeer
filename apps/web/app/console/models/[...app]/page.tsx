import { redirect } from "next/navigation";

import { ADMIN_PATHS } from "@/lib/admin-paths";

/** A model's own page is now the playground, opened on it. */
export default async function ModelPage({ params }: { params: Promise<{ app: string[] }> }) {
  redirect(`${ADMIN_PATHS.playground}?model=${(await params).app.join("/")}`);
}
