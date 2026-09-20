import {
  getAdminNotifyEmails,
  getFromAddress,
  getResendApiKey,
  sendResendEmail,
} from "@/lib/newsletter.server";
import { validateNewsletterEnv } from "@/lib/env.server";
import { jsonErrorResponse, jsonResponse } from "@/lib/api/json-response.server";
import { requireAdminAccess } from "@/lib/admin/server-access.server";

function looksLikeEmail(value: string) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

type NewsletterRecipient = { email: string; ok: boolean; error?: string; messageId?: string };

export type NewsletterTestResult =
  | { ok: true; sentAt: string; from: string; recipients: NewsletterRecipient[] }
  | { ok: false; error: string; details?: string; recipients?: NewsletterRecipient[] };

export type NewsletterStatus = {
  resendApiKeyConfigured: boolean;
  from: string;
  fromLooksValid: boolean;
  adminRecipients: string[];
  adminRecipientsValid: boolean;
  envVars: {
    RESEND_API_KEY: boolean;
    NEWSLETTER_FROM_EMAIL: boolean;
    ADMIN_NOTIFICATION_EMAILS: boolean;
  };
  configured: boolean;
  message: string;
};

export function describeNewsletterStatus(): NewsletterStatus {
  const validation = validateNewsletterEnv();
  const apiKey = getResendApiKey();
  const from = getFromAddress();
  const recipients = getAdminNotifyEmails();

  const fromAddress = from.includes("<")
    ? from.slice(from.indexOf("<") + 1, from.indexOf(">")).trim()
    : from.trim();
  const fromLooksValid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(fromAddress);
  const adminRecipientsValid =
    recipients.length > 0 && recipients.every((email) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email));
  const resendApiKeyConfigured = Boolean(apiKey);

  return {
    resendApiKeyConfigured,
    from,
    fromLooksValid,
    adminRecipients: recipients,
    adminRecipientsValid,
    envVars: {
      RESEND_API_KEY: resendApiKeyConfigured,
      NEWSLETTER_FROM_EMAIL: Boolean(process.env.NEWSLETTER_FROM_EMAIL?.trim()),
      ADMIN_NOTIFICATION_EMAILS: Boolean(process.env.ADMIN_NOTIFICATION_EMAILS?.trim()),
    },
    configured: validation.ok,
    message: validation.message,
  };
}

function requireNewsletterManager(request: Request) {
  return requireAdminAccess(request, {
    isAllowed: (permissions) => permissions.canManageNewsletter,
    unauthorizedMessage: "Unauthorized: sign in as an admin to use this endpoint.",
    forbiddenMessage: "Forbidden: newsletter management requires an admin role.",
  });
}

export async function runNewsletterTest(
  triggeredByEmail?: string | null,
): Promise<NewsletterTestResult> {
  try {
    const apiKey = getResendApiKey();
    if (!apiKey) {
      return {
        ok: false,
        error: "RESEND_API_KEY is not configured on the server.",
        details: "Set RESEND_API_KEY on Vercel (server env only, no VITE_ prefix), then redeploy.",
      };
    }

    const from = getFromAddress();
    const recipients = getAdminNotifyEmails();
    if (recipients.length === 0) {
      return {
        ok: false,
        error: "No admin notification recipients configured.",
        details: "Set ADMIN_NOTIFICATION_EMAILS (comma-separated) or rely on the defaults.",
      };
    }

    const when = new Date().toISOString();
    const subject = "[TEST] YOHRIAE newsletter notification";
    const text = [
      "This is a test notification from the YOHRIAE admin dashboard.",
      "",
      `Triggered at: ${when}`,
      `Triggered by: ${triggeredByEmail ?? "unknown admin"}`,
      "",
      "If you received this message, Resend + NEWSLETTER_FROM_EMAIL are working.",
      "Real subscriber notifications will arrive at this address.",
    ].join("\n");
    const html = `
      <div style="font-family:Arial,sans-serif;line-height:1.6;color:#0a2540;max-width:560px">
        <h2 style="color:#0a2540;margin:0 0 12px">YOHRIAE newsletter test</h2>
        <p>This is a test notification from the YOHRIAE admin dashboard.</p>
        <p><strong>Triggered at:</strong> ${when}</p>
        <p><strong>Triggered by:</strong> ${triggeredByEmail ?? "unknown admin"}</p>
        <p style="margin-top:16px;color:#666;font-size:13px">
          If you received this message, Resend + NEWSLETTER_FROM_EMAIL are working.
          Real subscriber notifications will arrive at this address.
        </p>
      </div>
    `;

    const results = await Promise.all(
      recipients.map(async (email): Promise<NewsletterRecipient> => {
        const res = await sendResendEmail({
          from,
          to: email,
          subject,
          html,
          text,
          label: `test (${email})`,
        });
        return { email, ok: res.ok, error: res.error, messageId: res.messageId };
      }),
    );

    const failed = results.filter((r) => !r.ok);
    if (failed.length === 0) {
      return { ok: true, sentAt: when, from, recipients: results };
    }

    return {
      ok: false,
      error:
        failed.length === results.length
          ? "All test emails failed to send."
          : `${failed.length} of ${results.length} test emails failed.`,
      details: failed.map((r) => `${r.email}: ${r.error ?? "unknown error"}`).join(" | "),
      recipients: results,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error("[newsletter-test] unhandled error", err);
    return { ok: false, error: "Newsletter test endpoint failed.", details: message };
  }
}

export async function respondToNewsletterStatusRequest(request: Request): Promise<Response> {
  try {
    const access = await requireNewsletterManager(request);
    if (!access.ok) {
      return jsonErrorResponse(access.error, access.status);
    }

    const status = describeNewsletterStatus();
    return jsonResponse({ ok: true, status });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return jsonErrorResponse("Newsletter status endpoint failed.", 500, message);
  }
}

export async function respondToNewsletterTestRequest(request: Request): Promise<Response> {
  if (request.method !== "POST") {
    return jsonErrorResponse("Method not allowed.", 405);
  }

  const access = await requireNewsletterManager(request);
  if (!access.ok) {
    return jsonErrorResponse(access.error, access.status);
  }

  const result = await runNewsletterTest(access.email);
  const status = result.ok ? 200 : 500;
  return jsonResponse(result as unknown as Record<string, unknown>, status);
}
