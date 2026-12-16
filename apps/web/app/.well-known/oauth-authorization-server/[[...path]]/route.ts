import { NextResponse, type NextRequest } from "next/server";

import { publicOrigin } from "@/lib/public-api/instance";

export const dynamic = "force-dynamic";

/** How an agent signs someone in here (RFC 8414): registration, the page the person approves on, and where tokens come from. */
export async function GET(request: NextRequest) {
  const origin = await publicOrigin(request);
  return NextResponse.json({
    issuer: origin,
    authorization_endpoint: `${origin}/connect/approve`,
    token_endpoint: `${origin}/api/oauth/token`,
    registration_endpoint: `${origin}/api/oauth/register`,
    revocation_endpoint: `${origin}/api/oauth/revoke`,
    response_types_supported: ["code"],
    response_modes_supported: ["query"],
    grant_types_supported: ["authorization_code", "refresh_token"],
    token_endpoint_auth_methods_supported: ["none"],
    revocation_endpoint_auth_methods_supported: ["none"],
    code_challenge_methods_supported: ["S256"],
    authorization_response_iss_parameter_supported: true,
  });
}
