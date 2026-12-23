type PiiContext = {
  customerName?: string | null;
  phone?: string | null;
  addressLine1?: string | null;
  city?: string | null;
  pincode?: string | null;
};

export type MaskedText = {
  redactedText: string;
  placeholders: Record<string, string>;
};

/**
 * Mask known customer identifiers and common Indian address patterns before
 * third-party model calls or routine logs. The map stays in server memory only.
 */
export function maskPii(
  input: string,
  context: PiiContext = {},
): MaskedText {
  let redactedText = input;
  const placeholders: Record<string, string> = {};
  let index = 0;

  const replaceLiteral = (value: string | null | undefined, label: string) => {
    const normalized = value?.trim();
    if (!normalized || normalized.length < 3) return;
    const start = redactedText.toLocaleLowerCase().indexOf(normalized.toLocaleLowerCase());
    if (start < 0) return;
    const token = "[" + label + "_" + String(++index) + "]";
    placeholders[token] = normalized;
    redactedText =
      redactedText.slice(0, start) +
      token +
      redactedText.slice(start + normalized.length);
  };

  replaceLiteral(context.addressLine1, "ADDRESS");
  replaceLiteral(context.customerName, "CUSTOMER_NAME");
  replaceLiteral(context.phone, "PHONE");
  replaceLiteral(context.pincode, "PINCODE");
  replaceLiteral(context.city, "CITY");

  const replacePattern = (pattern: RegExp, label: string) => {
    redactedText = redactedText.replace(pattern, (match) => {
      const token = "[" + label + "_" + String(++index) + "]";
      placeholders[token] = match;
      return token;
    });
  };

  replacePattern(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/giu, "EMAIL");
  replacePattern(/(?:\+91[\s-]?)?[6-9]\d{9}\b/g, "PHONE");
  replacePattern(/\b[1-9]\d{5}\b/g, "PINCODE");
  replacePattern(
    /\b(?:my name is|name is)\s+[\p{L}][\p{L}'-]*(?:\s+[\p{L}][\p{L}'-]*){0,2}/giu,
    "CUSTOMER_NAME",
  );
  replacePattern(
    /\b(?:my address is|address is|deliver to|flat|apartment|apt|house|h\.?\s*no\.?|plot|door\s*no\.?)\s*[:#-]?\s*[^.;\n]{5,100}/giu,
    "ADDRESS",
  );
  replacePattern(
    /\b\d{1,5}[,/]?\s+(?:[\p{L}][\p{L}.'-]*\s+){1,5}(?:Road|Rd|Street|St|Nagar|Colony|Layout|Phase|Sector|Lines|Marg|Cross|Lane|Avenue|Enclave|Residency|Park)\b[^.;\n]*/giu,
    "ADDRESS",
  );

  return { redactedText, placeholders };
}

export function restorePii(
  text: string,
  placeholders: Record<string, string>,
): string {
  return Object.entries(placeholders).reduce(
    (value, [token, original]) => value.replaceAll(token, original),
    text,
  );
}

export function redactForLogs(input: string, context: PiiContext = {}): string {
  return maskPii(input, context).redactedText;
}
