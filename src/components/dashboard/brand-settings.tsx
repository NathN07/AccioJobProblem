"use client";

import { useEffect, useMemo, useState } from "react";

type Brand = {
  id: string;
  slug: string;
  name: string;
  config: {
    tone?: "friendly" | "professional" | "concise" | "warm";
    supportedLanguages?: string[];
    allowedActions?: string[];
    reminderEnabled?: boolean;
  };
};

const languages = [
  { value: "en", label: "English" },
  { value: "hi", label: "Hindi" },
  { value: "hinglish", label: "Hinglish" },
  { value: "ta", label: "Tamil" },
];

const actions = [
  { value: "reattempt", label: "Schedule re-attempt" },
  { value: "address_update", label: "Update address" },
  { value: "prepaid", label: "Switch to prepaid" },
  { value: "rto", label: "Confirm RTO" },
  { value: "opt_out", label: "Customer opt-out" },
];

export default function BrandSettings() {
  const [brands, setBrands] = useState<Brand[]>([]);
  const [selectedId, setSelectedId] = useState("");
  const [tone, setTone] = useState("friendly");
  const [supportedLanguages, setSupportedLanguages] = useState<string[]>([
    "en", "hi", "hinglish", "ta",
  ]);
  const [allowedActions, setAllowedActions] = useState<string[]>([
    "reattempt", "address_update", "prepaid", "rto", "opt_out",
  ]);
  const [reminderEnabled, setReminderEnabled] = useState(true);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState("");

  const selected = useMemo(
    () => brands.find((brand) => brand.id === selectedId) ?? null,
    [brands, selectedId],
  );

  async function load() {
    const response = await fetch("/api/ops/brands", { cache: "no-store" });
    if (response.status === 401) {
      window.location.assign("/ops/login");
      return;
    }
    if (!response.ok) throw new Error("Could not load brand configuration.");
    const data = (await response.json()) as { brands: Brand[] };
    setBrands(data.brands);
    if (!selectedId && data.brands[0]) setSelectedId(data.brands[0].id);
  }

  useEffect(() => {
    load()
      .catch((cause) =>
        setError(cause instanceof Error ? cause.message : "Could not load brands."),
      )
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    if (!selected) return;
    setTone(selected.config.tone ?? "friendly");
    setSupportedLanguages(
      selected.config.supportedLanguages ?? ["en", "hi", "hinglish", "ta"],
    );
    setAllowedActions(
      selected.config.allowedActions ?? [
        "reattempt", "address_update", "prepaid", "rto", "opt_out",
      ],
    );
    setReminderEnabled(selected.config.reminderEnabled !== false);
  }, [selected]);

  function toggle(
    value: string,
    current: string[],
    setter: (next: string[]) => void,
  ) {
    setter(
      current.includes(value)
        ? current.filter((item) => item !== value)
        : [...current, value],
    );
  }

  async function save() {
    if (!selected) return;
    setSaving(true);
    setError("");
    setSaved("");
    try {
      const response = await fetch("/api/ops/brands/" + selected.id, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          config: {
            tone,
            supportedLanguages,
            allowedActions,
            reminderEnabled,
          },
        }),
      });
      const data = (await response.json()) as {
        brand?: Brand;
        error?: string;
      };
      if (!response.ok || !data.brand) {
        throw new Error(data.error ?? "Could not save brand configuration.");
      }
      setBrands((current) =>
        current.map((item) => item.id === data.brand!.id ? data.brand! : item),
      );
      setSaved("Brand policy saved.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Save failed.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <main className="min-h-screen bg-slate-50 text-slate-900">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-4xl items-center justify-between px-5 py-4">
          <div>
            <p className="font-semibold">Dellivery · Brand settings</p>
            <p className="text-xs text-slate-500">Per-brand rescue policy</p>
          </div>
          <a href="/ops" className="rounded-lg border border-slate-200 px-3 py-2 text-sm hover:bg-slate-50">
            Back to operations
          </a>
        </div>
      </header>

      <div className="mx-auto max-w-4xl px-5 py-8">
        <h1 className="text-2xl font-semibold tracking-tight">Brand policies</h1>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-500">
          Configure the allowed languages, actions and single-reminder policy for each brand.
          A disabled action is handed to an operations teammate instead of being written to the TMS.
        </p>

        {error ? <p role="alert" className="mt-5 rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p> : null}
        {saved ? <p role="status" className="mt-5 rounded-xl bg-emerald-50 p-3 text-sm text-emerald-700">{saved}</p> : null}

        <section className="mt-6 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <label className="block text-sm font-medium text-slate-700">
            Brand
            <select
              value={selectedId}
              onChange={(event) => setSelectedId(event.target.value)}
              disabled={loading || brands.length === 0}
              className="mt-2 w-full rounded-xl border border-slate-200 bg-white px-3 py-3"
            >
              {brands.map((brand) => (
                <option key={brand.id} value={brand.id}>{brand.name}</option>
              ))}
            </select>
          </label>

          {!loading && brands.length === 0 ? (
            <p className="mt-4 text-sm text-slate-500">Brands appear here when NDR events are ingested from the TMS.</p>
          ) : null}

          {selected ? (
            <>
              <div className="mt-7">
                <h2 className="text-sm font-semibold">Conversation tone</h2>
                <select
                  value={tone}
                  onChange={(event) => setTone(event.target.value)}
                  className="mt-2 w-full rounded-xl border border-slate-200 bg-white px-3 py-3 sm:max-w-sm"
                >
                  <option value="friendly">Friendly</option>
                  <option value="professional">Professional</option>
                  <option value="concise">Concise</option>
                  <option value="warm">Warm</option>
                </select>
                <p className="mt-2 text-xs text-slate-400">Saved as brand metadata for the language-model adapter and future channel templates.</p>
              </div>

              <div className="mt-7">
                <h2 className="text-sm font-semibold">Supported languages</h2>
                <div className="mt-3 grid gap-3 sm:grid-cols-2">
                  {languages.map((language) => (
                    <label key={language.value} className="flex items-center gap-3 rounded-xl border border-slate-200 p-3 text-sm">
                      <input
                        type="checkbox"
                        checked={supportedLanguages.includes(language.value)}
                        onChange={() => toggle(language.value, supportedLanguages, setSupportedLanguages)}
                        className="h-4 w-4 accent-blue-600"
                      />
                      {language.label}
                    </label>
                  ))}
                </div>
              </div>

              <div className="mt-7">
                <h2 className="text-sm font-semibold">Allowed actions</h2>
                <div className="mt-3 grid gap-3 sm:grid-cols-2">
                  {actions.map((action) => (
                    <label key={action.value} className="flex items-center gap-3 rounded-xl border border-slate-200 p-3 text-sm">
                      <input
                        type="checkbox"
                        checked={allowedActions.includes(action.value)}
                        onChange={() => toggle(action.value, allowedActions, setAllowedActions)}
                        className="h-4 w-4 accent-blue-600"
                      />
                      {action.label}
                    </label>
                  ))}
                </div>
              </div>

              <label className="mt-7 flex items-center justify-between rounded-xl border border-slate-200 p-4">
                <span>
                  <span className="block text-sm font-medium">One reminder</span>
                  <span className="mt-1 block text-xs text-slate-500">Allow one reminder 30 minutes after outreach when the customer has not replied.</span>
                </span>
                <input
                  type="checkbox"
                  checked={reminderEnabled}
                  onChange={(event) => setReminderEnabled(event.target.checked)}
                  className="h-5 w-5 accent-blue-600"
                />
              </label>

              <div className="mt-7 flex justify-end">
                <button
                  type="button"
                  onClick={() => void save()}
                  disabled={saving || supportedLanguages.length === 0 || allowedActions.length === 0}
                  className="rounded-xl bg-blue-600 px-5 py-3 text-sm font-semibold text-white hover:bg-blue-500 disabled:opacity-50"
                >
                  {saving ? "Saving…" : "Save brand policy"}
                </button>
              </div>
            </>
          ) : null}
        </section>
      </div>
    </main>
  );
}
