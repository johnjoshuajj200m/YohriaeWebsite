import { z } from "zod";
import { getGa4Analytics, getGa4Credentials } from "./ga4.server";
import type { Ga4AnalyticsData, Ga4DateRange } from "./analytics.types";
import { GA_NOT_CONFIGURED, GA_SERVER_ERROR } from "./analytics-errors";
import { requireDashboardPermission } from "./server-access.server";
import { validateGa4Env } from "@/lib/env.server";

const rangeSchema = z.object({
  range: z.enum(["today", "7d", "30d", "12m"]),
});

export type AdminAnalyticsResponse =
  | { ok: true; analytics: Ga4AnalyticsData }
  | { ok: false; error: string; details?: string };

function errorMessage(error: unknown) {
  return String(error instanceof Error ? error.message : error);
}

function unhandledAnalyticsResponse(error: unknown): AdminAnalyticsResponse {
  console.error("[ga4] unhandled error", error);
  return {
    ok: false,
    error: GA_SERVER_ERROR,
    details: errorMessage(error),
  };
}

export async function runAdminAnalyticsRequest(
  range: Ga4DateRange,
  request: Request,
): Promise<AdminAnalyticsResponse> {
  try {
    console.info("[ga4] Analytics request, range:", range);

    const access = await requireDashboardPermission(
      request,
      (permissions) => permissions.canViewAnalytics,
      "Forbidden: analytics access requires an admin dashboard role.",
    );
    if (!access.ok) {
      console.error("[ga4] Analytics access denied:", access.error);
      return { ok: false, error: access.error };
    }

    const ga4Env = validateGa4Env();
    if (!ga4Env.ok) {
      console.warn("[ga4] Analytics blocked —", ga4Env.message);
      return { ok: false, error: GA_NOT_CONFIGURED, details: ga4Env.message };
    }

    const credentials = getGa4Credentials();
    if ("error" in credentials) {
      console.warn(
        "[ga4] Analytics blocked — credentials check failed:",
        credentials.error,
        credentials.details ?? "",
      );
      return { ok: false, error: credentials.error, details: credentials.details };
    }

    const gaResult = await getGa4Analytics(range);
    if (!gaResult.ok) {
      return {
        ok: false,
        error: gaResult.error,
        details: gaResult.details,
      };
    }

    console.info("[ga4] Analytics loaded for property", gaResult.data.propertyId);
    return { ok: true, analytics: gaResult.data };
  } catch (error) {
    return unhandledAnalyticsResponse(error);
  }
}

function statusForAnalyticsError(result: AdminAnalyticsResponse) {
  if (result.ok) return 200;
  if (result.error === GA_NOT_CONFIGURED) return 503;
  if (result.error === GA_SERVER_ERROR) return 500;
  if (result.error.startsWith("Unauthorized:")) return 401;
  if (result.error.startsWith("Forbidden:")) return 403;
  return 400;
}

export async function handleAdminAnalyticsHttpRequest(
  request: Request,
): Promise<{ status: number; body: AdminAnalyticsResponse }> {
  try {
    let body: unknown;
    try {
      body = await request.json();
    } catch {
      console.error("[ga4] Invalid JSON body on /api/analytics");
      return {
        status: 400,
        body: { ok: false, error: "Invalid request body." },
      };
    }

    const parsed = rangeSchema.safeParse(body);
    if (!parsed.success) {
      console.error("[ga4] Invalid range in request body");
      return {
        status: 400,
        body: { ok: false, error: "Invalid analytics date range." },
      };
    }

    const result = await runAdminAnalyticsRequest(parsed.data.range, request);
    return { status: statusForAnalyticsError(result), body: result };
  } catch (error) {
    return {
      status: 500,
      body: unhandledAnalyticsResponse(error),
    };
  }
}
