/**
 * 🎨 The ABC of UI — 42 микро-аниматсия дар як саҳифа.
 *
 * Саҳифаи алоҳидаи демонстратсионӣ, ки тамоми 42 кортро нишон медиҳад.
 * HTML/CSS/JS-и аслӣ дар `public/abc-of-ui.html` ҷойгир аст ва тавассути
 * iframe нишон дода мешавад — услубҳои он ба барномаи асосӣ таъсир
 * намерасонанд (ҳеҷ conflict бо Tailwind/CSS-и умумӣ нест).
 */
export default function AbcOfUi() {
  return (
    <section className="mx-auto w-full max-w-[760px] px-3 py-5">
      <header className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-[var(--mf-text)]">
            The ABC of UI
          </h1>
          <p className="mt-1 text-xs font-medium text-[var(--mf-text-2)]">
            42 micro-interactions &middot; 6 &times; 7
          </p>
        </div>
        <a
          href="/abc-of-ui.html"
          target="_blank"
          rel="noreferrer"
          className="min-h-[44px] rounded-2xl border border-white/50 bg-white/70 px-4 py-2 text-xs font-semibold text-[var(--mf-text)] shadow-sm backdrop-blur transition hover:bg-white"
        >
          &#8599; Намунаро дар равзанаи нав кушодан
        </a>
      </header>

      <iframe
        src="/abc-of-ui.html"
        title="The ABC of UI — 42 микро-аниматсия"
        className="block w-full rounded-[24px] border border-white/50 bg-white shadow-[0_18px_50px_rgba(16,24,40,.16)]"
        style={{ aspectRatio: "9 / 16" }}
      />

      <p className="mt-4 text-center text-[11px] text-[var(--mf-text-2)]">
        Ҳамаи 42 аниматсия даврашонро такрор мекунанд. Ҳангоми
        &laquo;prefers-reduced-motion&raquo; ҳаракат қатъ мешавад.
      </p>
    </section>
  );
}
