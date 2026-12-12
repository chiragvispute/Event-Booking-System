import { useCallback, useEffect, useState } from "react";
import axios from "axios";
import { QRCodeSVG } from "qrcode.react";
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
  const [ticketBooking, setTicketBooking] = useState<Booking | null>(null);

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

  const downloadCalendar = (booking: Booking) => {
    const event = booking.event;
    if (!event) {
      return;
    }

    const start = new Date(event.dateTime);
    if (Number.isNaN(start.getTime())) {
      return;
    }
    const end = new Date(start.getTime() + 60 * 60 * 1000);
    const formatIcsDate = (date: Date) =>
      date.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
    const escapeIcsText = (value: string) =>
      value
        .replace(/\\/g, "\\\\")
        .replace(/,/g, "\\,")
        .replace(/;/g, "\\;")
        .replace(/\r?\n/g, "\\n");
    const location = event.venue?.name ?? "Venue details unavailable";
    const calendar = [
      "BEGIN:VCALENDAR",
      "VERSION:2.0",
      "PRODID:-//StagePass//M-Ticket//EN",
      "CALSCALE:GREGORIAN",
      "BEGIN:VEVENT",
      `UID:booking-${booking.id}@stagepass`,
      `DTSTAMP:${formatIcsDate(new Date())}`,
      `DTSTART:${formatIcsDate(start)}`,
      `DTEND:${formatIcsDate(end)}`,
      `SUMMARY:${escapeIcsText(event.name)}`,
      `LOCATION:${escapeIcsText(location)}`,
      `DESCRIPTION:${escapeIcsText(`StagePass booking ${booking.id}`)}`,
      "END:VEVENT",
      "END:VCALENDAR"
    ].join("\r\n") + "\r\n";
    const blob = new Blob([calendar], { type: "text/calendar;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const downloadLink = document.createElement("a");
    downloadLink.href = url;
    const safeEventCode = event.eventCode.replace(/[^a-zA-Z0-9_-]/g, "-");
    downloadLink.download = `StagePass-${safeEventCode}.ics`;
    downloadLink.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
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
                {booking.status === "CONFIRMED" && (
                  <button
                    type="button"
                    onClick={() => setTicketBooking(booking)}
                    className="mt-3 w-full rounded-lg bg-brand-500 px-4 py-2.5 text-sm font-bold text-white transition hover:bg-brand-700 active:bg-brand-800"
                  >
                    View M-Ticket
                  </button>
                )}
              </article>
            );
          })}
        </div>
      )}

      {ticketBooking?.event && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/80 p-4"
          onMouseDown={(mouseEvent) => {
            if (mouseEvent.target === mouseEvent.currentTarget) {
              setTicketBooking(null);
            }
          }}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="m-ticket-title"
            className="my-auto w-full max-w-lg overflow-hidden rounded-2xl border border-white/10 bg-bg-surface shadow-2xl"
          >
            <div className="flex items-start justify-between gap-4 border-b border-white/10 bg-bg-elevated p-5">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-accent-green">
                  StagePass • M-Ticket
                </p>
                <h2
                  id="m-ticket-title"
                  className="mt-2 font-display text-2xl font-bold tracking-tight text-white"
                >
                  {ticketBooking.event.name}
                </h2>
              </div>
              <button
                type="button"
                aria-label="Close M-Ticket"
                onClick={() => setTicketBooking(null)}
                className="rounded-lg px-2 py-1 text-xl leading-none text-zinc-400 hover:bg-bg-surface hover:text-white"
              >
                &times;
              </button>
            </div>

            <div className="space-y-5 p-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <span className="rounded-md border border-white/10 bg-bg-elevated px-2.5 py-1 text-[11px] font-bold uppercase tracking-wider text-zinc-300">
                  {ticketBooking.event.eventCode}
                </span>
                <span className="rounded-full border border-accent-green/30 bg-accent-green/15 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-accent-green">
                  {ticketBooking.tier?.name ?? "General"}
                </span>
              </div>

              <div className="space-y-1">
                <p className="text-sm font-semibold text-white">
                  {ticketBooking.event.venue?.name ?? "Venue details unavailable"}
                </p>
                <p className="text-xs text-zinc-400">
                  {formatDateTime(ticketBooking.event.dateTime)}
                </p>
              </div>

              <dl className="grid grid-cols-2 gap-4 border-y border-dashed border-white/15 py-4 text-sm">
                <div>
                  <dt className="text-xs text-zinc-400">Booking ID</dt>
                  <dd className="mt-1 break-all font-mono text-xs text-zinc-200">
                    {ticketBooking.id}
                  </dd>
                </div>
                <div className="text-right">
                  <dt className="text-xs text-zinc-400">Tickets</dt>
                  <dd className="mt-1 font-semibold tabular-nums text-white">
                    {ticketBooking.tickets}
                  </dd>
                </div>
                <div className="col-span-2 flex items-center justify-between">
                  <dt className="text-xs text-zinc-400">Locked-in total paid</dt>
                  <dd className="font-semibold tabular-nums text-accent-green">
                    {currencyFormatter.format(ticketBooking.totalPrice / 100)}
                  </dd>
                </div>
              </dl>

              <div className="flex flex-col items-center gap-2 rounded-lg bg-white p-4">
                <QRCodeSVG
                  value={JSON.stringify({
                    type: "stagepass-ticket",
                    version: 1,
                    bookingId: ticketBooking.id,
                    eventCode: ticketBooking.event.eventCode,
                    tier: ticketBooking.tier?.name ?? "General",
                    tickets: ticketBooking.tickets
                  })}
                  size={220}
                  level="H"
                  includeMargin
                  fgColor="#0b0b0f"
                  bgColor="#ffffff"
                  title="Scannable StagePass ticket QR code"
                />
                <p className="text-center text-xs text-zinc-600">
                  Scan for booking and ticket details
                </p>
              </div>

              <button
                type="button"
                onClick={() => downloadCalendar(ticketBooking)}
                className="w-full rounded-lg border border-white/10 px-4 py-3 text-sm font-bold text-zinc-200 transition hover:bg-bg-elevated hover:text-white"
              >
                Add to Calendar (.ics)
              </button>
            </div>
          </section>
        </div>
      )}
    </main>
  );
}
