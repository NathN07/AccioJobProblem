import { detectLanguage } from "./language";
import { extractWithHistory, hasShortPincode, missingSlotPart } from "./extractor";
import { extractWithOptionalModel } from "./model";
import { maskPii } from "./pii";
import {
  clarificationMessage,
  confirmationMessage,
  invalidPincodeMessage,
  missingPartMessage,
  noPromiseMessage,
  politeClose,
  stopConfirmation,
} from "./messages";
import type { AgentDecision } from "./outcomes";

type ExistingAddress = {
  line1?: string | null;
  city?: string | null;
  pincode?: string | null;
  landmark?: string | null;
};

export async function orchestrateCustomerReply(input: {
  text: string;
  history?: string[];
  preferredLanguage?: string | null;
  reasonCode: string;
  address?: ExistingAddress;
  customerName?: string | null;
  customerPhone?: string | null;
}): Promise<AgentDecision & { redactedInput: string }> {
  const language = detectLanguage(input.text, input.preferredLanguage);
  const masked = maskPii(input.text, {
    customerName: input.customerName,
    phone: input.customerPhone,
    addressLine1: input.address?.line1,
    city: input.address?.city,
    pincode: input.address?.pincode,
  });

  let outcome = extractWithHistory(input.text, input.history ?? [], input.address ?? {});
  if (outcome.action === "unclear") {
    try {
      const modelOutcome = await extractWithOptionalModel({
        redactedText: masked.redactedText,
        language,
        reasonCode: input.reasonCode,
        placeholders: masked.placeholders,
      });
      if (modelOutcome) outcome = modelOutcome;
    } catch {
      // A model outage must not break the conversation. Fall back to a safe
      // clarification instead of guessing or executing an action.
    }
  }

  let reply: string;
  let terminal = false;

  switch (outcome.action) {
    case "opt_out":
      reply = stopConfirmation(language);
      terminal = true;
      break;
    case "close_politely":
      reply = politeClose(language);
      terminal = true;
      break;
    case "no_promise":
      reply = noPromiseMessage(language);
      break;
    case "unclear":
    case "landmark":
    case "redirect":
      reply = clarificationMessage(language);
      break;
    default:
      reply = confirmationMessage(outcome, language);
      terminal = outcome.action === "rto_confirmed";
      break;
  }

  const missing = outcome.action === "unclear" ? missingSlotPart(input.text) : null;
  if (missing) reply = missingPartMessage(missing, language);
  if (outcome.action === "unclear" && hasShortPincode(input.text)) {
    reply = invalidPincodeMessage(language);
  }

  return {
    language,
    outcome,
    reply,
    terminal,
    redactedInput: masked.redactedText,
  };
}
