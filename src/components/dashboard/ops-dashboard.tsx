"use client";

import { useCallback, useEffect, useMemo, useState } from "react";

type ConversationRow = {
  conversationId: string;
  shipmentId: string;
  awb: string;
  brand: string | null;
  reasonCode: string;
  status: string;
  language: string;
  humanTakeoverActive: boolean;
  createdAt: string;
  updatedAt: string;
  resolvedAt: string | null;
};

type Kpis = {
  contacted: number;
  resolved: number;
  rescued: number;
  rescuedPercent: number;
  averageResolveSeconds: number;
};

type Detail = {
  conversation: {
    id: string;
    status: string;
    language: string;
    humanTakeoverActive: boolean;
    humanTakeoverBy: string | null;
  };
  shipment: { awb: string; reasonCode: string; codAmount: string | null };
  brand: string | null;
  messages: Array<{
    id: string;
    sender: string;
    text: string;
    createdAt: string;
  }>;
  timeline: Array<{
    id: string;
    eventType: string;
    actor: string;
    detailsRedacted: Record<string, unknown>;
    occurredAt: string;
  }>;
};

const statusOptions = [
  "all",
  "open",
  "awaiting_customer",
  "handed_off",
  "resolved",
  "closed",
  "opted_out",
];
const reasonOptions = [
  "all",
  "CUSTOMER_NOT_REACHABLE",
  "ADDRESS_ISSUE",
  "FUTURE_DELIVERY_REQUESTED",
  "CUSTOMER_REFUSED",
  "COD_NOT_READY",
];
const languageOptions = ["all", "en", "hi", "hinglish", "ta", "unknown"];

function displayTime(value: string | null | undefined): string {
  if (!value) return "—";
  return new Intl.DateTimeFormat("en-IN", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
}

function duration(seconds: number): string {
  if (!seconds) return "—";
  if (seconds < 60) return seconds + " sec";
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return minutes + " min";
  return Math.floor(minutes / 60) + "h " + (minutes % 60) + "m";
}

function statusClass(status: string): string {
  if (status === "resolved" || status === "closed") {
    return "bg-emerald-50 text-emerald-700 ring-emerald-200";
  }
  if (status === "handed_off") return "bg-amber-50 text-amber-700 ring-amber-200";
  if (status === "opted_out") return "bg-slate-100 text-slate-600 ring-slate-200";
  return "bg-blue-50 text-blue-700 ring-blue-200";
}

export default function OpsDashboard() {
  const [rows, setRows] = useState<ConversationRow[]>([]);
  const [kpis, setKpis] = useState<Kpis>({
    contacted: 0,
    resolved: 0,
    rescued: 0,
    rescuedPercent: 0,
    averageResolveSeconds: 0,
  });
  const [status, setStatus] = useState("all");
  const [reason, setReason] = useState("all");
  const [language, setLanguage] = useState("all");
  const [selectedId, setSelectedId] = useState("");
  const [detail, setDetail] = useState<Detail | null>(null);
  const [reply, setReply] = useState("");
  const [operator, setOperator] = useState("operations");
  const [chatUrl, setChatUrl] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [webhookStatus, setWebhookStatus] = useState("");

  const loadDashboard = useCallback(async () => {
    const query = new URLSearchParams({ status, reason, language });
    const response = await fetch("/api/ops/dashboard?" + query.toString(), {
      cache: "no-store",
    });
    if (response.status === 401) {
      window.location.assign("/ops/login");
      return;
    }
    if (!response.ok) throw new Error("Could not load operations data.");
    const data = (await response.json()) as { kpis: Kpis; conversations: ConversationRow[] };
    setRows(data.conversations);
    setKpis(data.kpis);
    if (!selectedId && data.conversations[0]) {
      setSelectedId(data.conversations[0].conversationId);
    }
  }, [status, reason, language, selectedId]);

  const loadDetail = useCallback(async (id: string) => {
    if (!id) {
      setDetail(null);
      return;
    }
    const response = await fetch("/api/ops/conversations/" + id, {
      cache: "no-store",
    });
    if (response.status === 401) {
      window.location.assign("/ops/login");
      return;
    }
    if (!response.ok) throw new Error("Could not load conversation details.");
    setDetail((await response.json()) as Detail);
  }, []);

  useEffect(() => {
    let active = true;
    async function refresh() {
      try {
        await loadDashboard();
        if (selectedId) await loadDetail(selectedId);
        if (active) setError("");
      } catch (cause) {
        if (active) setError(cause instanceof Error ? cause.message : "Refresh failed.");
      } finally {
        if (active) setLoading(false);
      }
    }
    void refresh();
    const interval = window.setInterval(() => void refresh(), 10_000);
    return () => {
      active = false;
      window.clearInterval(interval);
    };
  }, [loadDashboard, loadDetail, selectedId]);

  useEffect(() => {
    if (!selectedId) return;
    let active = true;
    loadDetail(selectedId).catch((cause) => {
      if (active) setError(cause instanceof Error ? cause.message : "Could not load details.");
    });
    return () => {
      active = false;
    };
  }, [selectedId, loadDetail]);

  const selectedRow = useMemo(
    () => rows.find((row) => row.conversationId === selectedId),
    [rows, selectedId],
  );

  async function toggleTakeover(active: boolean) {
    if (!selectedId) return;
    setBusy(true);
    setError("");
    try {
      const response = await fetch(
        "/api/ops/conversations/" + selectedId + "/takeover",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ active, operator }),
        },
      );
      if (!response.ok) throw new Error("Could not update human takeover.");
      await Promise.all([loadDashboard(), loadDetail(selectedId)]);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Action failed.");
    } finally {
      setBusy(false);
    }
  }

  async function sendOperatorReply(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!reply.trim() || !selectedId) return;
    setBusy(true);
    setError("");
    try {
      const response = await fetch(
        "/api/ops/conversations/" + selectedId + "/messages",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ text: reply, operator }),
        },
      );
      if (!response.ok) {
        const body = (await response.json()) as { error?: string };
        throw new Error(body.error ?? "Could not send operator reply.");
      }
      setReply("");
      await loadDetail(selectedId);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Reply failed.");
    } finally {
      setBusy(false);
    }
  }

  async function createChatLink() {
    if (!selectedId) return;
    setBusy(true);
    setError("");
    try {
      const response = await fetch(
        "/api/ops/conversations/" + selectedId + "/share",
        { method: "POST" },
      );
      if (!response.ok) throw new Error("Could not create a customer chat link.");
      const data = (await response.json()) as { url: string };
      setChatUrl(data.url);
      await navigator.clipboard.writeText(data.url).catch(() => undefined);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not create link.");
    } finally {
      setBusy(false);
    }
  }

  async function registerWebhooks() {
    setBusy(true);
    setWebhookStatus("");
    setError("");
    try {
      const response = await fetch("/api/ops/integrations/webhook", {
        method: "POST",
      });
      const body = (await response.json()) as {
        registered?: number;
        failed?: number;
        error?: string;
      };
      if (!response.ok) {
        throw new Error(body.error ?? "Could not register TMS webhooks.");
      }
      setWebhookStatus(
        "Registered " + (body.registered ?? 0) +
          " webhook(s); " + (body.failed ?? 0) + " failed.",
      );
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Webhook registration failed.");
    } finally {
      setBusy(false);
    }
  }

  async function logout() {
    await fetch("/api/ops/auth", { method: "DELETE" });
    window.location.assign("/ops/login");
  }

  return (
    <main className="min-h-screen bg-slate-50 text-slate-900">
      <header className="bg-slate-950 text-white">
        <div className="mx-auto flex max-w-[1600px] items-center justify-between gap-4 px-5 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-600 text-lg font-bold text-white">D</div>
            <div>
              <p className="font-semibold tracking-tight">Dellivery NDR Rescue</p>
              <p className="text-xs text-white/60">Operations console</p>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <span className="hidden text-xs text-white/60 sm:inline">Live refresh · 10 seconds</span>
            <button
              onClick={logout}
              className="rounded-lg border border-white/20 px-3 py-2 text-sm font-medium hover:bg-white/10"
            >
              Sign out
            </button>
          </div>
        </div>
      </header>

      <div className="mx-auto max-w-[1600px] px-5 py-6">
        <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="text-sm font-medium text-blue-700">DELIVERY RECOVERY</p>
            <h1 className="mt-1 text-2xl font-semibold tracking-tight">Shipment operations</h1>
            <p className="mt-1 text-sm text-slate-500">Monitor NDR conversations, review outcomes and take over when needed.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              onClick={() => window.location.assign("/ops/brands")}
              className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-medium hover:bg-slate-50"
            >
              Brand settings
            </button>
            <button
              onClick={() => void registerWebhooks()}
              disabled={busy}
              className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-medium hover:bg-slate-50 disabled:opacity-50"
            >
              Register TMS webhooks
            </button>
            <button
              onClick={() => void loadDashboard()}
              className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-medium hover:bg-slate-50"
            >
              Refresh now
            </button>
          </div>
        </div>

        <section className="mb-6 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {[
            ["Contacted", kpis.contacted.toLocaleString("en-IN"), "NDR conversations opened"],
            ["Resolved", kpis.resolved.toLocaleString("en-IN"), "Terminal conversations"],
            ["Rescued", kpis.rescuedPercent.toFixed(1) + "%", kpis.rescued + " shipments with a rescue action"],
            ["Average time to resolve", duration(kpis.averageResolveSeconds), "Resolved and closed cases"],
          ].map(([label, value, caption]) => (
            <article key={label} className="rounded-2xl border border-slate-200 bg-white p-5 [&:nth-child(3)]:border-blue-500 [&:nth-child(3)]:bg-blue-50">
              <p className="text-sm text-slate-500">{label}</p>
              <p className="mt-2 text-4xl font-extrabold tracking-tight">{value}</p>
              <p className="mt-1 text-xs text-slate-400">{caption}</p>
            </article>
          ))}
        </section>

        {webhookStatus ? (
          <p className="mb-3 text-xs text-emerald-700">{webhookStatus}</p>
        ) : null}
        {error ? (
          <div role="alert" className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>
        ) : null}

        <section className="grid min-h-[650px] gap-4 xl:grid-cols-[minmax(360px,0.9fr)_minmax(500px,1.4fr)]">
          <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
            <div className="border-b border-slate-200 p-4">
              <div className="flex items-center justify-between">
                <h2 className="font-semibold">Shipments & conversations</h2>
                <span className="text-xs text-slate-500">{rows.length} shown</span>
              </div>
              <div className="mt-3 grid grid-cols-3 gap-2">
                <select value={status} onChange={(event) => setStatus(event.target.value)} className="min-w-0 rounded-lg border border-slate-200 bg-slate-50 px-2 py-2 text-xs">
                  {statusOptions.map((value) => <option key={value} value={value}>{value.replaceAll("_", " ")}</option>)}
                </select>
                <select value={reason} onChange={(event) => setReason(event.target.value)} className="min-w-0 rounded-lg border border-slate-200 bg-slate-50 px-2 py-2 text-xs">
                  {reasonOptions.map((value) => <option key={value} value={value}>{value === "all" ? "All reasons" : value.replaceAll("_", " ").toLowerCase()}</option>)}
                </select>
                <select value={language} onChange={(event) => setLanguage(event.target.value)} className="min-w-0 rounded-lg border border-slate-200 bg-slate-50 px-2 py-2 text-xs">
                  {languageOptions.map((value) => <option key={value} value={value}>{value === "all" ? "All languages" : value}</option>)}
                </select>
              </div>
            </div>

            <div className="max-h-[590px] overflow-y-auto">
              {loading ? (
                <p className="p-6 text-sm text-slate-500">Loading conversations…</p>
              ) : rows.length === 0 ? (
                <p className="p-6 text-sm text-slate-500">No conversations match these filters.</p>
              ) : rows.map((row) => (
                <button
                  key={row.conversationId}
                  onClick={() => { setSelectedId(row.conversationId); setChatUrl(""); }}
                  className={"block w-full border-b border-slate-100 px-4 py-4 text-left transition hover:bg-slate-50 " + (selectedId === row.conversationId ? "bg-blue-50/70" : "")}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold">{row.awb}</p>
                      <p className="mt-1 truncate text-xs text-slate-500">{row.brand ?? "Unknown brand"} · {row.reasonCode.replaceAll("_", " ").toLowerCase()}</p>
                    </div>
                    <span className={"shrink-0 rounded-full px-2 py-1 text-[10px] font-semibold ring-1 " + statusClass(row.status)}>{row.status.replaceAll("_", " ")}</span>
                  </div>
                  <div className="mt-3 flex items-center justify-between text-xs text-slate-400">
                    <span>{row.language.toUpperCase()}{row.humanTakeoverActive ? " · Human takeover" : ""}</span>
                    <span>{displayTime(row.updatedAt)}</span>
                  </div>
                </button>
              ))}
            </div>
          </div>

          <div className="flex min-h-[650px] flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
            {!detail ? (
              <div className="flex flex-1 items-center justify-center p-8 text-center text-sm text-slate-500">
                Select a shipment to view its conversation and event timeline.
              </div>
            ) : (
              <>
                <div className="border-b border-slate-200 p-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <p className="text-xs font-medium uppercase tracking-wide text-slate-500">{detail.brand ?? "Unknown brand"}</p>
                      <h2 className="mt-1 text-lg font-semibold">{detail.shipment.awb}</h2>
                      <p className="mt-1 text-xs text-slate-500">{detail.shipment.reasonCode.replaceAll("_", " ").toLowerCase()} · {detail.conversation.language}</p>
                    </div>
                    <span className={"rounded-full px-2.5 py-1 text-xs font-semibold ring-1 " + statusClass(detail.conversation.status)}>{detail.conversation.status.replaceAll("_", " ")}</span>
                  </div>
                  <div className="mt-4 flex flex-wrap items-center gap-2">
                    <label className="flex items-center gap-2 text-xs text-slate-500">
                      Operator
                      <input value={operator} onChange={(event) => setOperator(event.target.value)} className="w-32 rounded-lg border border-slate-200 px-2 py-1.5 text-xs text-slate-800"/>
                    </label>
                    <button
                      disabled={busy}
                      onClick={() => void toggleTakeover(!detail.conversation.humanTakeoverActive)}
                      className={"rounded-lg px-3 py-2 text-xs font-semibold " + (detail.conversation.humanTakeoverActive ? "bg-amber-100 text-amber-800 hover:bg-amber-200" : "bg-slate-900 text-white hover:bg-slate-700")}
                    >
                      {detail.conversation.humanTakeoverActive ? "Resume AI" : "Take over"}
                    </button>
                    <button
                      disabled={busy}
                      onClick={() => void createChatLink()}
                      className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold hover:bg-slate-50"
                    >
                      Create customer link
                    </button>
                  </div>
                  {chatUrl ? <p className="mt-2 break-all text-xs text-blue-700">Copied: {chatUrl}</p> : null}
                </div>

                <div className="grid min-h-0 flex-1 grid-rows-[minmax(250px,1fr)_minmax(170px,0.75fr)]">
                  <div className="overflow-y-auto bg-slate-50/70 p-4">
                    <div className="mb-3 flex items-center justify-between">
                      <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">Conversation</h3>
                      <span className="text-[10px] text-slate-400">Full message history</span>
                    </div>
                    <div className="space-y-3">
                      {detail.messages.map((message) => {
                        const fromCustomer = message.sender === "customer";
                        const fromOperator = message.sender === "operator";
                        return (
                          <div key={message.id} className={"flex " + (fromCustomer ? "justify-end" : "justify-start")}>
                            <div className={"max-w-[85%] rounded-2xl px-4 py-3 shadow-sm " + (fromCustomer ? "bg-slate-900 text-white" : fromOperator ? "border border-amber-200 bg-amber-50 text-slate-800" : "border border-slate-200 bg-white text-slate-800")}>
                              <p className="mb-1 text-[10px] font-semibold uppercase opacity-60">{message.sender}</p>
                              <p className="whitespace-pre-wrap text-sm leading-6">{message.text}</p>
                              <p className="mt-2 text-right text-[10px] opacity-55">{displayTime(message.createdAt)}</p>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  <div className="overflow-y-auto border-t border-slate-200 p-4">
                    <div className="mb-3 flex items-center justify-between">
                      <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">Shipment event timeline</h3>
                      <span className="text-[10px] text-slate-400">{detail.timeline.length} events</span>
                    </div>
                    <div className="space-y-3">
                      {detail.timeline.map((event) => (
                        <div key={event.id} className="flex gap-3">
                          <div className="mt-1 h-2 w-2 shrink-0 rounded-full bg-blue-500"/>
                          <div className="min-w-0 flex-1">
                            <p className="text-xs font-semibold text-slate-800">{event.eventType.replaceAll("_", " ").toLowerCase()}</p>
                            <p className="mt-0.5 text-[10px] text-slate-400">{event.actor} · {displayTime(event.occurredAt)}</p>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>

                {detail.conversation.humanTakeoverActive ? (
                  <form onSubmit={sendOperatorReply} className="flex gap-2 border-t border-slate-200 p-3">
                    <input
                      value={reply}
                      onChange={(event) => setReply(event.target.value)}
                      className="min-w-0 flex-1 rounded-xl border border-slate-200 px-4 py-3 text-sm outline-none focus:border-blue-400"
                      placeholder="Reply as operations…"
                    />
                    <button
                      type="submit"
                      disabled={busy || !reply.trim()}
                      className="rounded-xl bg-blue-600 px-4 py-3 text-sm font-semibold text-white disabled:opacity-50"
                    >
                      Send
                    </button>
                  </form>
                ) : (
                  <div className="border-t border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-500">
                    AI is handling this conversation. Take over to send an operator reply.
                  </div>
                )}
              </>
            )}
          </div>
        </section>
      </div>
    </main>
  );
}
