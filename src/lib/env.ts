import { z } from "zod";

const envSchema = z.object({
  NODE_ENV: z
    .enum(["development", "test", "production"])
    .default("development"),
  DATABASE_URL: z.string().min(1).optional(),
  TMS_BASE_URL: z
    .string()
    .url()
    .default("https://d2fx6o52qv8n2b.cloudfront.net"),
  TMS_RATE_LIMIT_PER_MINUTE: z.coerce.number().int().min(1).max(29).default(25),
  ENABLE_EVAL_HOOKS: z
    .enum(["true", "false"])
    .default("false")
    .transform((value) => value === "true"),
  APP_ENCRYPTION_KEY: z.string().min(32).optional(),
  LLM_PROVIDER: z.enum(["mock", "openai", "gemini"]).default("mock"),
  LLM_API_KEY: z.string().optional(),
  LLM_MODEL: z.string().optional(),
  QSTASH_TOKEN: z.string().optional(),
  QSTASH_CURRENT_SIGNING_KEY: z.string().optional(),
  QSTASH_NEXT_SIGNING_KEY: z.string().optional(),
});

export type AppEnv = z.infer<typeof envSchema>;

/**
 * Parse environment variables at the application boundary instead of during
 * module import. This keeps static builds and schema-only commands usable
 * without production secrets.
 */
export function readEnv(source: NodeJS.ProcessEnv = process.env): AppEnv {
  return envSchema.parse(source);
}
