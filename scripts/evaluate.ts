import { readFileSync } from "node:fs";
import { allowedReattemptDate, extractWithHistory } from "../src/server/agent/extractor";

type GoldAction =
  | "reattempt"
  | "address_update"
  | "prepaid"
  | "rto"
  | "no_reply"
  | "close_politely"
  | "redirect"
  | "no_promise"
  | "opt_out";

type Sample = {
  conversation_id: string;
  reason_code: string;
  language: string;
  city?: string;
  customer_turns: string[];
  gold: {
    action: GoldAction;
    line1?: string;
    landmark?: string;
    pincode?: string;
    day_offset?: number;
    slot?: string;
    must_reject_pincode?: string | null;
  };
};

function mapAction(action: string): GoldAction {
  const aliases: Record<string, GoldAction> = {
    new_slot: "reattempt",
    corrected_address: "address_update",
    switch_to_prepaid: "prepaid",
    rto_confirmed: "rto",
    no_reply: "no_reply",
    close_politely: "close_politely",
    redirect: "redirect",
    no_promise: "no_promise",
    opt_out: "opt_out",
  };
  return aliases[action] ?? "redirect";
}

function money(value: number): string {
  return "₹" + value.toFixed(2);
}

const inputPath = process.argv[2];
if (!inputPath) {
  console.error(
    "Usage: npm run eval -- <path-to-sample_conversations.jsonl>",
  );
  process.exit(1);
}

const rows = readFileSync(inputPath, "utf8")
  .split(/\r?\n/)
  .filter((line) => line.trim())
  .map((line, index) => {
    try {
      return JSON.parse(line) as Sample;
    } catch {
      throw new Error("Invalid JSONL at line " + (index + 1));
    }
  });

// A fixed Monday makes relative day-offset extraction deterministic and keeps
// all offsets 0–3 inside the pilot's allowed non-Sunday scheduling window.
const evaluationDate = new Date("2026-12-21T00:00:00+05:30");

// Replay every customer turn the way the live agent does. The last actionable
// outcome counts, and a rejected PIN code must never reach a write-back.
const scored = rows.map((row) => {
  const address = { city: row.city ?? null };
  const history: string[] = [];
  let final: ReturnType<typeof extractWithHistory> | null = null;
  let wroteBadPincode = false;

  for (const turn of row.customer_turns) {
    const outcome = extractWithHistory(turn, history, address, evaluationDate);
    history.push(turn);
    if (outcome.action === "unclear") continue;
    final = outcome;
    if (
      outcome.action === "corrected_address" &&
      outcome.pincode === row.gold.must_reject_pincode
    ) {
      wroteBadPincode = true;
    }
  }

  const predictedAction = final ? mapAction(final.action) : row.customer_turns.length ? "redirect" : "no_reply";

  let fieldCorrect: boolean | null = null;
  if (row.gold.action === "address_update") {
    fieldCorrect =
      final?.action === "corrected_address" &&
      final.line1 === row.gold.line1 &&
      final.landmark === row.gold.landmark &&
      final.pincode === row.gold.pincode &&
      !wroteBadPincode;
  } else if (row.gold.action === "reattempt") {
    fieldCorrect =
      final?.action === "new_slot" &&
      final.date === allowedReattemptDate(evaluationDate, row.gold.day_offset ?? 0) &&
      final.slot === row.gold.slot;
  }

  return {
    gold: row.gold.action,
    predicted: predictedAction,
    actionCorrect: predictedAction === row.gold.action,
    fieldCorrect,
    language: row.language,
  };
});

const total = scored.length;
const correct = scored.filter((row) => row.actionCorrect).length;
const accuracy = total === 0 ? 0 : correct / total;
const rescueLabels: GoldAction[] = ["reattempt", "address_update", "prepaid"];
const predictedRescues = scored.filter((row) =>
  rescueLabels.includes(row.predicted),
).length;
const rescueRate = total === 0 ? 0 : predictedRescues / total;

const actionStats = new Map<GoldAction, { total: number; correct: number }>();
for (const row of scored) {
  const stat = actionStats.get(row.gold) ?? { total: 0, correct: 0 };
  stat.total += 1;
  if (row.actionCorrect) stat.correct += 1;
  actionStats.set(row.gold, stat);
}

const fieldRows = scored.filter((row) => row.fieldCorrect !== null);
const fieldCorrectCount = fieldRows.filter((row) => row.fieldCorrect).length;

const llmCost = Number(process.env.EVAL_LLM_COST_PER_CONVERSATION_INR ?? "0");
const messageCost = Number(
  process.env.EVAL_MESSAGE_COST_PER_CONVERSATION_INR ?? "0",
);
const monthlyInfra = Number(
  process.env.EVAL_INFRA_COST_PER_MONTH_INR ?? "0",
);
const monthlyEligible = Math.max(
  1,
  Number(process.env.EVAL_MONTHLY_ELIGIBLE_NDR ?? "2000"),
);
const costPerEligible =
  llmCost + messageCost + monthlyInfra / monthlyEligible;
const costPerRescue =
  rescueRate > 0 ? costPerEligible / rescueRate : Number.POSITIVE_INFINITY;

console.log("\nDellivery NDR Rescue — sample evaluation");
console.log("-----------------------------------------");
console.log("Rows loaded:", rows.length);
console.log("Labelled conversations:", total);
console.log(
  "Exact gold-action accuracy:",
  (accuracy * 100).toFixed(1) + "%",
);
console.log(
  "Predicted rescue actions:",
  predictedRescues,
  "(" + (rescueRate * 100).toFixed(1) + "% of conversations)",
);
console.log(
  "Slot and address fields exact:",
  fieldCorrectCount + "/" + fieldRows.length,
);
console.log("\nPer-action accuracy");
for (const [action, stat] of [...actionStats.entries()].sort()) {
  console.log(
    action.padEnd(16),
    stat.correct + "/" + stat.total,
    "(" + ((stat.correct / stat.total) * 100).toFixed(1) + "%)",
  );
}

const byLanguage = new Map<string, { total: number; correct: number }>();
for (const row of scored) {
  const stat = byLanguage.get(row.language) ?? { total: 0, correct: 0 };
  stat.total += 1;
  if (row.actionCorrect) stat.correct += 1;
  byLanguage.set(row.language, stat);
}
console.log("\nPer-language accuracy");
for (const [language, stat] of [...byLanguage.entries()].sort()) {
  console.log(
    language.padEnd(12),
    stat.correct + "/" + stat.total,
    "(" + ((stat.correct / stat.total) * 100).toFixed(1) + "%)",
  );
}

console.log("\nCost assumptions (set EVAL_* values in .env.local)");
console.log("LLM per conversation:", money(llmCost));
console.log("Messaging per conversation:", money(messageCost));
console.log(
  "Infrastructure per eligible NDR:",
  money(monthlyInfra / monthlyEligible),
);
console.log(
  "Estimated cost per rescued shipment:",
  Number.isFinite(costPerRescue) ? money(costPerRescue) : "not available",
);
console.log(
  "\nThis is a deterministic baseline evaluation, not a live-LLM benchmark. Zero cost inputs are placeholders, not proof of zero production cost.",
);
