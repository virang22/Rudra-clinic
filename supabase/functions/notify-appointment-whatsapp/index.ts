import { createClient } from "jsr:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function respond(status: number, body: Record<string, unknown>) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function text(value: unknown, maximumLength: number): string {
  return typeof value === "string" ? value.trim().slice(0, maximumLength) : "";
}

Deno.serve(async (request: Request) => {
  if (request.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }
  if (request.method !== "POST") {
    return respond(405, { error: "Method not allowed." });
  }

  const authorization = request.headers.get("Authorization");
  if (!authorization?.startsWith("Bearer ")) {
    return respond(401, { error: "Authentication is required." });
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const supabaseKey = Deno.env.get("SUPABASE_ANON_KEY");
  const allowedEmail = Deno.env.get("CLINIC_ALLOWED_EMAIL")?.trim().toLowerCase();
  const accessToken = Deno.env.get("WHATSAPP_ACCESS_TOKEN");
  const senderPhoneId = Deno.env.get("WHATSAPP_PHONE_NUMBER_ID");
  const recipientPhone = Deno.env.get("WHATSAPP_RECIPIENT_PHONE")?.replace(/\D/g, "");
  const templateName = Deno.env.get("WHATSAPP_TEMPLATE_NAME");
  const templateLanguage = Deno.env.get("WHATSAPP_TEMPLATE_LANGUAGE") || "en_US";
  const graphVersion = Deno.env.get("WHATSAPP_GRAPH_API_VERSION") || "v23.0";

  if (
    !supabaseUrl || !supabaseKey || !allowedEmail || !accessToken ||
    !senderPhoneId || !recipientPhone || !templateName
  ) {
    console.error("WhatsApp notification function is missing required configuration.");
    return respond(500, { error: "WhatsApp notifications are not configured." });
  }

  const supabase = createClient(supabaseUrl, supabaseKey);
  const token = authorization.slice("Bearer ".length);
  const { data: userData, error: userError } = await supabase.auth.getUser(token);
  if (userError || !userData.user) {
    return respond(401, { error: "The login session is invalid." });
  }
  if (userData.user.email?.toLowerCase() !== allowedEmail) {
    return respond(403, { error: "This account cannot send clinic notifications." });
  }

  let payload: Record<string, unknown>;
  try {
    payload = await request.json();
  } catch {
    return respond(400, { error: "A valid appointment request is required." });
  }

  const name = text(payload.name, 120);
  const phone = text(payload.phone, 30);
  const service = text(payload.service, 120);
  const preferredDate = text(payload.preferred_date, 40) || "Not specified";
  const preferredTime = text(payload.preferred_time, 20);
  const message = text(payload.message, 500) || "None";
  if (!name || !phone || !service || !preferredTime) {
    return respond(400, { error: "Name, phone, service, date, and time are required." });
  }
  if (!/^\d+$/.test(senderPhoneId) || !/^\d{8,15}$/.test(recipientPhone)) {
    return respond(500, { error: "WhatsApp phone configuration is invalid." });
  }
  if (!/^[a-z0-9_]+$/i.test(templateName) || !/^[a-z]{2}_[A-Z]{2}$/.test(templateLanguage)) {
    return respond(500, { error: "WhatsApp template configuration is invalid." });
  }

  const apiVersion = /^v\d+\.\d+$/.test(graphVersion) ? graphVersion : "v23.0";
  let whatsappResponse: Response;
  try {
    whatsappResponse = await fetch(
      `https://graph.facebook.com/${apiVersion}/${senderPhoneId}/messages`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          messaging_product: "whatsapp",
          to: recipientPhone,
          type: "template",
          template: {
            name: templateName,
            language: { code: templateLanguage },
            components: [{
              type: "body",
              parameters: [name, phone, service, preferredDate, preferredTime, message].map((value) => ({
                type: "text",
                text: value,
              })),
            }],
          },
        }),
      },
    );
  } catch (error) {
    console.error("WhatsApp Cloud API request failed:", error);
    return respond(502, { error: "Could not reach WhatsApp. The request was saved; notification failed." });
  }

  if (!whatsappResponse.ok) {
    console.error("WhatsApp Cloud API returned HTTP", whatsappResponse.status);
    return respond(502, { error: "WhatsApp rejected the notification. The request was saved; notification failed." });
  }

  return respond(200, { sent: true });
});
