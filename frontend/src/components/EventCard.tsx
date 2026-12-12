import { useEffect, useState } from "react";
import { useAuth } from "../context/AuthContext";
import type { Event } from "../types";
import {
  toggleSavedEvent,
  useIsEventSaved
} from "../utils/savedEvents";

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
  const { user } = useAuth();
  const [currentTime, setCurrentTime] = useState(initialCurrentTime);
  const [shareMessage, setShareMessage] = useState("");
  const userId = user?.id ?? null;
  const isSaved = useIsEventSaved(userId, event.id);
  const eventTime = new Date(event.dateTime).getTime();

  useEffect(() => {
    const timeUntilStart = Math.max(eventTime - Date.now(), 0);
    const timer = window.setTimeout(() => {
      setCurrentTime(Date.now());
    }, timeUntilStart);
    return () => window.clearTimeout(timer);
  }, [eventTime]);

  useEffect(() => {
    if (!shareMessage) {
      return;
    }
    const timeout = window.setTimeout(() => setShareMessage(""), 3000);
    return () => window.clearTimeout(timeout);
  }, [shareMessage]);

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
  const tiers = event.tiers ?? [];
  const lowestTierPrice =
    tiers.length > 0
      ? Math.min(...tiers.map((tier) => tier.price))
      : event.ticketPrice;
  const inviteUrl = `${window.location.origin}/events?name=${encodeURIComponent(event.name)}`;
  const inviteText = `Join me at ${event.name} at ${venueName} on ${formattedDate}. ${inviteUrl}`;

  const handleShare = async () => {
    setShareMessage("");
    if (typeof navigator.share === "function") {
      try {
        await navigator.share({
          title: event.name,
          text: `Join me at ${event.name} at ${venueName} on ${formattedDate}.`,
          url: inviteUrl
        });
        return;
      } catch (error) {
        if (error instanceof DOMException && error.name === "AbortError") {
          return;
        }
      }
    }

    try {
      await navigator.clipboard.writeText(inviteText);
      setShareMessage("Invite link copied!");
    } catch {
      setShareMessage("Unable to copy the invite link.");
    }
  };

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

      <div className="mb-3 flex items-center justify-between gap-2">
        <div className="flex gap-2">
          <button
            type="button"
            aria-label={isSaved ? "Remove from saved events" : "Save event"}
            aria-pressed={isSaved}
            onClick={() => toggleSavedEvent(userId, event.id)}
            className={`rounded-lg border px-3 py-2 text-sm font-semibold transition ${
              isSaved
                ? "border-red-400/30 bg-red-500/10 text-red-300"
                : "border-white/10 text-zinc-300 hover:bg-bg-elevated hover:text-white"
            }`}
          >
            <span aria-hidden="true">{isSaved ? "♥" : "♡"}</span>
            <span className="sr-only">{isSaved ? "Saved" : "Save"}</span>
          </button>
          <button
            type="button"
            onClick={() => void handleShare()}
            className="rounded-lg border border-white/10 px-3 py-2 text-xs font-bold text-zinc-300 transition hover:bg-bg-elevated hover:text-white"
          >
            Share
          </button>
        </div>
        {event.seatsAvailable > 0 &&
          event.seatsAvailable <= 15 &&
          !hasStarted && (
            <span className="animate-pulse rounded-full border border-accent-green/30 bg-accent-green/15 px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-accent-green">
              Fast filling • {event.seatsAvailable} left
            </span>
          )}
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
          <p className="text-xs font-medium text-zinc-400">
            {tiers.length > 1 ? "Starting from" : "Ticket price"}
          </p>
          <p className="text-base font-semibold tabular-nums text-white">
            {currencyFormatter.format(lowestTierPrice / 100)}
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
      {shareMessage && (
        <p role="status" className="mt-2 text-center text-xs text-accent-green">
          {shareMessage}
        </p>
      )}
    </article>
  );
}
