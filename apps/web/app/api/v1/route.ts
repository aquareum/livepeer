import { NextResponse } from "next/server";

import { OPERATIONS } from "@/lib/public-api/operations";

/** An index of the API, readable without a key, so an agent can discover what it can do. */
export function GET() {
  return NextResponse.json({
    auth: "Authorization: Bearer <API key or device session token>",
    mcp: "/api/mcp",
    openai: { base_url: "/api/v1", endpoints: ["GET /models", "POST /images/generations", "POST /images/edits", "POST /videos", "GET /videos", "GET /videos/{id}", "GET /videos/{id}/content", "DELETE /videos/{id}"] },
    operations: OPERATIONS.map(({ name, description, method, path, input, operator, public: open }) => ({
      name,
      description,
      method,
      path: `/api/v1${path}`,
      input,
      ...(operator ? { role: "operator" } : {}),
      ...(open ? { auth: "none" } : {}),
    })),
  });
}
