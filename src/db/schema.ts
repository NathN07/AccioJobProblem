import {
  boolean,
  index,
  integer,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";

type BrandConfig = {
  tone?: string;
  supportedLanguages?: ("en" | "hi" | "hinglish" | "ta")[];
  allowedActions?: string[];
  reminderEnabled?: boolean;
};

export const conversationStatusEnum = pgEnum("conversation_status", [
  "open",
  "awaiting_customer",
  "handed_off",
  "resolved",
  "closed",
  "opted_out",
]);

export const languageCodeEnum = pgEnum("language_code", [
  "en",
  "hi",
  "hinglish",
  "ta",
  "unknown",
]);

export const messageSenderEnum = pgEnum("message_sender", [
  "customer",
  "assistant",
  "operator",
  "system",
]);

export const outcomeActionEnum = pgEnum("outcome_action", [
  "new_slot",
  "corrected_address",
  "landmark",
  "switch_to_prepaid",
  "rto_confirmed",
  "no_reply",
  "close_politely",
  "redirect",
  "no_promise",
  "opt_out",
  "unclear",
]);

export const tmsOperationStatusEnum = pgEnum("tms_operation_status", [
  "pending",
  "in_progress",
  "succeeded",
  "failed",
  "reconciliation_required",
]);

export const jobStatusEnum = pgEnum("job_status", [
  "pending",
  "processing",
  "succeeded",
  "failed",
  "cancelled",
]);

export const brands = pgTable("brands", {
  id: uuid("id").defaultRandom().primaryKey(),
  slug: varchar("slug", { length: 80 }).notNull().unique(),
  name: varchar("name", { length: 160 }).notNull(),
  config: jsonb("config").$type<BrandConfig>().notNull().default({}),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const shipments = pgTable(
  "shipments",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    tmsTenantId: varchar("tms_tenant_id", { length: 120 }).notNull(),
    tmsNdrId: varchar("tms_ndr_id", { length: 160 }).notNull(),
    awb: varchar("awb", { length: 80 }).notNull(),
    brandId: uuid("brand_id").references(() => brands.id, {
      onDelete: "set null",
    }),
    reasonCode: varchar("reason_code", { length: 80 }).notNull(),
    courierRemarkRedacted: text("courier_remark_redacted"),
    attemptNo: integer("attempt_no"),
    attemptedAt: timestamp("attempted_at", { withTimezone: true }),
    paymentMode: varchar("payment_mode", { length: 24 }),
    codAmount: numeric("cod_amount", { precision: 12, scale: 2 }),
    itemsRedacted: jsonb("items_redacted")
      .$type<Array<Record<string, unknown>>>()
      .notNull()
      .default([]),
    sourcePayloadRedacted: jsonb("source_payload_redacted")
      .$type<Record<string, unknown>>()
      .notNull()
      .default({}),
    lastSyncedAt: timestamp("last_synced_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("shipments_tenant_ndr_uidx").on(
      table.tmsTenantId,
      table.tmsNdrId,
    ),
    index("shipments_awb_idx").on(table.awb),
    index("shipments_reason_idx").on(table.reasonCode),
    index("shipments_brand_idx").on(table.brandId),
  ],
);

/**
 * Direct identifiers and delivery-address fields are stored separately from
 * operational shipment data. Values in ciphertext columns must be encrypted
 * by the application before insertion; plaintext must never enter log payloads.
 */
export const shipmentPrivateData = pgTable("shipment_private_data", {
  shipmentId: uuid("shipment_id")
    .primaryKey()
    .references(() => shipments.id, { onDelete: "cascade" }),
  customerNameCiphertext: text("customer_name_ciphertext"),
  customerPhoneCiphertext: text("customer_phone_ciphertext"),
  preferredLanguage: varchar("preferred_language", { length: 24 }),
  addressLine1Ciphertext: text("address_line1_ciphertext"),
  addressCityCiphertext: text("address_city_ciphertext"),
  addressLandmarkCiphertext: text("address_landmark_ciphertext"),
  addressPincodeCiphertext: text("address_pincode_ciphertext"),
  encryptionKeyVersion: integer("encryption_key_version").notNull().default(1),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const conversations = pgTable(
  "conversations",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    shipmentId: uuid("shipment_id")
      .notNull()
      .references(() => shipments.id, { onDelete: "cascade" }),
    tmsNdrId: varchar("tms_ndr_id", { length: 160 }).notNull(),
    publicTokenHash: varchar("public_token_hash", { length: 128 }).unique(),
    status: conversationStatusEnum("status").notNull().default("open"),
    language: languageCodeEnum("language").notNull().default("unknown"),
    humanTakeoverActive: boolean("human_takeover_active")
      .notNull()
      .default(false),
    humanTakeoverBy: varchar("human_takeover_by", { length: 160 }),
    reminderSentAt: timestamp("reminder_sent_at", { withTimezone: true }),
    optedOutAt: timestamp("opted_out_at", { withTimezone: true }),
    lastMessageAt: timestamp("last_message_at", { withTimezone: true }),
    resolvedAt: timestamp("resolved_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("conversations_shipment_ndr_uidx").on(
      table.shipmentId,
      table.tmsNdrId,
    ),
    index("conversations_status_idx").on(table.status),
    index("conversations_language_idx").on(table.language),
  ],
);

/**
 * Store an encrypted original and a redacted display/search body. The encrypted
 * value is for the customer workflow; the redacted value is safe for logs and
 * routine operational diagnostics.
 */
export const messages = pgTable(
  "messages",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    conversationId: uuid("conversation_id")
      .notNull()
      .references(() => conversations.id, { onDelete: "cascade" }),
    sender: messageSenderEnum("sender").notNull(),
    bodyCiphertext: text("body_ciphertext").notNull(),
    bodyRedacted: text("body_redacted").notNull(),
    providerMessageId: varchar("provider_message_id", { length: 160 }),
    metadataRedacted: jsonb("metadata_redacted")
      .$type<Record<string, unknown>>()
      .notNull()
      .default({}),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("messages_conversation_created_idx").on(
      table.conversationId,
      table.createdAt,
    ),
    uniqueIndex("messages_provider_message_uidx").on(table.providerMessageId),
  ],
);

export const agentOutcomes = pgTable(
  "agent_outcomes",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    conversationId: uuid("conversation_id")
      .notNull()
      .references(() => conversations.id, { onDelete: "cascade" }),
    action: outcomeActionEnum("action").notNull(),
    payloadCiphertext: text("payload_ciphertext"),
    payloadRedacted: jsonb("payload_redacted")
      .$type<Record<string, unknown>>()
      .notNull()
      .default({}),
    confidence: numeric("confidence", { precision: 5, scale: 4 }),
    customerConfirmedAt: timestamp("customer_confirmed_at", {
      withTimezone: true,
    }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("agent_outcomes_conversation_created_idx").on(
      table.conversationId,
      table.createdAt,
    ),
  ],
);

/**
 * Append-only operational history. detailsRedacted must never contain raw
 * phone numbers, names, emails, or full addresses.
 */
export const timelineEvents = pgTable(
  "timeline_events",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    shipmentId: uuid("shipment_id")
      .notNull()
      .references(() => shipments.id, { onDelete: "cascade" }),
    conversationId: uuid("conversation_id").references(
      () => conversations.id,
      { onDelete: "cascade" },
    ),
    eventType: varchar("event_type", { length: 80 }).notNull(),
    actor: varchar("actor", { length: 80 }).notNull(),
    detailsRedacted: jsonb("details_redacted")
      .$type<Record<string, unknown>>()
      .notNull()
      .default({}),
    occurredAt: timestamp("occurred_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("timeline_shipment_occurred_idx").on(
      table.shipmentId,
      table.occurredAt,
    ),
    index("timeline_conversation_occurred_idx").on(
      table.conversationId,
      table.occurredAt,
    ),
  ],
);

/**
 * A durable operation ledger is the source of truth for retries and timeout
 * reconciliation. Idempotency keys are unique across all TMS operations.
 */
export const tmsOperations = pgTable(
  "tms_operations",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    shipmentId: uuid("shipment_id")
      .notNull()
      .references(() => shipments.id, { onDelete: "cascade" }),
    conversationId: uuid("conversation_id").references(
      () => conversations.id,
      { onDelete: "set null" },
    ),
    operationType: varchar("operation_type", { length: 80 }).notNull(),
    idempotencyKey: varchar("idempotency_key", { length: 200 })
      .notNull()
      .unique(),
    status: tmsOperationStatusEnum("status").notNull().default("pending"),
    requestPayloadCiphertext: text("request_payload_ciphertext"),
    requestPayloadRedacted: jsonb("request_payload_redacted")
      .$type<Record<string, unknown>>()
      .notNull()
      .default({}),
    responsePayloadRedacted: jsonb("response_payload_redacted")
      .$type<Record<string, unknown>>()
      .notNull()
      .default({}),
    attemptCount: integer("attempt_count").notNull().default(0),
    tmsReference: varchar("tms_reference", { length: 180 }),
    lastErrorRedacted: text("last_error_redacted"),
    nextAttemptAt: timestamp("next_attempt_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("tms_operations_shipment_created_idx").on(
      table.shipmentId,
      table.createdAt,
    ),
    index("tms_operations_status_attempt_idx").on(
      table.status,
      table.nextAttemptAt,
    ),
  ],
);

export const scheduledJobs = pgTable(
  "scheduled_jobs",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    jobType: varchar("job_type", { length: 80 }).notNull(),
    dedupeKey: varchar("dedupe_key", { length: 200 }).notNull().unique(),
    payloadRedacted: jsonb("payload_redacted")
      .$type<Record<string, unknown>>()
      .notNull()
      .default({}),
    status: jobStatusEnum("status").notNull().default("pending"),
    runAt: timestamp("run_at", { withTimezone: true }).notNull(),
    attemptCount: integer("attempt_count").notNull().default(0),
    lockedAt: timestamp("locked_at", { withTimezone: true }),
    lastErrorRedacted: text("last_error_redacted"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("scheduled_jobs_status_run_idx").on(table.status, table.runAt),
  ],
);


/**
 * Shared per-credential request timestamps for a cross-instance sliding window.
 * credential_hash is SHA-256 of the TMS key; the secret itself is never stored.
 */
export const tmsRateLimitEvents = pgTable(
  "tms_rate_limit_events",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    credentialHash: varchar("credential_hash", { length: 64 }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("tms_rate_limit_credential_time_idx").on(
      table.credentialHash,
      table.createdAt,
    ),
  ],
);


/**
 * TMS keys are encrypted with the application key and looked up by a one-way
 * tenant reference. Never store or log the original sandbox key in plaintext.
 */
export const tenantCredentials = pgTable("tenant_credentials", {
  id: uuid("id").defaultRandom().primaryKey(),
  tenantRef: varchar("tenant_ref", { length: 32 }).notNull().unique(),
  apiKeyCiphertext: text("api_key_ciphertext").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});


/**
 * Per-tenant cursor for bounded NDR polling. Each scheduled tick reads a few
 * pages and persists the next page so a large feed cannot time out one worker.
 */
export const tmsPollCursors = pgTable("tms_poll_cursors", {
  tenantRef: varchar("tenant_ref", { length: 32 })
    .primaryKey()
    .references(() => tenantCredentials.tenantRef, { onDelete: "cascade" }),
  status: varchar("status", { length: 16 }).notNull().default("open"),
  nextPage: integer("next_page").notNull().default(1),
  lastPolledAt: timestamp("last_polled_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});
