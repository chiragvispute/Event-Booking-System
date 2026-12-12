import { useCallback, useEffect, useState } from "react";
import axios from "axios";
import AddSeatsModal from "../components/AddSeatsModal";
import EventFormModal from "../components/EventFormModal";
import apiClient from "../api/client";
import type { Event } from "../types";

interface ApiError {
  message?: string;
}

function getErrorMessage(error: unknown): string {
  if (axios.isAxiosError<ApiError>(error)) {
    return (
      error.response?.data?.message ||
      "We couldn't complete this request. Please try again."
    );
  }
  return "We couldn't complete this request. Please try again.";
}

function formatDateTime(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? "Date unavailable"
    : new Intl.DateTimeFormat(undefined, {
        dateStyle: "medium",
        timeStyle: "short"
      }).format(date);
}

const currencyFormatter = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR"
});

export default function AdminDashboardPage() {
  const [events, setEvents] = useState<Event[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState("");
  const [selectedEvent, setSelectedEvent] = useState<Event | null>(null);
  const [isCreatingEvent, setIsCreatingEvent] = useState(false);
  const [eventForSeats, setEventForSeats] = useState<Event | null>(null);
  const [deletingEventId, setDeletingEventId] = useState<string | null>(null);

  const loadEvents = useCallback(async () => {
    try {
      const response = await apiClient.get<Event[]>("/events");
      setErrorMessage("");
      setEvents(response.data);
    } catch (error: unknown) {
      setErrorMessage(getErrorMessage(error));
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    let isActive = true;

    const loadInitialEvents = async () => {
      try {
        const response = await apiClient.get<Event[]>("/events");
        if (isActive) {
          setEvents(response.data);
        }
      } catch (error: unknown) {
        if (isActive) {
          setErrorMessage(getErrorMessage(error));
        }
      } finally {
        if (isActive) {
          setIsLoading(false);
        }
      }
    };

    void loadInitialEvents();
    return () => {
      isActive = false;
    };
  }, []);

  const refreshEvents = () => {
    void loadEvents();
  };

  const handleDelete = async (event: Event) => {
    const confirmed = window.confirm(
      `Delete "${event.name}"? This will hide it from public listings.`
    );
    if (!confirmed || deletingEventId) {
      return;
    }

    setDeletingEventId(event.id);
    setErrorMessage("");
    try {
      await apiClient.delete(`/events/${event.id}`);
      await loadEvents();
    } catch (error: unknown) {
      setErrorMessage(getErrorMessage(error));
    } finally {
      setDeletingEventId(null);
    }
  };

  const renderEventActions = (event: Event) => (
    <div className="flex flex-wrap gap-2">
      <button
        type="button"
        onClick={() => setEventForSeats(event)}
        className="rounded-lg border border-accent-green/30 px-3 py-2 text-xs font-bold text-accent-green transition hover:bg-accent-green/15"
      >
        + Add Seats
      </button>
      <button
        type="button"
        onClick={() => setSelectedEvent(event)}
        className="rounded-lg border border-white/10 px-3 py-2 text-xs font-bold text-zinc-300 transition hover:bg-bg-elevated hover:text-white"
      >
        Edit
      </button>
      <button
        type="button"
        disabled={deletingEventId === event.id}
        onClick={() => void handleDelete(event)}
        className="rounded-lg border border-red-500/30 px-3 py-2 text-xs font-bold text-red-300 transition hover:bg-red-500/10 disabled:cursor-not-allowed disabled:opacity-50"
      >
        {deletingEventId === event.id ? "Deleting..." : "Delete"}
      </button>
    </div>
  );

  const renderEventDetails = (event: Event) => (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <span className="rounded-md border border-white/10 bg-bg-elevated px-2 py-1 text-[11px] font-bold uppercase tracking-wider text-zinc-300">
          {event.eventCode}
        </span>
        <span className="text-xs font-medium text-zinc-400">{event.category}</span>
      </div>
      <h2 className="mt-3 font-display text-lg font-bold leading-snug text-white">
        {event.name}
      </h2>
      <p className="mt-1 text-sm text-zinc-400">
        {event.venue?.name ?? "Venue unavailable"}
      </p>
      <p className="mt-1 text-xs font-medium text-zinc-400">
        {formatDateTime(event.dateTime)}
      </p>
      <div className="mt-4 flex items-center justify-between gap-4 border-t border-white/10 pt-4">
        <span className="text-sm font-semibold tabular-nums text-white">
          {currencyFormatter.format(event.ticketPrice / 100)}
        </span>
        <span className="text-sm font-semibold tabular-nums text-accent-green">
          {event.seatsAvailable} seats
        </span>
      </div>
    </>
  );

  return (
    <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 sm:py-12 lg:px-8">
      <div className="mb-8 flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="mb-2 text-xs font-bold uppercase tracking-[0.2em] text-accent-green">
            Administration
          </p>
          <h1 className="font-display text-4xl font-extrabold tracking-tight text-white">
            Manage Events
          </h1>
        </div>
        <button
          type="button"
          onClick={() => setIsCreatingEvent(true)}
          className="rounded-lg bg-brand-500 px-5 py-3 text-sm font-bold text-white transition hover:bg-brand-700 active:bg-brand-800"
        >
          + Create Event
        </button>
      </div>

      {errorMessage && (
        <div
          role="alert"
          className="mb-6 rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-300"
        >
          {errorMessage}
        </div>
      )}

      <section aria-label="Events" aria-live="polite">
        {isLoading ? (
          <div className="rounded-2xl border border-white/10 bg-bg-surface px-6 py-12 text-center text-sm text-zinc-400">
            Loading events...
          </div>
        ) : events.length === 0 ? (
          <div className="rounded-2xl border border-white/10 bg-bg-surface px-6 py-12 text-center">
            <h2 className="font-display text-lg font-bold text-white">
              No events to manage
            </h2>
            <p className="mt-2 text-sm text-zinc-400">
              Create an event to get started.
            </p>
          </div>
        ) : (
          <>
            <div className="space-y-4 md:hidden">
              {events.map((event) => (
                <article
                  key={event.id}
                  className="rounded-2xl border border-white/10 bg-bg-surface p-5"
                >
                  {renderEventDetails(event)}
                  <div className="mt-5">{renderEventActions(event)}</div>
                </article>
              ))}
            </div>

            <div className="hidden overflow-x-auto rounded-2xl border border-white/10 bg-bg-surface md:block">
              <table className="w-full min-w-[900px] text-left">
                <thead className="border-b border-white/10 bg-bg-elevated/50">
                  <tr className="text-xs font-bold uppercase tracking-wider text-zinc-400">
                    <th scope="col" className="px-5 py-4">Event</th>
                    <th scope="col" className="px-5 py-4">Venue</th>
                    <th scope="col" className="px-5 py-4">Date and time</th>
                    <th scope="col" className="px-5 py-4">Price</th>
                    <th scope="col" className="px-5 py-4">Seats</th>
                    <th scope="col" className="px-5 py-4">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/10">
                  {events.map((event) => (
                    <tr key={event.id} className="align-top">
                      <td className="px-5 py-4">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="rounded-md border border-white/10 bg-bg-elevated px-2 py-1 text-[11px] font-bold uppercase tracking-wider text-zinc-300">
                            {event.eventCode}
                          </span>
                          <span className="text-xs font-medium text-zinc-400">
                            {event.category}
                          </span>
                        </div>
                        <p className="mt-2 max-w-56 font-display text-sm font-bold text-white">
                          {event.name}
                        </p>
                      </td>
                      <td className="px-5 py-4 text-sm text-zinc-300">
                        {event.venue?.name ?? "Venue unavailable"}
                      </td>
                      <td className="px-5 py-4 text-sm text-zinc-300">
                        {formatDateTime(event.dateTime)}
                      </td>
                      <td className="px-5 py-4 text-sm font-semibold tabular-nums text-white">
                        {currencyFormatter.format(event.ticketPrice / 100)}
                      </td>
                      <td className="px-5 py-4 text-sm font-semibold tabular-nums text-accent-green">
                        {event.seatsAvailable}
                      </td>
                      <td className="px-5 py-4">{renderEventActions(event)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>

      {(isCreatingEvent || selectedEvent) && (
        <EventFormModal
          event={selectedEvent}
          onClose={() => {
            setIsCreatingEvent(false);
            setSelectedEvent(null);
          }}
          onSuccess={refreshEvents}
        />
      )}

      {eventForSeats && (
        <AddSeatsModal
          eventId={eventForSeats.id}
          eventName={eventForSeats.name}
          onClose={() => setEventForSeats(null)}
          onSuccess={(seatsAvailable) => {
            setEvents((currentEvents) =>
              currentEvents.map((event) =>
                event.id === eventForSeats.id
                  ? { ...event, seatsAvailable }
                  : event
              )
            );
          }}
        />
      )}
    </main>
  );
}
