import { redirect } from "next/navigation";

/** A model's own page is now the playground, opened on it. */
export default async function ModelPage({ params }: { params: Promise<{ app: string[] }> }) {
  redirect(`/developers/playground?model=${(await params).app.join("/")}`);
}
