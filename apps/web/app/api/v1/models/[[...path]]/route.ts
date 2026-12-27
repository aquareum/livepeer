import type { NextRequest } from "next/server";

import { openAi } from "@/lib/public-api/openai-route";

export const dynamic = "force-dynamic";

/** The models on offer, in OpenAI's format (`docs/openai-format.md`). */
const handle = async (request: NextRequest, context: { params: Promise<{ path?: string[] }> }) => openAi(request, ["models", ...((await context.params).path ?? [])]);

export { handle as GET };
