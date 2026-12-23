export default function HomePage() {
  return (
    <main className="mx-auto flex min-h-screen max-w-5xl flex-col justify-center px-6 py-16">
      <div className="mb-5 inline-flex w-fit items-center gap-2 rounded-full border border-slate-200 bg-white px-3 py-1 text-sm text-slate-600">
        <span className="h-2 w-2 rounded-full bg-emerald-500" />
        Milestone 1 · Foundation
      </div>

      <h1 className="max-w-3xl text-4xl font-semibold tracking-tight text-slate-950 sm:text-5xl">
        Rescue more deliveries.
        <br />
        Make every outcome visible.
      </h1>

      <p className="mt-5 max-w-2xl text-lg leading-8 text-slate-600">
        Dellivery NDR Rescue is the foundation for a multilingual customer
        conversation workflow, resilient TMS write-backs, and an operations
        console.
      </p>

      <div className="mt-10 grid gap-4 sm:grid-cols-3">
        {[
          ["Customer experience", "English · Hindi · Hinglish · Tamil"],
          ["Integration", "Retry-safe TMS operations"],
          ["Operations", "Conversation timeline and human takeover"],
        ].map(([title, detail]) => (
          <section
            key={title}
            className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
          >
            <h2 className="font-medium text-slate-900">{title}</h2>
            <p className="mt-2 text-sm leading-6 text-slate-600">{detail}</p>
          </section>
        ))}
      </div>

      <p className="mt-10 text-sm text-slate-500">
        The application scaffold is ready. Integration and conversation
        functionality will be added in the next milestones.
      </p>
    </main>
  );
}
