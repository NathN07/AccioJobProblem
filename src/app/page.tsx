const steps = [
  ["Delivery fails", "The TMS reports the NDR by webhook or polling."],
  ["Customer replies", "Web chat in English, Hindi, Hinglish or Tamil."],
  ["TMS updated", "New slot, address, prepaid or return is written back."],
];

export default function HomePage() {
  return (
    <main className="min-h-screen bg-slate-950 text-white">
      <div className="mx-auto flex min-h-screen max-w-6xl flex-col px-6 py-8">
        <nav className="flex items-center justify-between">
          <p className="text-lg font-extrabold tracking-tight">
            Dellivery<span className="text-blue-500">.</span>
          </p>
          <a href="/ops" className="rounded-full border border-white/20 px-4 py-2 text-sm font-semibold hover:bg-white/10">
            Operator sign in
          </a>
        </nav>

        <div className="grid flex-1 items-center gap-12 py-14 lg:grid-cols-[1.15fr_0.85fr]">
          <div>
            <h1 className="text-5xl font-extrabold leading-[1.05] tracking-tight sm:text-6xl">
              A failed delivery is not a <span className="text-blue-500">return</span> yet.
            </h1>
            <p className="mt-6 max-w-xl text-lg leading-8 text-white/70">
              NDR Rescue chats with the customer in their language, fixes the problem
              and tells the courier what to do next.
            </p>
            <a href="/ops" className="mt-9 inline-block rounded-full bg-blue-500 px-6 py-3 font-bold text-slate-950 hover:bg-blue-400">
              Open operations console
            </a>
          </div>

          <div aria-label="Example conversation" className="space-y-3 rounded-[2rem] bg-slate-50 p-6 text-sm text-slate-900">
            <p className="text-xs font-semibold text-slate-500">Example conversation</p>
            <p className="max-w-[85%] rounded-2xl rounded-bl-md bg-white p-4 leading-6">
              Namaste! Courier aapse contact nahi kar paaya. Kaunsa din aur time sahi rahega?
            </p>
            <p className="ml-auto w-fit rounded-2xl rounded-br-md bg-slate-900 p-4 text-white">Kal shaam ko</p>
            <p className="max-w-[85%] rounded-2xl rounded-bl-md bg-white p-4 leading-6">
              Done. Kal evening slot ke liye re-attempt schedule kar di gayi hai.
            </p>
          </div>
        </div>

        <ol className="grid gap-6 border-t border-white/15 pt-8 sm:grid-cols-3">
          {steps.map(([title, detail], index) => (
            <li key={title}>
              <p className="text-sm font-bold text-blue-400">{index + 1}. {title}</p>
              <p className="mt-2 text-sm leading-6 text-white/60">{detail}</p>
            </li>
          ))}
        </ol>
      </div>
    </main>
  );
}
