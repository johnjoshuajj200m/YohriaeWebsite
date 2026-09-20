import { respondToNewsletterStatusRequestLazy } from "../../../src/lib/api/server-api-routes.server";
import { jsonErrorResponse } from "../../../src/lib/api/json-response.server";

type NitroApiEvent = {
  req: Request;
  request?: Request;
};

/** Nitro route: GET /api/newsletter/status — Resend config status. */
export default async function (event: NitroApiEvent) {
  const request = event.req ?? event.request;
  if (!request) {
    return jsonErrorResponse("Missing request on /api/newsletter/status", 500);
  }
  return respondToNewsletterStatusRequestLazy(request);
}
