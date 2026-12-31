import { OWN_JOBS_MAX } from "@livepeer/api-client";
import { modeOf } from "@livepeer/config";
import type { NextRequest } from "next/server";

import { api } from "@/lib/api";
import { getSession } from "@/lib/auth/session";
import { instance } from "@/lib/instance";
import { operatorApi, operatorRoleOf } from "@/lib/operator/client";
import { readJobsSearch } from "@/lib/operator/job-filter";
import { jobSheet, ownJobSheet } from "@/lib/operator/job-sheet";
import { momentsOf } from "@/lib/operator/list-filter";
import { actorNames } from "@/lib/operator/names";
import { readerZone } from "@/lib/reader-zone";
import { searchOf, sheetName, sheetResponse, zoneOf } from "@/lib/spreadsheet";

export const dynamic = "force-dynamic";

/** What the Jobs page lists, as a spreadsheet: everyone's jobs for the team, narrowed as the page is, and otherwise the person's own. */
export async function GET(request: NextRequest): Promise<Response> {
  const session = await getSession();
  if (!session) return new Response(null, { status: 404, headers: { "Cache-Control": "no-store" } });
  const zone = zoneOf(request.nextUrl.searchParams, await readerZone());
  if (!(await operatorRoleOf(session))) {
    const client = await api();
    return sheetResponse(sheetName("jobs", zone), ownJobSheet(async (limit, before) => (await client.listJobs(limit, before)).data, zone, OWN_JOBS_MAX));
  }
  const filter = readJobsSearch(searchOf(request.nextUrl.searchParams));
  const times = momentsOf(filter.when, zone);
  const [client, config] = await Promise.all([operatorApi(), instance()]);
  const names = await actorNames(client, (await client.listActors()).data);
  return sheetResponse(sheetName("jobs", zone, times), jobSheet(client, filter, times, { zone, selling: modeOf(config) === "merchant", names }));
}
