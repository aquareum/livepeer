import { NextResponse, type NextRequest } from "next/server";

import { RegistrationRefused, registerClient } from "@/lib/agents/clients";
import { isDesktopStudio } from "@/lib/agents/desktop-studio";
import { appAt } from "@/lib/agents/trusted";
import { sessionSecret } from "@/lib/auth/session";
import { instance } from "@/lib/instance";
import { publicOrigin } from "@/lib/public-api/instance";
import { studioCallback } from "@/lib/studio-app";

export const dynamic = "force-dynamic";

const HEADERS = { "Cache-Control": "no-store" };

/** An agent introduces itself and is given an id (RFC 7591). Nothing is stored, and it opens nothing until someone approves. */
export async function POST(request: NextRequest) {
  try {
    const origin = await publicOrigin(request);
    const { clientId, client } = registerClient(await request.json().catch(() => null), sessionSecret(), studioCallback(origin));
    // Said now, so an app its owner hasn't let in can say so before anyone signs in.
    const [redirectUri = ""] = client.redirectUris;
    const trusted = isDesktopStudio(redirectUri) ? (await instance()).surfaces.app : (await appAt(redirectUri, origin)) !== null;
    return NextResponse.json(
      { client_id: clientId, client_id_issued_at: Math.floor(Date.now() / 1000), client_name: client.name, redirect_uris: client.redirectUris, token_endpoint_auth_method: "none", grant_types: ["authorization_code", "refresh_token"], response_types: ["code"], trusted },
      { status: 201, headers: HEADERS },
    );
  } catch (cause) {
    if (!(cause instanceof RegistrationRefused)) throw cause;
    return NextResponse.json({ error: cause.code, error_description: cause.message }, { status: 400, headers: HEADERS });
  }
}
