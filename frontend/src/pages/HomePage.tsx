import { useCallback, useEffect, useState, type FormEvent } from "react";
import axios from "axios";
import { Link, useNavigate } from "react-router-dom";
import apiClient from "../api/client";
import BookingModal from "../components/BookingModal";
import EventCard from "../components/EventCard";
import { useAuth } from "../context/AuthContext";
import type { Booking, Event } from "../types";

interface ApiError {
  message?: string;
}

const categories = [
  {
    name: "Concerts",
    detail: "Live music, unforgettable nights",
    icon: "♫"
  },
  {
    name: "Sports",
    detail: "Be there for every big moment",
    icon: "◎"
  },
  {
    name: "Theatre",
    detail: "Stories worth seeing up close",
    icon: "✦"
  },
  {
    name: "Conferences",
    detail: "Ideas, people, and what’s next",
    icon: "↗"
  }
];

function getErrorMessage(error: unknown, resource: "events" | "bookings"): string {
  const fallback =
    resource === "events"
      ? "We couldn't load upcoming events. Check your connection and try again."
      : "We couldn't load your upcoming pass. Check your connection and try again.";

  if (axios.isAxiosError<ApiError>(error)) {
    return error.response?.data?.message || fallback;
  }
  return fallback;
}

function formatDateTime(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? "Date to be announced"
    : new Intl.DateTimeFormat(undefined, {
        dateStyle: "full",
        timeStyle: "short"
      }).format(date);
}

export default function HomePage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [query, setQuery] = useState("");
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [events, setEvents] = useState<Event[]>([]);
  const [isLoadingBookings, setIsLoadingBookings] = useState(true);
  const [isLoadingEvents, setIsLoadingEvents] = useState(true);
  const [bookingsError, setBookingsError] = useState("");
  const [eventsError, setEventsError] = useState("");
  const [selectedEvent, setSelectedEvent] = useState<Event | null>(null);
  const [currentTime, setCurrentTime] = useState(0);

  const loadBookings = useCallback(async () => {
    try {
      const response = await apiClient.get<Booking[]>("/bookings/me");
      setBookings(response.data);
      setCurrentTime(Date.now());
      setBookingsError("");
    } catch (error: unknown) {
      setBookingsError(getErrorMessage(error, "bookings"));
    } finally {
      setIsLoadingBookings(false);
    }
  }, []);

  const loadEvents = useCallback(async () => {
    try {
      const response = await apiClient.get<Event[]>("/events");
      const now = Date.now();
      setEvents(
        response.data
          .filter(
            (event) =>
              !event.isDeleted &&
              event.seatsAvailable > 0 &&
              new Date(event.dateTime).getTime() > now
          )
          .sort(
            (first, second) =>
              new Date(first.dateTime).getTime() -
              new Date(second.dateTime).getTime()
          )
      );
      setEventsError("");
    } catch (error: unknown) {
      setEventsError(getErrorMessage(error, "events"));
    } finally {
      setIsLoadingEvents(false);
    }
  }, []);

  useEffect(() => {
    void Promise.resolve().then(() =>
      Promise.all([loadBookings(), loadEvents()])
    );
  }, [loadBookings, loadEvents]);

  const nextBooking = bookings
    .filter((booking) => {
      if (booking.status !== "CONFIRMED" || !booking.event) {
        return false;
      }
      const eventTime = new Date(booking.event.dateTime).getTime();
      return Number.isFinite(eventTime) && eventTime > currentTime;
    })
    .sort(
      (first, second) =>
        new Date(first.event!.dateTime).getTime() -
        new Date(second.event!.dateTime).getTime()
    )[0];

  useEffect(() => {
    if (!nextBooking?.event) {
      return;
    }
    const timeUntilStart =
      new Date(nextBooking.event.dateTime).getTime() - Date.now();
    const timeout = window.setTimeout(
      () => setCurrentTime(Date.now()),
      Math.max(timeUntilStart, 0)
    );
    return () => window.clearTimeout(timeout);
  }, [nextBooking]);

  const handleSearch = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const searchTerm = query.trim();
    navigate(
      searchTerm ? `/events?name=${encodeURIComponent(searchTerm)}` : "/events"
    );
  };

  const refreshDashboardData = () => {
    setIsLoadingBookings(true);
    setIsLoadingEvents(true);
    void Promise.all([loadBookings(), loadEvents()]);
  };

  const displayName =
    user && "name" in user && typeof user.name === "string" && user.name.trim()
      ? user.name.trim()
      : user?.email.split("@")[0] || "there";

  return (
    <main className="mx-auto max-w-7xl space-y-12 px-4 py-8 sm:space-y-16 sm:px-6 sm:py-12 lg:px-8">
      <section
        className="relative isolate overflow-hidden rounded-3xl border border-white/10 bg-bg-surface px-6 py-8 sm:px-10 sm:py-12"
        style={{
          backgroundImage:
            "radial-gradient(ellipse at 82% 0%, rgba(155, 38, 175, 0.28), transparent 48%)"
        }}
      >
        <div className="relative z-10 max-w-3xl">
          <p className="mb-3 text-xs font-bold uppercase tracking-[0.2em] text-accent-green">
            Your next night out starts here
          </p>
          <h1 className="font-display text-3xl font-extrabold tracking-tight text-white sm:text-4xl">
            Welcome back, {displayName}
          </h1>
          <p className="mt-3 max-w-xl text-sm leading-6 text-zinc-400 sm:text-base">
            Find the moments worth showing up for. Your next great experience
            is just around the corner.
          </p>

          <form
            onSubmit={handleSearch}
            className="mt-7 flex max-w-xl flex-col gap-3 sm:flex-row"
          >
            <label htmlFor="home-event-search" className="sr-only">
              Search upcoming events
            </label>
            <input
              id="home-event-search"
              type="search"
              value={query}
              onChange={(changeEvent) => setQuery(changeEvent.currentTarget.value)}
              placeholder="Search events by name"
              className="min-w-0 flex-1 rounded-lg border border-white/10 bg-bg-elevated px-4 py-3 text-sm text-white outline-none placeholder:text-zinc-500 focus:border-brand-500 focus:ring-2 focus:ring-brand-500/30"
            />
            <button
              type="submit"
              className="rounded-lg bg-brand-500 px-5 py-3 text-sm font-bold text-white transition hover:bg-brand-700 active:bg-brand-800"
            >
              Search events
            </button>
          </form>
        </div>
      </section>

      <section aria-labelledby="next-pass-heading">
        <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="mb-1 text-xs font-bold uppercase tracking-[0.18em] text-accent-green">
              Already looking forward to it
            </p>
            <h2
              id="next-pass-heading"
              className="font-display text-2xl font-bold tracking-tight text-white"
            >
              Your next upcoming pass
            </h2>
          </div>
          <Link
            to="/my-bookings"
            className="text-sm font-semibold text-zinc-300 transition hover:text-white"
          >
            All my bookings <span aria-hidden="true">→</span>
          </Link>
        </div>

        {bookingsError ? (
          <div
            role="alert"
            className="rounded-2xl border border-red-500/30 bg-red-500/10 px-5 py-4 text-sm text-red-300"
          >
            {bookingsError}
          </div>
        ) : isLoadingBookings ? (
          <div
            aria-label="Loading upcoming pass"
            className="h-36 animate-pulse rounded-2xl border border-white/10 bg-bg-surface"
          />
        ) : nextBooking?.event ? (
          <article className="rounded-2xl border border-white/10 bg-bg-surface p-5 sm:p-7">
            <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0">
                <div className="mb-3 flex flex-wrap items-center gap-3">
                  <span className="rounded-full border border-accent-green/30 bg-accent-green/15 px-2.5 py-1 text-[11px] font-bold uppercase tracking-wider text-accent-green">
                    CONFIRMED
                  </span>
                  <span className="text-xs font-medium text-zinc-400">
                    Your next event
                  </span>
                </div>
                <h3 className="font-display text-xl font-bold leading-snug text-white sm:text-2xl">
                  {nextBooking.event.name}
                </h3>
                <p className="mt-1 text-sm text-zinc-400">
                  {nextBooking.event.venue?.name ?? "Venue details unavailable"}
                </p>
                <p className="mt-3 text-sm text-zinc-300">
                  {formatDateTime(nextBooking.event.dateTime)}
                </p>
              </div>
              <div className="flex shrink-0 items-center justify-between gap-5 border-t border-white/10 pt-4 sm:flex-col sm:items-end sm:border-l sm:border-t-0 sm:pl-6 sm:pt-0">
                <div className="sm:text-right">
                  <p className="text-xs font-medium text-zinc-400">Tickets</p>
                  <p className="mt-1 text-2xl font-bold tabular-nums text-accent-green">
                    {nextBooking.tickets}
                  </p>
                </div>
                <Link
                  to="/my-bookings"
                  className="rounded-lg border border-white/10 bg-bg-elevated px-4 py-2.5 text-sm font-semibold text-white transition hover:border-white/20 hover:bg-bg-surface"
                >
                  View pass
                </Link>
              </div>
            </div>
          </article>
        ) : (
          <div className="rounded-2xl border border-white/10 bg-bg-surface px-6 py-8 sm:px-8">
            <h3 className="font-display text-lg font-bold text-white">
              No upcoming passes yet
            </h3>
            <p className="mt-2 text-sm text-zinc-400">
              Find something you love and make a plan.
            </p>
            <Link
              to="/events"
              className="mt-5 inline-flex rounded-lg bg-brand-500 px-4 py-2.5 text-sm font-bold text-white transition hover:bg-brand-700 active:bg-brand-800"
            >
              Explore events
            </Link>
          </div>
        )}
      </section>

      <section aria-labelledby="categories-heading">
        <div className="mb-5">
          <p className="mb-1 text-xs font-bold uppercase tracking-[0.18em] text-accent-green">
            Find your thing
          </p>
          <h2
            id="categories-heading"
            className="font-display text-2xl font-bold tracking-tight text-white"
          >
            Explore by category
          </h2>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {categories.map((category, index) => (
            <Link
              key={category.name}
              to={`/events?category=${encodeURIComponent(category.name)}`}
              className="group rounded-2xl border border-white/10 bg-bg-surface p-5 transition hover:border-brand-500/50 hover:bg-bg-elevated"
            >
              <div className="flex items-center justify-between">
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-500/15 font-display text-xl text-accent-green">
                  {category.icon}
                </span>
                <span className="text-xs font-bold tabular-nums text-zinc-500">
                  0{index + 1}
                </span>
              </div>
              <h3 className="mt-5 font-display text-lg font-bold text-white">
                {category.name}
              </h3>
              <p className="mt-1 text-sm text-zinc-400">{category.detail}</p>
            </Link>
          ))}
        </div>
      </section>

      <section aria-labelledby="featured-events-heading">
        <div className="mb-5 flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="mb-1 text-xs font-bold uppercase tracking-[0.18em] text-accent-green">
              Handpicked for you
            </p>
            <h2
              id="featured-events-heading"
              className="font-display text-2xl font-bold tracking-tight text-white"
            >
              Featured upcoming events
            </h2>
          </div>
          <Link
            to="/events"
            className="text-sm font-semibold text-zinc-300 transition hover:text-white"
          >
            View All Events <span aria-hidden="true">→</span>
          </Link>
        </div>

        {eventsError ? (
          <div
            role="alert"
            className="rounded-2xl border border-red-500/30 bg-red-500/10 px-5 py-4 text-sm text-red-300"
          >
            {eventsError}
          </div>
        ) : isLoadingEvents ? (
          <div
            aria-label="Loading featured events"
            className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4"
          >
            {Array.from({ length: 4 }, (_, index) => (
              <div
                key={index}
                className="h-64 animate-pulse rounded-2xl border border-white/10 bg-bg-surface"
              />
            ))}
          </div>
        ) : events.length > 0 ? (
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {events.slice(0, 4).map((event) => (
              <EventCard
                key={event.id}
                event={event}
                onBookClick={setSelectedEvent}
              />
            ))}
          </div>
        ) : (
          <div className="rounded-2xl border border-white/10 bg-bg-surface px-6 py-10 text-center">
            <h3 className="font-display text-lg font-bold text-white">
              No upcoming events just yet
            </h3>
            <p className="mt-2 text-sm text-zinc-400">
              Please check back soon for new experiences.
            </p>
          </div>
        )}
      </section>

      {selectedEvent && (
        <BookingModal
          event={selectedEvent}
          onClose={() => setSelectedEvent(null)}
          onSuccess={refreshDashboardData}
        />
      )}
    </main>
  );
}
