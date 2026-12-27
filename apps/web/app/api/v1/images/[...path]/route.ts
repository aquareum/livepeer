import type { NextRequest } from "next/server";

import { openAi } from "@/lib/public-api/openai-route";

export const dynamic = "force-dynamic";
/** A picture is answered when it is made. */
export const maxDuration = 300;

/** Making and changing pictures, in OpenAI's format (`docs/openai-format.md`). */
const handle = async (request: NextRequest, context: { params: Promise<{ path: string[] }> }) => openAi(request, ["images", ...((await context.params).path)]);

export { handle as POST };
