CREATE TYPE conversation_status AS ENUM ('open','awaiting_customer','handed_off','resolved','closed','opted_out');
--> statement-breakpoint
CREATE TYPE language_code AS ENUM ('en','hi','hinglish','ta','unknown');
--> statement-breakpoint
CREATE TYPE message_sender AS ENUM ('customer','assistant','operator','system');
--> statement-breakpoint
CREATE TYPE outcome_action AS ENUM ('new_slot','corrected_address','landmark','switch_to_prepaid','rto_confirmed','no_reply','close_politely','redirect','no_promise','opt_out','unclear');
--> statement-breakpoint
CREATE TYPE tms_operation_status AS ENUM ('pending','in_progress','succeeded','failed','reconciliation_required');
--> statement-breakpoint
CREATE TYPE job_status AS ENUM ('pending','processing','succeeded','failed','cancelled');
--> statement-breakpoint
CREATE TABLE brands (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug varchar(80) NOT NULL UNIQUE,
  name varchar(160) NOT NULL,
  config jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE tenant_credentials (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_ref varchar(32) NOT NULL UNIQUE,
  api_key_ciphertext text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE shipments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tms_tenant_id varchar(120) NOT NULL,
  tms_ndr_id varchar(160) NOT NULL,
  awb varchar(80) NOT NULL,
  brand_id uuid REFERENCES brands(id) ON DELETE SET NULL,
  reason_code varchar(80) NOT NULL,
  courier_remark_redacted text,
  attempt_no integer,
  attempted_at timestamptz,
  payment_mode varchar(24),
  cod_amount numeric(12,2),
  items_redacted jsonb NOT NULL DEFAULT '[]'::jsonb,
  source_payload_redacted jsonb NOT NULL DEFAULT '{}'::jsonb,
  last_synced_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE UNIQUE INDEX shipments_tenant_ndr_uidx ON shipments(tms_tenant_id,tms_ndr_id);
--> statement-breakpoint
CREATE INDEX shipments_awb_idx ON shipments(awb);
--> statement-breakpoint
CREATE INDEX shipments_reason_idx ON shipments(reason_code);
--> statement-breakpoint
CREATE INDEX shipments_brand_idx ON shipments(brand_id);
--> statement-breakpoint
CREATE TABLE shipment_private_data (
  shipment_id uuid PRIMARY KEY REFERENCES shipments(id) ON DELETE CASCADE,
  customer_name_ciphertext text,
  customer_phone_ciphertext text,
  preferred_language varchar(24),
  address_line1_ciphertext text,
  address_city_ciphertext text,
  address_landmark_ciphertext text,
  address_pincode_ciphertext text,
  encryption_key_version integer NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE conversations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  shipment_id uuid NOT NULL REFERENCES shipments(id) ON DELETE CASCADE,
  tms_ndr_id varchar(160) NOT NULL,
  public_token_hash varchar(128) UNIQUE,
  status conversation_status NOT NULL DEFAULT 'open',
  language language_code NOT NULL DEFAULT 'unknown',
  human_takeover_active boolean NOT NULL DEFAULT false,
  human_takeover_by varchar(160),
  reminder_sent_at timestamptz,
  opted_out_at timestamptz,
  last_message_at timestamptz,
  resolved_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE UNIQUE INDEX conversations_shipment_ndr_uidx ON conversations(shipment_id,tms_ndr_id);
--> statement-breakpoint
CREATE INDEX conversations_status_idx ON conversations(status);
--> statement-breakpoint
CREATE INDEX conversations_language_idx ON conversations(language);
--> statement-breakpoint
CREATE TABLE messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id uuid NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  sender message_sender NOT NULL,
  body_ciphertext text NOT NULL,
  body_redacted text NOT NULL,
  provider_message_id varchar(160),
  metadata_redacted jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE INDEX messages_conversation_created_idx ON messages(conversation_id,created_at);
--> statement-breakpoint
CREATE UNIQUE INDEX messages_provider_message_uidx ON messages(provider_message_id);
--> statement-breakpoint
CREATE TABLE agent_outcomes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id uuid NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  action outcome_action NOT NULL,
  payload_ciphertext text,
  payload_redacted jsonb NOT NULL DEFAULT '{}'::jsonb,
  confidence numeric(5,4),
  customer_confirmed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE INDEX agent_outcomes_conversation_created_idx ON agent_outcomes(conversation_id,created_at);
--> statement-breakpoint
CREATE TABLE timeline_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  shipment_id uuid NOT NULL REFERENCES shipments(id) ON DELETE CASCADE,
  conversation_id uuid REFERENCES conversations(id) ON DELETE CASCADE,
  event_type varchar(80) NOT NULL,
  actor varchar(80) NOT NULL,
  details_redacted jsonb NOT NULL DEFAULT '{}'::jsonb,
  occurred_at timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE INDEX timeline_shipment_occurred_idx ON timeline_events(shipment_id,occurred_at);
--> statement-breakpoint
CREATE INDEX timeline_conversation_occurred_idx ON timeline_events(conversation_id,occurred_at);
--> statement-breakpoint
CREATE TABLE tms_operations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  shipment_id uuid NOT NULL REFERENCES shipments(id) ON DELETE CASCADE,
  conversation_id uuid REFERENCES conversations(id) ON DELETE SET NULL,
  operation_type varchar(80) NOT NULL,
  idempotency_key varchar(200) NOT NULL UNIQUE,
  status tms_operation_status NOT NULL DEFAULT 'pending',
  request_payload_ciphertext text,
  request_payload_redacted jsonb NOT NULL DEFAULT '{}'::jsonb,
  response_payload_redacted jsonb NOT NULL DEFAULT '{}'::jsonb,
  attempt_count integer NOT NULL DEFAULT 0,
  tms_reference varchar(180),
  last_error_redacted text,
  next_attempt_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE INDEX tms_operations_shipment_created_idx ON tms_operations(shipment_id,created_at);
--> statement-breakpoint
CREATE INDEX tms_operations_status_attempt_idx ON tms_operations(status,next_attempt_at);
--> statement-breakpoint
CREATE TABLE scheduled_jobs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  job_type varchar(80) NOT NULL,
  dedupe_key varchar(200) NOT NULL UNIQUE,
  payload_redacted jsonb NOT NULL DEFAULT '{}'::jsonb,
  status job_status NOT NULL DEFAULT 'pending',
  run_at timestamptz NOT NULL,
  attempt_count integer NOT NULL DEFAULT 0,
  locked_at timestamptz,
  last_error_redacted text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE INDEX scheduled_jobs_status_run_idx ON scheduled_jobs(status,run_at);
--> statement-breakpoint
CREATE TABLE tms_rate_limit_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  credential_hash varchar(64) NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE INDEX tms_rate_limit_credential_time_idx ON tms_rate_limit_events(credential_hash,created_at);
--> statement-breakpoint
CREATE TABLE tms_poll_cursors (
  tenant_ref varchar(32) PRIMARY KEY REFERENCES tenant_credentials(tenant_ref) ON DELETE CASCADE,
  status varchar(16) NOT NULL DEFAULT 'open',
  next_page integer NOT NULL DEFAULT 1,
  last_polled_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
