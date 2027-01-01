import { Button, EmptyState } from "@livepeer/ui";
import type { LucideIcon } from "lucide-react";

/** In place of a page that a gateway from before Studio had it still keeps to itself. */
export function OlderGateway({ icon, title, href }: { icon: LucideIcon; title: string; href: string }) {
  return <EmptyState icon={icon} title={title} body="This gateway is an older version, which doesn’t share this with Studio yet." action={<Button asChild variant="primary"><a href={href}>Open it there</a></Button>} />;
}
