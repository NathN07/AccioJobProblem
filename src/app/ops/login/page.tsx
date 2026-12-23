"use client";

import { useState, type FormEvent } from "react";

export default function OpsLoginPage() {
  const [token, setToken] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");

    try {
      const response = await fetch("/api/ops/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token }),
      });
      if (!response.ok) {
        const body = (await response.json()) as { error?: string };
        throw new Error(body.error ?? "Unable to sign in.");
      }
      window.location.assign("/ops");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to sign in.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-950 px-4 py-10">
      <section className="w-full max-w-md rounded-3xl border border-slate-800 bg-slate-900 p-8 shadow-2xl">
        <div className="mb-8 flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-blue-500 text-lg font-bold text-white">
            D
          </div>
          <div>
            <p className="text-sm font-semibold tracking-wide text-white">DELLIVERY</p>
            <p className="text-xs text-slate-400">NDR Rescue · Operations</p>
          </div>
        </div>

        <h1 className="text-2xl font-semibold text-white">Operations sign in</h1>
        <p className="mt-2 text-sm leading-6 text-slate-400">
          Enter the operator access token configured by the deployment owner.
        </p>

        <form className="mt-7 space-y-4" onSubmit={submit}>
          <label className="block">
            <span className="mb-2 block text-sm font-medium text-slate-300">
              Access token
            </span>
            <input
              type="password"
              value={token}
              onChange={(event) => setToken(event.target.value)}
              autoComplete="current-password"
              required
              className="w-full rounded-xl border border-slate-700 bg-slate-950 px-4 py-3 text-sm text-white outline-none ring-blue-500 transition focus:ring-2"
              placeholder="Your operator token"
            />
          </label>

          {error ? (
            <p role="alert" className="rounded-xl bg-red-950/60 px-3 py-2 text-sm text-red-300">
              {error}
            </p>
          ) : null}

          <button
            type="submit"
            disabled={busy || !token}
            className="w-full rounded-xl bg-blue-500 px-4 py-3 text-sm font-semibold text-white transition hover:bg-blue-400 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {busy ? "Signing in…" : "Continue to operations"}
          </button>
        </form>

        <p className="mt-8 text-xs leading-5 text-slate-500">
          This console is intended for authorized Dellivery operations staff.
          Sessions use an HTTP-only cookie.
        </p>
      </section>
    </main>
  );
}
