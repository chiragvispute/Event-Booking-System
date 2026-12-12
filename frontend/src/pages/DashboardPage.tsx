import { useCallback, useEffect, useRef, useState } from "react";
import axios from "axios";
import { useSearchParams } from "react-router-dom";
import EventCard from "../components/EventCard";
import BookingModal from "../components/BookingModal";
import SearchFilterBar, {
  type SearchFilters
} from "../components/SearchFilterBar";
import apiClient from "../api/client";
import { useAuth } from "../context/AuthContext";
import type { Event } from "../types";
import {
  getSavedEventIds,
  subscribeToSavedEvents
} from "../utils/savedEvents";

interface ApiError {
  message?: string;
}

type SearchParams = Record<string, string>;

function getUrlSearchFilters(searchParams: URLSearchParams): SearchParams | undefined {
  const params: SearchParams = {};
  for (const field of ["name", "category"] as const) {
    const value = searchParams.get(field)?.trim();
    if (value) {
      params[field] = value;
    }
  }
  return Object.keys(params).length > 0 ? params : undefined;
}

const maximumPriceInMinorUnits = 2147483647;

function buildSearchParams(
  filters: SearchFilters
): { params?: SearchParams; error?: string } {
  if (
    filters.startDate &&
    filters.endDate &&
    filters.startDate > filters.endDate
  ) {
    return { error: "The start date must be on or before the end date." };
  }

  const params: SearchParams = {};
  for (const field of ["name", "venue", "category"] as const) {
    const value = filters[field].trim();
    if (value) {
      params[field] = value;
    }
  }

  for (const field of ["startDate", "endDate"] as const) {
    const value = filters[field];
    if (value) {
      const time = field === "startDate" ? "00:00:00.000" : "23:59:59.999";
      params[field] = new Date(`${value}T${time}`).toISOString();
    }
  }

  const prices = new Map<"minPrice" | "maxPrice", number>();
  for (const field of ["minPrice", "maxPrice"] as const) {
    const value = filters[field].trim();
    if (!value) {
      continue;
    }

    const priceInMinorUnits = Math.round(Number(value) * 100);
    if (
      !Number.isSafeInteger(priceInMinorUnits) ||
      priceInMinorUnits > maximumPriceInMinorUnits
    ) {
      return { error: "Enter a valid price within the supported range." };
    }
    prices.set(field, priceInMinorUnits);
    params[field] = String(priceInMinorUnits);
  }

  const minPrice = prices.get("minPrice");
  const maxPrice = prices.get("maxPrice");
  if (minPrice !== undefined && maxPrice !== undefined && minPrice > maxPrice) {
    return { error: "The minimum price must not exceed the maximum price." };
  }

  return { params };
}

function filterEvents(events: Event[], params?: SearchParams): Event[] {
  if (!params) {
    return events;
  }

  const name = params.name?.toLocaleLowerCase();
  const venue = params.venue?.toLocaleLowerCase();
  const category = params.category?.toLocaleLowerCase();
  const startDate = params.startDate
    ? new Date(params.startDate).getTime()
    : undefined;
  const endDate = params.endDate
    ? new Date(params.endDate).getTime()
    : undefined;
  const minPrice = params.minPrice ? Number(params.minPrice) : undefined;
  const maxPrice = params.maxPrice ? Number(params.maxPrice) : undefined;

  return events.filter((event) => {
    if (name && !event.name.toLocaleLowerCase().includes(name)) {
      return false;
    }
    if (
      venue &&
      !event.venue?.name.toLocaleLowerCase().includes(venue)
    ) {
      return false;
    }
    if (category && !event.category.toLocaleLowerCase().includes(category)) {
      return false;
    }

    const eventTime = new Date(event.dateTime).getTime();
    if (startDate !== undefined && eventTime < startDate) {
      return false;
    }
    if (endDate !== undefined && eventTime > endDate) {
      return false;
    }
    if (minPrice !== undefined && event.ticketPrice < minPrice) {
      return false;
    }
    return !(maxPrice !== undefined && event.ticketPrice > maxPrice);
  });
}

function getErrorMessage(error: unknown): string {
  if (axios.isAxiosError<ApiError>(error)) {
    return (
      error.response?.data?.message ||
      "We couldn't load events. Check your connection and try again."
    );
  }
  return "We couldn't load events. Please try again.";
}

function EventCardSkeleton() {
  return (
    <div
      aria-hidden="true"
      className="h-64 animate-pulse rounded-2xl border border-white/10 bg-bg-surface p-5"
    >
      <div className="mb-6 h-5 w-24 rounded bg-bg-elevated" />
      <div className="mb-3 h-6 w-3/4 rounded bg-bg-elevated" />
      <div className="mb-2 h-4 w-1/2 rounded bg-bg-elevated" />
      <div className="mb-8 h-4 w-2/3 rounded bg-bg-elevated" />
      <div className="h-10 w-full rounded-lg bg-bg-elevated" />
    </div>
  );
}

export default function DashboardPage() {
  const { user } = useAuth();
  const [searchParams] = useSearchParams();
  const [urlSearchFilters] = useState(() => getUrlSearchFilters(searchParams));
  const [events, setEvents] = useState<Event[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState("");
  const [hasActiveFilters, setHasActiveFilters] = useState(
    Boolean(urlSearchFilters)
  );
  const [selectedEvent, setSelectedEvent] = useState<Event | null>(null);
  const [showSavedEvents, setShowSavedEvents] = useState(false);
  const [savedEventIds, setSavedEventIds] = useState<string[]>(() =>
    getSavedEventIds(user?.id ?? null)
  );
  const requestId = useRef(0);
  const activeSearchParams = useRef<SearchParams | undefined>(urlSearchFilters);
  const visibleEvents = showSavedEvents
    ? events.filter((event) => savedEventIds.includes(event.id))
    : events;

  useEffect(() => {
    const refreshSavedEvents = () =>
      setSavedEventIds(getSavedEventIds(user?.id ?? null));
    refreshSavedEvents();
    return subscribeToSavedEvents(user?.id ?? null, refreshSavedEvents);
  }, [user?.id]);

  const loadEvents = useCallback(async (params?: SearchParams) => {
    const currentRequestId = ++requestId.current;
    try {
      const response = await apiClient.get<Event[]>("/events");
      if (currentRequestId === requestId.current) {
        setEvents(filterEvents(response.data, params));
        setErrorMessage("");
      }
    } catch (error: unknown) {
      if (currentRequestId === requestId.current) {
        setErrorMessage(getErrorMessage(error));
      }
    } finally {
      if (currentRequestId === requestId.current) {
        setIsLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    void loadEvents(activeSearchParams.current);

    return () => {
      requestId.current += 1;
    };
  }, [loadEvents]);

  const handleReset = () => {
    setHasActiveFilters(false);
    activeSearchParams.current = undefined;
    setIsLoading(true);
    setErrorMessage("");
    void loadEvents();
  };

  const handleSearch = (filters: SearchFilters) => {
    const result = buildSearchParams(filters);
    if (result.error) {
      setErrorMessage(result.error);
      return;
    }

    const params = result.params ?? {};
    const hasFilters = Object.keys(params).length > 0;
    setHasActiveFilters(hasFilters);
    activeSearchParams.current = hasFilters ? params : undefined;
    setIsLoading(true);
    setErrorMessage("");
    void loadEvents(activeSearchParams.current);
  };

  const refreshEvents = useCallback(() => {
    setIsLoading(true);
    setErrorMessage("");
    void loadEvents(activeSearchParams.current);
  }, [loadEvents]);

  return (
    <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 sm:py-12 lg:px-8">
      <div className="mb-8">
        <p className="mb-2 text-xs font-bold uppercase tracking-[0.2em] text-accent-green">
          Find your next experience
        </p>
        <h1 className="font-display text-4xl font-extrabold tracking-tight text-white">
          Upcoming Events
        </h1>
      </div>

      <SearchFilterBar onSearch={handleSearch} onReset={handleReset} />

      <div className="mt-5">
        <button
          type="button"
          aria-pressed={showSavedEvents}
          onClick={() => setShowSavedEvents((current) => !current)}
          className={`rounded-lg border px-4 py-2.5 text-sm font-bold transition ${
            showSavedEvents
              ? "border-accent-green/30 bg-accent-green/15 text-accent-green"
              : "border-white/10 bg-bg-surface text-zinc-300 hover:bg-bg-elevated hover:text-white"
          }`}
        >
          {showSavedEvents ? "Showing Saved Events" : "Saved Events"}
        </button>
      </div>

      <section className="mt-10" aria-live="polite">
        <h2 className="mb-5 font-display text-2xl font-bold tracking-tight text-white">
          {showSavedEvents
            ? "Saved Events"
            : hasActiveFilters
              ? "Search Results"
              : "Explore Events"}
        </h2>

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
            aria-label="Loading events"
            className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3"
          >
            {Array.from({ length: 6 }, (_, index) => (
              <EventCardSkeleton key={index} />
            ))}
          </div>
        ) : visibleEvents.length > 0 ? (
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {visibleEvents.map((event) => (
              <EventCard
                key={event.id}
                event={event}
                onBookClick={setSelectedEvent}
              />
            ))}
          </div>
        ) : (
          <div className="rounded-2xl border border-white/10 bg-bg-surface px-6 py-12 text-center">
            <h3 className="font-display text-lg font-bold text-white">
              {showSavedEvents
                ? "No saved events"
                : hasActiveFilters
                  ? "No matching events"
                  : "No upcoming events"}
            </h3>
            <p className="mt-2 text-sm text-zinc-400">
              {showSavedEvents
                ? "Use the heart on an event card to save it for later."
                : hasActiveFilters
                  ? "Try adjusting or resetting your filters."
                  : "Please check back soon for new events."}
            </p>
          </div>
        )}
      </section>

      {selectedEvent && (
        <BookingModal
          event={selectedEvent}
          onClose={() => setSelectedEvent(null)}
          onSuccess={refreshEvents}
        />
      )}
    </main>
  );
}
