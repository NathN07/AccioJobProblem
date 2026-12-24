export type Slot = "morning" | "afternoon" | "evening";

export type AgentOutcome =
  | { action: "new_slot"; date: string; slot: Slot }
  | {
      action: "corrected_address";
      line1: string;
      landmark: string;
      city: string;
      pincode: string;
    }
  | { action: "landmark"; landmark: string }
  | { action: "switch_to_prepaid" }
  | { action: "rto_confirmed"; reason: string }
  | { action: "close_politely" }
  | { action: "redirect"; wantsHuman?: boolean }
  | { action: "no_promise" }
  | { action: "opt_out" }
  | { action: "unclear" };

export type AgentDecision = {
  language: "en" | "hi" | "hinglish" | "ta";
  outcome: AgentOutcome;
  reply: string;
  terminal: boolean;
};
