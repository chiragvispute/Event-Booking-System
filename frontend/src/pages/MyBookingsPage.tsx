import { useCallback, useEffect, useState } from "react";
import axios from "axios";
import apiClient from "../api/client";
import type { Booking } from "../types";

interface ApiError {
  message?: string;
}

function getErrorMessage(error: unknown, action: "load" | "cancel"): string {
  if (axios.isAxiosError<ApiError>(error)) {
    return (
      error.response?.data?.message ||
      (action === "cancel"
        ? "We couldn't cancel this booking. Please try again."
        : "We couldn't load your bookings. Check your connection and try again.")
    );
  }
  return action === "cancel"
    ? "We couldn't cancel this booking. Please try again."
    : "We couldn't load your bookings. Please try again.";
}

function formatDateTime(value: string | undefined): string {
  if (!value) {
    return "Date to be announced";
  }
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? "Date to be announced"
    : new Intl.DateTimeFormat(undefined, {
        dateStyle: "medium",
        timeStyle: "short"
      }).format(date);
}

const currencyFormatter = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR"
});

export default function MyBookingsPage() {
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState("");
  const [cancellingBookingId, setCancellingBookingId] = useState<string | null>(
    null
  );
  const [currentTime, setCurrentTime] = useState<number | null>(null);

  const loadBookings = useCallback(async () => {
    setIsLoading(true);
    setErrorMessage("");
    try {
      const response = await apiClient.get<Booking[]>("/bookings/me");
      setBookings(response.data);
      setCurrentTime(Date.now());
    } catch (error: unknown) {
      setErrorMessage(getErrorMessage(error, "load"));
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    const loadInitialBookings = async () => {
      await loadBookings();
    };
    void loadInitialBookings();
  }, [loadBookings]);

  const nextCancellationDeadline =
    currentTime === null
      ? Number.POSITIVE_INFINITY
      : bookings.reduce((nextDeadline, booking) => {
          if (booking.status !== "CONFIRMED" || !booking.event) {
            return nextDeadline;
          }

          const eventTime = new Date(booking.event.dateTime).getTime();
          return eventTime > currentTime
            ? Math.min(nextDeadline, eventTime)
            : nextDeadline;
        }, Number.POSITIVE_INFINITY);

  useEffect(() => {
    if (!Number.isFinite(nextCancellationDeadline)) {
      return;
    }

    const timeout = window.setTimeout(
      () => setCurrentTime(Date.now()),
      Math.max(nextCancellationDeadline - Date.now(), 0)
    );
    return () => window.clearTimeout(timeout);
  }, [nextCancellationDeadline]);

  const handleCancel = async (booking: Booking) => {
    if (booking.status !== "CONFIRMED" || !booking.event) {
      return;
    }
    const eventTime = new Date(booking.event.dateTime).getTime();
    if (
      !Number.isFinite(eventTime) ||
      currentTime === null ||
      eventTime <= currentTime ||
      !window.confirm("Are you sure you want to cancel this booking?")
    ) {
      return;
    }

    setCancellingBookingId(booking.id);
    setErrorMessage("");
    try {
      await apiClient.post(`/bookings/${booking.id}/cancel`);
      await loadBookings();
    } catch (error: unknown) {
      setErrorMessage(getErrorMessage(error, "cancel"));
    } finally {
      setCancellingBookingId(null);
    }
  };

  return (
    <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 sm:py-12 lg:px-8">
      <div className="mb-8">
        <p className="mb-2 text-xs font-bold uppercase tracking-[0.2em] text-accent-green">
          Your tickets
        </p>
        <h1 className="font-display text-4xl font-extrabold tracking-tight text-white">
          My Bookings
        </h1>
      </div>

      {errorMessage && (
        <div
          role="alert"
          className="mb-6 rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-300"
        >
          {errorMessage}
        </div>
      )}

      {isLoading ? (
        <div
          aria-label="Loading bookings"
          className="rounded-2xl border border-white/10 bg-bg-surface p-6 text-sm text-zinc-400"
        >
          Loading your bookings...
        </div>
      ) : bookings.length === 0 ? (
        <div className="rounded-2xl border border-white/10 bg-bg-surface px-6 py-12 text-center">
          <h2 className="font-display text-lg font-bold text-white">
            No bookings yet
          </h2>
          <p className="mt-2 text-sm text-zinc-400">
            Your booked tickets will appear here.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
          {bookings.map((booking) => {
            const event = booking.event;
            const eventDateTime = event?.dateTime;
            const canCancel =
              booking.status === "CONFIRMED" &&
              currentTime !== null &&
              eventDateTime !== undefined &&
              new Date(eventDateTime).getTime() > currentTime;

            return (
              <article
                key={booking.id}
                className="rounded-2xl border border-white/10 bg-bg-surface p-5 sm:p-6"
              >
                <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h2 className="font-display text-lg font-bold leading-snug text-white">
                      {event?.name ?? "Event details unavailable"}
                    </h2>
                    <p className="mt-1 text-sm text-zinc-400">
                      {event?.venue?.name ?? "Venue details unavailable"}
                    </p>
                  </div>
                  <span
                    className={`rounded-full border px-2.5 py-1 text-[11px] font-bold uppercase tracking-wider ${
                      booking.status === "CONFIRMED"
                        ? "border-accent-green/30 bg-accent-green/15 text-accent-green"
                        : "border-red-500/30 bg-red-500/10 text-red-300"
                    }`}
                  >
                    {booking.status}
                  </span>
                </div>

                <dl className="space-y-3 border-t border-white/10 pt-4 text-sm">
                  <div className="flex items-start justify-between gap-4">
                    <dt className="text-zinc-400">Event date</dt>
                    <dd className="text-right text-zinc-200">
                      {formatDateTime(eventDateTime)}
                    </dd>
                  </div>
                  <div className="flex items-start justify-between gap-4">
                    <dt className="text-zinc-400">Booked</dt>
                    <dd className="text-right text-zinc-200">
                      {formatDateTime(booking.bookedAt)}
                    </dd>
                  </div>
                  <div className="flex items-center justify-between gap-4">
                    <dt className="text-zinc-400">Tickets</dt>
                    <dd className="font-semibold tabular-nums text-zinc-200">
                      {booking.tickets}
                    </dd>
                  </div>
                  <div className="flex items-center justify-between gap-4">
                    <dt className="text-zinc-400">Total paid</dt>
                    <dd className="font-semibold tabular-nums text-accent-green">
                      {currencyFormatter.format(booking.totalPrice / 100)}
                    </dd>
                  </div>
                </dl>

                {canCancel && (
                  <button
                    type="button"
                    disabled={cancellingBookingId === booking.id}
                    onClick={() => void handleCancel(booking)}
                    className="mt-5 w-full rounded-lg border border-red-500/30 px-4 py-2.5 text-sm font-bold text-red-300 transition hover:bg-red-500/10 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {cancellingBookingId === booking.id
                      ? "Cancelling..."
                      : "Cancel Booking"}
                  </button>
                )}
              </article>
            );
          })}
        </div>
      )}
    </main>
  );
}
