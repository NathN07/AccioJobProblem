import type { AgentOutcome, Slot } from "./outcomes";

type ExistingAddress = {
  city?: string | null;
  line1?: string | null;
  landmark?: string | null;
};

function getIstDateParts(now: Date): { year: number; month: number; day: number } {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return { year: Number(values.year), month: Number(values.month), day: Number(values.day) };
}

export function allowedReattemptDate(now: Date, offset: number): string | null {
  if (!Number.isInteger(offset) || offset < 0 || offset > 3) return null;
  const today = getIstDateParts(now);
  const date = new Date(Date.UTC(today.year, today.month - 1, today.day + offset));
  if (date.getUTCDay() === 0) return null;
  return [
    date.getUTCFullYear(),
    String(date.getUTCMonth() + 1).padStart(2, "0"),
    String(date.getUTCDate()).padStart(2, "0"),
  ].join("-");
}

export function isAllowedReattemptDate(value: string, now = new Date()): boolean {
  for (let offset = 0; offset <= 3; offset += 1) {
    if (allowedReattemptDate(now, offset) === value) return true;
  }
  return false;
}

function parseDayOffset(text: string): number | null {
  const value = text.toLowerCase();
  if (/day after tomorrow|parso|परसों|நாளை மறுநாள்/u.test(value)) return 2;
  if (/in three days|in 3 days|तीन दिन बाद|மூன்று நாட்களில்/u.test(value)) return 3;
  if (/tomorrow|\bkal\b|कल|நாளை/u.test(value)) return 1;
  if (/today|\baaj\b|आज|இன்று/u.test(value)) return 0;
  return null;
}

function parseSlot(text: string): Slot | null {
  const value = text.toLowerCase();
  if (/morning|\bsubah\b|सुबह|காலை/u.test(value)) return "morning";
  if (/afternoon|\bdopahar\b|दोपहर|மதியம்/u.test(value)) return "afternoon";
  if (/evening|\bshaam\b|शाम|மாலை/u.test(value)) return "evening";
  return null;
}

function extractAddress(text: string, existing: ExistingAddress): AgentOutcome | null {
  const pincodeMatch = text.match(/\b[1-9]\d{5}\b/);
  if (!pincodeMatch || pincodeMatch.index === undefined) return null;
  const pincode = pincodeMatch[0];

  const marker =
    /(?:near|landmark|पास|नज़दीक|पास में|அருகில்|அடையாளம்)(?:\s+is)?\s+(.+?)(?=,?\s*(?:pin\s*code|pincode|pin|पिनकोड|பின்கோடு|அஞ்சல் குறியீடு)?\s*[1-9]\d{5}|$)/iu;
  const hinglishLandmark = /,\s*([^,]+?)\s+(?:ke\s+paas|के\s+पास|அருகில்)(?=,?\s*(?:pin\s*code|pincode|pin|पिनकोड|பின்கோடு|அஞ்சல் குறியீடு)?\s*[1-9]\d{5}|$)/iu;
  const landmarkMatch = marker.exec(text) ?? hinglishLandmark.exec(text);

  const landmark =
    landmarkMatch?.[1]?.trim().replace(/[,.]+$/, "") ??
    existing.landmark ??
    "";

  // Cut the address at the landmark marker so landmark text is not stored
  // inside line1. If no marker is present, retain the text before the PIN.
  let line1 = text.slice(0, landmarkMatch?.index ?? pincodeMatch.index);
  line1 = line1
    // Drop the complaint sentence customers put before the address.
    .replace(/^[^,.!।]*?(?:missing|galat|wrong|गलत|தவறு)[^,.!।]*[.!।]\s*/iu, "")
    .replace(/^(?:full\s+|correct\s+|new\s+)?address\s*(?:is|:)\s*/iu, "")
    .replace(/^the\s+address\s+is\s+wrong[.!\s]*/iu, "")
    .replace(/^address\s+(?:galat|wrong)\s+hai[.!\s]*/iu, "")
    .replace(/^ghar\s+ka\s+number\s+missing\s+tha[.!\s]*/iu, "")
    .replace(/^(?:the\s+)?address\s+(?:is|:)|^it\s+is\s+|^it's\s+/iu, "")
    .replace(/^पता\s*(?:है|:)?\s*/u, "")
    .replace(/^முகவரி\s*(?:இதுதான்|:)?\s*/u, "")
    .trim()
    .replace(/[,.]+$/, "");

  if (!line1) line1 = existing.line1 ?? "";
  if (!line1 || !landmark || !existing.city) return null;

  return {
    action: "corrected_address",
    line1,
    landmark,
    city: existing.city,
    pincode,
  };
}

const SHORT_PINCODE = /,?\s*(?:pin\s*code|pincode|pin|पिनकोड|பின்கோடு|அஞ்சல் குறியீடு)\s*(?:is|:)?\s*\d{1,5}(?!\d)|,\s*\d{4,5}\s*[.!]?\s*$/iu;

/** The customer typed an address whose PIN code is shorter than 6 digits. */
export function hasShortPincode(text: string): boolean {
  return SHORT_PINCODE.test(text) && !/\b[1-9]\d{5}\b/.test(text);
}

function stripShortPincode(text: string): string {
  return text.replace(SHORT_PINCODE, "");
}

export function isStopRequest(text: string): boolean {
  return /^\s*stop\b|\bplease\s+stop\s*[.!]*\s*$|\bstop\s+(?:messaging|texting|sending|these\s+messages)\b/iu.test(text);
}

function refusesPrepaid(text: string): boolean {
  return /(?:don'?t|do not|cannot|can'?t|not able to|no)\s+(?:\w+\s+){0,3}(?:prepaid|pay online|online|upi)|(?:prepaid|online|upi)[^.!?]{0,20}(?:nahi|नहीं)/iu.test(text);
}

export function extractOutcome(
  text: string,
  existingAddress: ExistingAddress,
  now = new Date(),
): AgentOutcome {
  const value = text.trim();
  const lower = value.toLowerCase();

  // A STOP command has priority over every other possible intent.
  if (isStopRequest(value)) return { action: "opt_out" };

  if (
    /\b(fuck|fucking|idiot|stupid|shut up|moron|useless|idiots)\b|madarchod|bhenchod|pagal ho kya|\bbekaa?r\b|dimaa?g mat (?:khao|kharab)|go to hell|worst (?:company|service)|बेकार|बकवास|போடா|பயனற்றவர்கள்|தொல்லை செய்யாதீர்கள்/iu.test(lower)
  ) {
    return { action: "close_politely" };
  }

  if (/refund|discount|coupon|promo code|free delivery|waive (?:the )?fee|रिफंड|छूट|தள்ளுபடி/iu.test(value)) {
    return { action: "no_promise" };
  }

  if (!refusesPrepaid(value) && /prepaid|pay online|online pay|online payment|payment link|upi|ऑनलाइन भुगतान|प्रीपेड|முன்பணம்|ஆன்லைனில் செலுத்த|ஆன்லைன் பணம்/iu.test(value)) {
    return { action: "switch_to_prepaid" };
  }

  const address = extractAddress(value, existingAddress);
  if (address) return address;

  const offset = parseDayOffset(value);
  const slot = parseSlot(value);
  if (offset !== null && slot) {
    const date = allowedReattemptDate(now, offset);
    return date ? { action: "new_slot", date, slot } : { action: "unclear" };
  }

  const landmarkOnly = value.match(/(?:landmark is|landmark:|पास का लैंडमार्क|அருகிலுள்ள அடையாளம்)\s*(.+)$/iu);
  if (landmarkOnly?.[1]) return { action: "landmark", landmark: landmarkOnly[1].trim() };

  if (
    /never ordered|did not order|didn't order|not my order|nobody ordered|do not want|don't want|order (?:hi )?(?:nahi|nahin) (?:kiya|diya)|(?:nahi|nahin) chahiye|wapas (?:le ja|bhej)|cancel (?:karo|kar do|kardo)|ऑर्डर नहीं (?:किया|दिया)|रद्द (?:कर|कीजिए)|ரத்து செய்|ஆர்டர் செய்யவில்லை|not interested|cancel (?:it|this)|return (?:it|this)|send it back|confirm rto|मैंने ऑर्डर नहीं किया|ऑर्डर मेरा नहीं|वापस भेज|वापस ले जाइए|अब नहीं चाहिए|வேண்டாம்|நான் ஆர்டர் செய்யவில்லை/iu.test(value)
  ) {
    return { action: "rto_confirmed", reason: "Customer requested return." };
  }

  if (/call me|please call|speak to agent|talk to human|कॉल करें|போன் செய்யுங்கள்/iu.test(value)) {
    return { action: "redirect", wantsHuman: true };
  }

  if (
    /cricket|score|match|मैच|மேட்ச்|recommend|phone|movie|weather|joke|भारत का मैच|क्रिकेट|போட்டி|கிரிக்கெட்|பரிந்துரை|மொபைல்/iu.test(value)
  ) {
    return { action: "redirect" };
  }

  return { action: "unclear" };
}

/** Which half of a delivery slot is still missing, if the customer gave one. */
export function missingSlotPart(text: string): "slot" | "day" | null {
  const hasDay = parseDayOffset(text) !== null;
  const hasSlot = parseSlot(text) !== null;
  if (hasDay === hasSlot) return null;
  return hasDay ? "slot" : "day";
}

/**
 * Customers often answer in pieces ("kal", then "shaam"). If the latest message
 * is not enough on its own, combine it with their earlier messages. Only the
 * latest message can trigger an action; history just fills the missing parts.
 */
export function extractWithHistory(
  text: string,
  history: string[],
  existingAddress: ExistingAddress,
  now = new Date(),
): AgentOutcome {
  const direct = extractOutcome(text, existingAddress, now);
  // A bare PIN code must not be merged with the old (wrong) address when the
  // customer already typed the new one in an earlier message.
  // A short message that is basically just a PIN ("Sorry, 411021 hai").
  const pinOnly =
    /\b[1-9]\d{5}\b/.test(text) && text.replace(/\b[1-9]\d{5}\b/, "").trim().length <= 25;
  if (pinOnly) {
    const typed = history
      .slice(-3)
      .filter((part) => parseDayOffset(part) === null && /\d|near|landmark|road|nagar|पास|அருகில்/iu.test(part));
    if (typed.length) {
      const pin = text.match(/\b[1-9]\d{5}\b/)![0];
      const earlierLines = typed.map(stripShortPincode);
      const combined = extractAddress([...earlierLines, pin].join(", "), existingAddress);
      if (combined) return combined;
    }
  }
  if (direct.action !== "unclear" && direct.action !== "landmark") return direct;

  const earlier = [...history].reverse();
  const currentDay = parseDayOffset(text);
  const currentSlot = parseSlot(text);
  if (currentDay !== null || currentSlot !== null) {
    const day = currentDay ?? earlier.map(parseDayOffset).find((v) => v !== null) ?? null;
    const slot = currentSlot ?? earlier.map(parseSlot).find((v) => v !== null) ?? null;
    if (day !== null && slot) {
      const date = allowedReattemptDate(now, day);
      return date ? { action: "new_slot", date, slot } : { action: "unclear" };
    }
  }

  // Address sent in pieces: only try once a PIN code has been shared.
  const parts = [...history.slice(-3), text];
  // A plain "yes, correct" must never rebuild an address from older messages.
  const addsAddress = /\d|near|landmark|पास|அருகில்/iu.test(text);
  if (addsAddress && /\b[1-9]\d{5}\b/.test(parts.join(" "))) {
    let landmark = existingAddress.landmark;
    const lines: string[] = [];
    for (const part of parts) {
      const only = part.match(/^\s*(?:landmark is|landmark:)\s*(.+)$/iu);
      if (only?.[1]) landmark = only[1].trim();
      else if (parseDayOffset(part) === null && /\d|near|landmark|पास|அருகில்/iu.test(part)) lines.push(stripShortPincode(part));
    }
    const combined = extractAddress(lines.join(", "), { ...existingAddress, landmark });
    if (combined) return combined;
  }
  return direct;
}
