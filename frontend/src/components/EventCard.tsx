import { useEffect, useState } from "react";
import type { Event } from "../types";

type EventWithVenue = Event & {
  venueName?: string;
};

interface EventCardProps {
  event: Event;
  onBookClick?: (event: Event) => void;
}

const currencyFormatter = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR"
});

const initialCurrentTime = Date.now();

export default function EventCard({ event, onBookClick }: EventCardProps) {
  const [currentTime, setCurrentTime] = useState(initialCurrentTime);
  const eventTime = new Date(event.dateTime).getTime();

  useEffect(() => {
    const timeUntilStart = Math.max(eventTime - Date.now(), 0);
    const timer = window.setTimeout(() => {
      setCurrentTime(Date.now());
    }, timeUntilStart);
    return () => window.clearTimeout(timer);
  }, [eventTime]);

  const hasStarted = eventTime <= currentTime;
  const isSoldOut = event.seatsAvailable <= 0;
  const isUnavailable = hasStarted || isSoldOut;
  const eventDetails: EventWithVenue = event;
  const venueName =
    eventDetails.venue?.name ?? eventDetails.venueName ?? "Venue details unavailable";
  const eventDate = new Date(event.dateTime);
  const formattedDate = Number.isNaN(eventDate.getTime())
    ? "Date to be announced"
    : new Intl.DateTimeFormat(undefined, {
        dateStyle: "medium",
        timeStyle: "short"
      }).format(eventDate);
  const buttonLabel = hasStarted
    ? "Event Started"
    : isSoldOut
      ? "Sold Out"
      : "Book Tickets";

  return (
    <article className="flex h-full flex-col rounded-2xl border border-white/10 bg-bg-surface p-5 transition-colors hover:border-white/20">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <span className="rounded-md border border-white/10 bg-bg-elevated px-2 py-1 text-[11px] font-bold uppercase tracking-wider text-zinc-300">
          {event.eventCode}
        </span>
        <span className="rounded-full border border-accent-green/30 bg-accent-green/15 px-2.5 py-1 text-[11px] font-bold uppercase tracking-wider text-accent-green">
          {event.category}
        </span>
      </div>

      <h2 className="mb-2 line-clamp-2 font-display text-lg font-bold leading-snug text-white">
        {event.name}
      </h2>
      <div className="mb-5 space-y-1 text-xs font-medium text-zinc-400">
        <p>{venueName}</p>
        <p>{formattedDate}</p>
      </div>

      <div className="mt-auto flex items-end justify-between gap-3 border-t border-white/10 pt-4">
        <div>
          <p className="text-xs font-medium text-zinc-400">Ticket price</p>
          <p className="text-base font-semibold tabular-nums text-white">
            {currencyFormatter.format(event.ticketPrice / 100)}
          </p>
        </div>
        <p
          className={`text-right text-xs font-medium tabular-nums ${
            event.seatsAvailable > 0 && !hasStarted
              ? "text-accent-green"
              : "text-zinc-400"
          }`}
        >
          {event.seatsAvailable} {event.seatsAvailable === 1 ? "seat" : "seats"} left
        </p>
      </div>

      <button
        type="button"
        disabled={isUnavailable}
        onClick={() => onBookClick?.(event)}
        className={`mt-4 w-full rounded-lg px-4 py-3 text-sm font-bold transition ${
          isUnavailable
            ? "cursor-not-allowed bg-zinc-800 text-zinc-400 opacity-50"
            : "bg-brand-500 text-white hover:bg-brand-700 active:bg-brand-800"
        }`}
      >
        {buttonLabel}
      </button>
    </article>
  );
}
