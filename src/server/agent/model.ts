import { z } from "zod";
import { readEnv } from "@/lib/env";
import { AGENT_SYSTEM_PROMPT } from "./prompts/system";
import type { AgentOutcome } from "./outcomes";

const extractionSchema = z.object({
  action: z.enum([
    "new_slot",
    "corrected_address",
    "landmark",
    "switch_to_prepaid",
    "rto_confirmed",
    "close_politely",
    "redirect",
    "no_promise",
    "opt_out",
    "unclear",
  ]),
  date: z.string().optional(),
  slot: z.enum(["morning", "afternoon", "evening"]).optional(),
  line1: z.string().optional(),
  landmark: z.string().optional(),
  city: z.string().optional(),
  pincode: z.string().optional(),
  reason: z.string().optional(),
});

export async function extractWithOptionalModel(input: {
  redactedText: string;
  language: string;
  reasonCode: string;
  placeholders: Record<string, string>;
}): Promise<AgentOutcome | null> {
  const env = readEnv();
  if (env.LLM_PROVIDER === "mock") return null;
  if (env.LLM_PROVIDER !== "openai") return null;
  if (!env.LLM_API_KEY || !env.LLM_MODEL) {
    throw new Error("LLM_API_KEY and LLM_MODEL are required for the OpenAI provider.");
  }

  // Only redactedText is sent to the model. The placeholders map is local and
  // is deliberately not included in the request body.
  const response = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: {
      Authorization: "Bearer " + env.LLM_API_KEY,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: env.LLM_MODEL,
      temperature: 0,
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: AGENT_SYSTEM_PROMPT },
        {
          role: "user",
          content:
            "Language: " +
            input.language +
            "\nNDR reason: " +
            input.reasonCode +
            "\nCustomer message (PII masked): " +
            input.redactedText +
            "\nReturn JSON with action and only fields clearly supported by the message.",
        },
      ],
    }),
  });

  if (!response.ok) {
    throw new Error("The configured language model returned HTTP " + response.status);
  }

  const payload = (await response.json()) as {
    choices?: Array<{ message?: { content?: string | null } }>;
  };
  const content = payload.choices?.[0]?.message?.content;
  if (!content) return null;

  let raw: unknown;
  try {
    raw = JSON.parse(content);
  } catch {
    return null;
  }

  const parsed = extractionSchema.safeParse(raw);
  if (!parsed.success) return null;

  const item = parsed.data;
  const restore = (value?: string) => {
    if (!value) return value;
    return Object.entries(input.placeholders).reduce(
      (text, [token, original]) => text.replaceAll(token, original),
      value,
    );
  };

  switch (item.action) {
    case "new_slot":
      if (!item.date || !item.slot) return null;
      return { action: "new_slot", date: item.date, slot: item.slot };
    case "corrected_address":
      if (!item.line1 || !item.landmark || !item.city || !item.pincode) return null;
      return {
        action: "corrected_address",
        line1: restore(item.line1) ?? item.line1,
        landmark: restore(item.landmark) ?? item.landmark,
        city: restore(item.city) ?? item.city,
        pincode: restore(item.pincode) ?? item.pincode,
      };
    case "landmark":
      if (!item.landmark) return null;
      return { action: "landmark", landmark: restore(item.landmark) ?? item.landmark };
    case "rto_confirmed":
      return { action: "rto_confirmed", reason: item.reason ?? "Customer requested return." };
    case "switch_to_prepaid":
      return { action: "switch_to_prepaid" };
    case "close_politely":
      return { action: "close_politely" };
    case "redirect":
      return { action: "redirect" };
    case "no_promise":
      return { action: "no_promise" };
    case "opt_out":
      return { action: "opt_out" };
    default:
      return null;
  }
}
