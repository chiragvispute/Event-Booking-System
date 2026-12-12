import { lazy, Suspense } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../context/AuthContext";

const ColorBends = lazy(() => import("../components/ColorBends"));

const footerLinkClass =
  "text-sm text-zinc-400 transition-colors hover:text-white";

const categories = [
  { name: "Concerts", detail: "Live music, unforgettable nights", number: "01" },
  { name: "Sports", detail: "Be there for every big moment", number: "02" },
  { name: "Theatre", detail: "Stories worth seeing up close", number: "03" },
  { name: "Conferences", detail: "Ideas, people, and what’s next", number: "04" }
];

const guarantees = [
  {
    number: "01",
    title: "Atomic seat allocation",
    description:
      "Seats are reserved in one transaction, so two people can never book the same spot."
  },
  {
    number: "02",
    title: "Price-lock guarantee",
    description:
      "Your booking keeps the ticket price shown at checkout. No surprises after you book."
  },
  {
    number: "03",
    title: "Flexible pre-event cancellations",
    description:
      "Plans changed? Cancel before showtime and your seats are restored instantly."
  }
];

export default function LandingPage() {
  const { user } = useAuth();
  const categoryHref = user ? "/events" : "/login";

  return (
    <main className="overflow-hidden bg-bg-base text-white">
      <section className="relative isolate mx-auto grid max-w-7xl items-center gap-14 px-4 pb-24 pt-16 sm:px-6 sm:pt-24 lg:grid-cols-[1.05fr_0.95fr] lg:px-8 lg:pb-32 lg:pt-28">
        <div className="absolute inset-0 z-0 opacity-60">
          <Suspense fallback={null}>
            <ColorBends
              className="absolute inset-0"
              colors={["#9B26AF", "#68EFAD", "#7A1EA1"]}
              rotation={90}
              speed={0.12}
              scale={1}
              frequency={1}
              warpStrength={0.8}
              mouseInfluence={0.35}
              noise={0.08}
              parallax={0.25}
              iterations={1}
              intensity={0.9}
              bandWidth={6}
              transparent
            />
          </Suspense>
        </div>
        <div className="pointer-events-none absolute -left-48 top-0 h-96 w-96 rounded-full bg-brand-500/10 blur-3xl" />
        <div className="relative z-10">
          <p className="mb-5 text-xs font-bold uppercase tracking-[0.24em] text-accent-green">
            Your next night out starts here
          </p>
          <h1 className="max-w-3xl font-display text-4xl font-extrabold tracking-tight sm:text-5xl">
            Make room for
            <br />
            <span className="text-zinc-400">something live.</span>
          </h1>
          <p className="mt-6 max-w-xl text-base leading-7 text-zinc-400 sm:text-lg">
            Find the moments worth showing up for. Discover events, book your
            seats, and get ready to be there.
          </p>
          <div className="mt-9 flex flex-wrap gap-3">
            <Link
              to="/register"
              className="rounded-lg bg-brand-500 px-6 py-3.5 text-sm font-bold text-white transition hover:bg-brand-700 active:bg-brand-800"
            >
              Get Started
            </Link>
            <Link
              to="/login"
              className="rounded-lg border border-white/10 bg-bg-elevated px-6 py-3.5 text-sm font-bold text-white transition hover:border-white/20 hover:bg-bg-surface"
            >
              Sign In
            </Link>
          </div>
          <p className="mt-5 text-xs text-zinc-500">
            A better seat for every kind of live.
          </p>
        </div>

        <div className="relative z-10 mx-auto w-full max-w-lg lg:ml-auto">
          <div className="absolute -inset-8 rounded-full bg-brand-500/10 blur-3xl" />
          <article
            className="relative overflow-hidden rounded-3xl border border-white/10 bg-bg-surface p-6 shadow-2xl sm:p-8"
            style={{
              backgroundImage:
                "radial-gradient(circle at 76% 10%, rgba(155, 38, 175, 0.32), transparent 42%)"
            }}
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-xs font-bold uppercase tracking-[0.18em] text-zinc-400">
                  Your ticket preview
                </p>
                <p className="mt-2 font-display text-lg font-bold text-white">
                  The good kind of plans.
                </p>
              </div>
              <span className="rounded-full border border-accent-green/30 bg-accent-green/15 px-3 py-1.5 text-[11px] font-bold uppercase tracking-wider text-accent-green">
                CONFIRMED
              </span>
            </div>

            <div className="my-7 overflow-hidden rounded-2xl border border-white/10 bg-bg-elevated/70 p-5 sm:p-6">
              <div className="flex items-center gap-3">
                <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-brand-500/20 text-lg text-accent-green">
                  ✦
                </div>
                <div>
                  <p className="font-display text-lg font-bold">Afterglow</p>
                  <p className="text-sm text-zinc-400">A night of live music</p>
                </div>
              </div>
              <div className="mt-6 grid grid-cols-2 gap-4 border-t border-white/10 pt-5">
                <div>
                  <p className="text-xs text-zinc-500">WHEN</p>
                  <p className="mt-1 text-sm font-semibold">Friday · 8:00 PM</p>
                </div>
                <div>
                  <p className="text-xs text-zinc-500">WHERE</p>
                  <p className="mt-1 text-sm font-semibold">The Grand Hall</p>
                </div>
              </div>
            </div>

            <div className="flex items-center justify-between gap-4">
              <div>
                <p className="text-xs text-zinc-400">Seats available</p>
                <p className="mt-1 font-display text-2xl font-extrabold tabular-nums text-accent-green">
                  128
                </p>
              </div>
              <div className="flex -space-x-2" aria-label="Three event-goers">
                <span className="h-8 w-8 rounded-full border-2 border-bg-surface bg-brand-700" />
                <span className="h-8 w-8 rounded-full border-2 border-bg-surface bg-accent-green/70" />
                <span className="h-8 w-8 rounded-full border-2 border-bg-surface bg-violet-400" />
              </div>
            </div>
          </article>
          <p className="relative mt-4 text-center text-xs text-zinc-500">
            Real moments. A smoother way to get there.
          </p>
        </div>
      </section>

      <section className="border-y border-white/10 bg-bg-surface/50">
        <div className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
          <div className="mb-7 flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="mb-2 text-xs font-bold uppercase tracking-[0.2em] text-accent-green">
                Find your thing
              </p>
              <h2 className="font-display text-2xl font-bold tracking-tight sm:text-3xl">
                What are you into?
              </h2>
            </div>
            <p className="text-sm text-zinc-400">A good time has many forms.</p>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {categories.map((category) => (
              <Link
                key={category.name}
                to={categoryHref}
                className="group rounded-2xl border border-white/10 bg-bg-surface p-5 transition hover:border-brand-500/50 hover:bg-bg-elevated"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold tabular-nums text-accent-green">
                    {category.number}
                  </span>
                  <span className="text-lg text-zinc-500 transition group-hover:translate-x-1 group-hover:text-white">
                    →
                  </span>
                </div>
                <h3 className="mt-6 font-display text-lg font-bold">{category.name}</h3>
                <p className="mt-1 text-sm text-zinc-400">{category.detail}</p>
              </Link>
            ))}
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-4 py-20 sm:px-6 lg:px-8 lg:py-24">
        <div className="mb-10 max-w-2xl">
          <p className="mb-2 text-xs font-bold uppercase tracking-[0.2em] text-accent-green">
            Good plans, built on trust
          </p>
          <h2 className="font-display text-3xl font-bold tracking-tight sm:text-4xl">
            The details are taken care of.
          </h2>
        </div>
        <div className="grid gap-4 md:grid-cols-3">
          {guarantees.map((guarantee) => (
            <article
              key={guarantee.number}
              className="rounded-2xl border border-white/10 bg-bg-surface p-6 sm:p-7"
            >
              <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-accent-green/30 bg-accent-green/10 text-xs font-bold tabular-nums text-accent-green">
                {guarantee.number}
              </span>
              <h3 className="mt-6 font-display text-lg font-bold">
                {guarantee.title}
              </h3>
              <p className="mt-3 text-sm leading-6 text-zinc-400">
                {guarantee.description}
              </p>
            </article>
          ))}
        </div>
      </section>

      <section className="px-4 pb-16 sm:px-6 lg:px-8">
        <div className="mx-auto flex max-w-7xl flex-col items-start justify-between gap-6 rounded-3xl border border-brand-500/30 bg-bg-surface p-7 sm:p-10 md:flex-row md:items-center">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.2em] text-accent-green">
              Your next favorite event is out there
            </p>
            <h2 className="mt-3 font-display text-2xl font-bold tracking-tight sm:text-3xl">
              Make an account. Make a plan.
            </h2>
            <p className="mt-2 max-w-xl text-sm leading-6 text-zinc-400">
              Register in a moment to browse upcoming events and book your tickets.
            </p>
          </div>
          <Link
            to="/register"
            className="shrink-0 rounded-lg bg-brand-500 px-6 py-3.5 text-sm font-bold text-white transition hover:bg-brand-700 active:bg-brand-800"
          >
            Get Started
          </Link>
        </div>
      </section>

      <footer className="border-t border-white/10">
        <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
          <div className="grid gap-10 border-b border-white/10 pb-10 sm:grid-cols-2 lg:grid-cols-[1.5fr_1fr_1fr]">
            <div>
              <Link to="/" className="font-display text-lg font-extrabold text-white">
                FrontRow
              </Link>
              <p className="mt-3 max-w-sm text-sm leading-6 text-zinc-400">
                Find the moments worth showing up for. Discover events and book
                your next great night out.
              </p>
            </div>
            <nav aria-label="Footer discovery links">
              <h2 className="text-xs font-bold uppercase tracking-wider text-zinc-300">
                Discover
              </h2>
              <ul className="mt-4 space-y-3">
                <li>
                  <Link to={categoryHref} className={footerLinkClass}>
                    Browse events
                  </Link>
                </li>
                <li>
                  <Link to="/register" className={footerLinkClass}>
                    Get started
                  </Link>
                </li>
              </ul>
            </nav>
            <nav aria-label="Footer account links">
              <h2 className="text-xs font-bold uppercase tracking-wider text-zinc-300">
                Your account
              </h2>
              <ul className="mt-4 space-y-3">
                <li>
                  <Link to="/login" className={footerLinkClass}>
                    Sign in
                  </Link>
                </li>
                <li>
                  <Link to="/register" className={footerLinkClass}>
                    Create an account
                  </Link>
                </li>
              </ul>
            </nav>
          </div>
          <div className="flex flex-col gap-3 pt-6 text-xs text-zinc-500 sm:flex-row sm:items-center sm:justify-between">
            <span>© {new Date().getFullYear()} FrontRow. All rights reserved.</span>
            <span>Made with love by chiragvispute</span>
          </div>
        </div>
      </footer>
    </main>
  );
}
