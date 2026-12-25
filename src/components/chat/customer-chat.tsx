"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";

type ChatMessage = {
  id: string;
  sender: string;
  text: string;
  createdAt: string;
};

type ChatPayload = {
  conversation: {
    id: string;
    status: string;
    language: string;
    humanTakeoverActive: boolean;
  };
  messages: ChatMessage[];
};

function time(value: string): string {
  return new Intl.DateTimeFormat("en-IN", {
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(value));
}

export default function CustomerChat({ token }: { token: string }) {
  const [data, setData] = useState<ChatPayload | null>(null);
  const [text, setText] = useState("");
  const [pendingMessageId, setPendingMessageId] = useState("");
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");

  const endRef = useRef<HTMLDivElement>(null);
  const messageCount = data?.messages.length ?? 0;
  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "end" });
  }, [messageCount]);

  const load = useCallback(async () => {
    const response = await fetch("/api/chat/" + encodeURIComponent(token), {
      cache: "no-store",
    });
    if (!response.ok) throw new Error("This delivery chat link is invalid or expired.");
    setData((await response.json()) as ChatPayload);
  }, [token]);

  useEffect(() => {
    let active = true;
    async function refresh() {
      try {
        await load();
        if (active) setError("");
      } catch (cause) {
        if (active) setError(cause instanceof Error ? cause.message : "Unable to load chat.");
      } finally {
        if (active) setLoading(false);
      }
    }
    void refresh();
    const interval = window.setInterval(() => void refresh(), 4_000);
    return () => {
      active = false;
      window.clearInterval(interval);
    };
  }, [load]);

  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (sending || !text.trim() || !data) return;
    setSending(true);
    setError("");
    const outgoing = text;
    const messageId = pendingMessageId || crypto.randomUUID();
    setPendingMessageId(messageId);
    setText("");

    try {
      const response = await fetch(
        "/api/chat/" + encodeURIComponent(token) + "/messages",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ text: outgoing, message_id: messageId }),
        },
      );
      const body = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(body.error ?? "Message could not be sent.");
      setPendingMessageId("");
      await load();
    } catch (cause) {
      setText(outgoing);
      setError(cause instanceof Error ? cause.message : "Message could not be sent.");
    } finally {
      setSending(false);
    }
  }

  const closed =
    !data ||
    ["resolved", "closed", "opted_out"].includes(data.conversation.status);
  const human = data?.conversation.humanTakeoverActive ?? false;

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-200 p-0 sm:p-6">
      <section className="flex h-[100dvh] w-full max-w-xl flex-col overflow-hidden bg-slate-50 shadow-xl sm:h-[min(850px,92dvh)] sm:rounded-3xl sm:border sm:border-slate-200">
        <header className="flex items-center gap-3 bg-slate-950 px-5 py-4 text-white">
          <div className="flex h-10 w-10 items-center justify-center rounded-full bg-blue-500 font-extrabold text-slate-950">D</div>
          <div className="min-w-0 flex-1">
            <p className="font-semibold">Dellivery support</p>
            <p className="text-xs text-white/60">Secure delivery assistance</p>
          </div>
          <span className="rounded-full bg-white/10 px-2.5 py-1 text-[10px] font-medium">
            {human ? "Operations agent" : "Rescue assistant"}
          </span>
        </header>

        <div className="border-b border-slate-200 bg-white px-5 py-3">
          <p className="text-xs font-medium text-slate-500">SHIPMENT SUPPORT</p>
          <p className="mt-0.5 text-sm font-semibold text-slate-800">
            {loading ? "Loading your conversation…" : "We’re here to help with your delivery"}
          </p>
        </div>

        <div className="flex-1 space-y-3 overflow-y-auto bg-slate-100 px-4 py-5">
          {data?.messages.map((message) => {
            const customer = message.sender === "customer";
            return (
              <div key={message.id} className={"flex " + (customer ? "justify-end" : "justify-start")}>
                <div className={"max-w-[88%] rounded-2xl px-4 py-3 shadow-sm " + (customer ? "rounded-br-md bg-slate-900 text-white" : "rounded-bl-md border border-slate-200 bg-white text-slate-800")}>
                  <p className="whitespace-pre-wrap text-sm leading-6">{message.text}</p>
                  <p className="mt-1 text-right text-[10px] text-slate-400">{time(message.createdAt)}</p>
                </div>
              </div>
            );
          })}
          {!loading && (!data || data.messages.length === 0) ? (
            <p className="rounded-xl bg-white/90 p-4 text-center text-sm text-slate-500">No messages yet.</p>
          ) : null}
          <div ref={endRef} />
        </div>

        {error ? <p role="alert" className="border-t border-red-100 bg-red-50 px-4 py-2 text-xs text-red-700">{error}</p> : null}

        {closed ? (
          <div className="border-t border-slate-200 bg-white px-5 py-4 text-center text-sm text-slate-500">
            This conversation is closed. Thank you.
          </div>
        ) : human ? (
          <div className="border-t border-slate-200 bg-white px-5 py-4 text-center text-sm text-slate-600">
            An operations teammate has taken over. You can continue replying here.
          </div>
        ) : null}

        {!closed ? (
          <form onSubmit={send} className="flex items-end gap-2 border-t border-slate-200 bg-white p-3">
            <textarea
              value={text}
              onChange={(event) => setText(event.target.value)}
              rows={1}
              aria-label="Your reply"
              onKeyDown={(event) => {
                if (event.key === "Enter" && !event.shiftKey) {
                  event.preventDefault();
                  event.currentTarget.form?.requestSubmit();
                }
              }}
              maxLength={4_000}
              placeholder="Type your reply…"
              className="max-h-28 min-h-11 flex-1 resize-y rounded-2xl border border-slate-200 px-4 py-3 text-sm outline-none focus:border-blue-400"
            />
            <button
              type="submit"
              disabled={sending || !text.trim()}
              className="flex h-11 w-11 items-center justify-center rounded-full bg-blue-500 text-white hover:bg-blue-600 disabled:opacity-40"
              aria-label="Send message"
            >
              <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="m22 2-7 20-4-9-9-4Z" />
                <path d="M22 2 11 13" />
              </svg>
            </button>
          </form>
        ) : null}

        <footer className="bg-white px-4 pb-3 text-center text-[10px] text-slate-400">
          Please do not share payment passwords or OTPs in this chat.
        </footer>
      </section>
    </main>
  );
}
