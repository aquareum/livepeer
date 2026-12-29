import { SETUP_BY_HAND } from "@/lib/setup-guide";

/** To the guide for setting up an instance by hand. `/setup.md` is the one an agent reads. */
export function GET() {
  return Response.redirect(SETUP_BY_HAND, 307);
}
