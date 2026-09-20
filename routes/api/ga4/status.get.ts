import { respondToGa4StatusRequest } from "../../../src/lib/api/server-api-routes.server";
import { jsonGa4UnhandledError } from "../../../src/lib/api/json-response.server";

type NitroApiEvent = {
  req: Request;
  request?: Request;
};

/** Nitro route: GET /api/ga4/status — diagnostic for GA4 env vars. */
export default async function (event: NitroApiEvent) {
  const request = event.req ?? event.request;
  if (!request) {
    return jsonGa4UnhandledError(new Error("Missing request on /api/ga4/status"));
  }
  return respondToGa4StatusRequest(request);
}
