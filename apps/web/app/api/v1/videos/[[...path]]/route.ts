import type { NextRequest } from "next/server";

import { openAi } from "@/lib/public-api/openai-route";

export const dynamic = "force-dynamic";

/** Making video, following it and downloading it, in OpenAI's format (`docs/openai-format.md`). */
const handle = async (request: NextRequest, context: { params: Promise<{ path?: string[] }> }) => openAi(request, ["videos", ...((await context.params).path ?? [])]);

export { handle as DELETE, handle as GET, handle as POST };
