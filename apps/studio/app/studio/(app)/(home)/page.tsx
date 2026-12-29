import { Home } from "@/components/home";
import { addresses } from "@/lib/addresses";
import { agentModels, character, chatAvailability, instance, offerings, starters } from "@/lib/api";
import { startingGateway } from "@/lib/env";
import { returnTo } from "@/lib/paths";
import { choices, deviceAccountOf, person, reading } from "@/lib/page";

/** Seconds the browser may open this page again from the copy it has (`components/page-copies.ts`). */
export const unstable_dynamicStaleTime = 300;

type Props = { searchParams: Promise<{ with?: string | string[]; "sign-in"?: string | string[] }> };

export default async function HomePage({ searchParams }: Props) {
  // `?with=<slug>` arrives from a character's page and puts them in the composer.
  const { with: slug, "sign-in": signInFor } = await searchParams;
  const at = await addresses();
  const [{ name, sign_in, home, surfaces, content }, who, { defaults, memory }] = await Promise.all([instance(), person(), choices()]);
  const [suggestions, offered, agents, chat, found] = await reading(
    Promise.all([starters(), offerings("chat"), agentModels(), chatAvailability(), content.characters && typeof slug === "string" ? character(slug) : null]),
  );
  return (
    <Home
      starters={suggestions}
      offerings={offered}
      agentModels={agents}
      chatUnavailable={!chat.available}
      signedIn={who !== null}
      signIn={{ gateway: { url: at.instance, name }, methods: sign_in.methods, any: at.chosen, setUpFrom: at.chosen ? startingGateway() : null }}
      signInFor={typeof signInFor === "string" ? returnTo(signInFor) : null}
      connect={surfaces.mcp}
      characters={content.characters}
      cast={found && { slug: found.slug, name: found.name, image: found.image }}
      defaults={defaults}
      deviceAccount={who && (await deviceAccountOf(who))}
      memory={memory}
      backdrop={{ video: home.background_video, poster: home.background_poster, image: home.background_image, aurora: home.aurora }}
    />
  );
}
