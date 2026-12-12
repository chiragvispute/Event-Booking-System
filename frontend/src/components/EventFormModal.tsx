import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent
} from "react";
import axios from "axios";
import apiClient from "../api/client";
import type { Event } from "../types";

interface EventFormModalProps {
  event: Event | null;
  onClose: () => void;
  onSuccess: () => void;
}

interface ApiError {
  message?: unknown;
  errors?: unknown;
}

interface VenueOption {
  id: string;
  name: string;
  city: string;
  capacity: number;
}

interface EventFormValues {
  eventCode: string;
  name: string;
  venueId: string;
  category: string;
  dateTime: string;
  ticketPrice: string;
  seatsAvailable: string;
}

interface TierFormValue {
  key: number;
  name: string;
  price: string;
  seatsAvailable: string;
}

const categories = ["Concert", "Conference", "Sports", "Theatre", "Other"];
const maximumInteger = 2147483647;

function toLocalDateTime(value?: string): string {
  if (!value) {
    return "";
  }

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return "";
  }

  const localDate = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
  return localDate.toISOString().slice(0, 16);
}

function fromMinorUnits(value: number): string {
  const wholeUnits = Math.floor(value / 100);
  const minorUnits = String(value % 100).padStart(2, "0");
  return `${wholeUnits}.${minorUnits}`;
}

function toMinorUnits(value: string): number | null {
  if (!/^\d+(?:\.\d{0,2})?$/.test(value)) {
    return null;
  }

  const [wholeUnits, fraction = ""] = value.split(".");
  const minorUnits = Number(`${wholeUnits}${fraction.padEnd(2, "0")}`);
  return Number.isSafeInteger(minorUnits) && minorUnits <= maximumInteger
    ? minorUnits
    : null;
}

function getErrorMessage(error: unknown, fallback: string): string {
  if (axios.isAxiosError<ApiError>(error)) {
    const responseData: unknown = error.response?.data;
    if (typeof responseData === "object" && responseData !== null) {
      const apiError = responseData as ApiError;
      if (typeof apiError.message === "string") {
        return apiError.message;
      }
      if (
        Array.isArray(apiError.errors) &&
        apiError.errors.every((item) => typeof item === "string")
      ) {
        return apiError.errors.join(" ");
      }
    }
    if (
      typeof responseData === "string" &&
      responseData.trim() &&
      !responseData.trimStart().startsWith("<")
    ) {
      return responseData.trim();
    }
    if (!error.response) {
      return "Couldn't connect to the server. Check that the backend is running and try again.";
    }
  }
  return fallback;
}

function getInitialValues(event: Event | null): EventFormValues {
  return {
    eventCode: event?.eventCode ?? "",
    name: event?.name ?? "",
    venueId: event?.venueId ?? "",
    category: event?.category ?? categories[0],
    dateTime: toLocalDateTime(event?.dateTime),
    ticketPrice: event ? fromMinorUnits(event.ticketPrice) : "",
    seatsAvailable:
      event === null ? "" : String(event.seatsAvailable)
  };
}

export default function EventFormModal({
  event,
  onClose,
  onSuccess
}: EventFormModalProps) {
  const [values, setValues] = useState(() => getInitialValues(event));
  const [tiers, setTiers] = useState<TierFormValue[]>([]);
  const nextTierKey = useRef(0);
  const [errorMessage, setErrorMessage] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [venues, setVenues] = useState<VenueOption[]>([]);
  const [isLoadingVenues, setIsLoadingVenues] = useState(true);
  const [venueError, setVenueError] = useState("");
  const [venueLoadAttempt, setVenueLoadAttempt] = useState(0);
  const title = event ? "Edit Event" : "Create Event";

  useEffect(() => {
    let isActive = true;

    const loadVenues = async () => {
      try {
        const response = await apiClient.get<VenueOption[]>("/venues");
        if (isActive) {
          setVenues(response.data);
        }
      } catch (error: unknown) {
        if (isActive) {
          const message =
            axios.isAxiosError(error) && error.response?.status === 404
              ? "The running backend hasn't loaded the venues endpoint. Restart it, then retry."
              : getErrorMessage(error, "Couldn't load venues. Please try again.");
          setVenueError(message);
        }
      } finally {
        if (isActive) {
          setIsLoadingVenues(false);
        }
      }
    };

    void loadVenues();
    return () => {
      isActive = false;
    };
  }, [venueLoadAttempt]);

  const retryLoadingVenues = () => {
    setVenueError("");
    setIsLoadingVenues(true);
    setVenueLoadAttempt((attempt) => attempt + 1);
  };

  const handleChange = (field: keyof EventFormValues, value: string) => {
    setValues((current) => ({ ...current, [field]: value }));
    setErrorMessage("");
  };

  const handleIntegerKeyDown = (keyboardEvent: KeyboardEvent<HTMLInputElement>) => {
    if ([".", ",", "e", "E", "+", "-"].includes(keyboardEvent.key)) {
      keyboardEvent.preventDefault();
    }
  };

  const handleSubmit = async (submitEvent: FormEvent<HTMLFormElement>) => {
    submitEvent.preventDefault();
    if (isSubmitting) {
      return;
    }

    const dateTime = new Date(values.dateTime);
    if (Number.isNaN(dateTime.getTime())) {
      setErrorMessage("Enter a valid event date and time.");
      return;
    }

    let tierPayload:
      | Array<{ name: string; price: number; seatsAvailable: number }>
      | undefined;
    let ticketPrice: number | undefined;
    let seatsAvailable: number | undefined;
    if (!event && tiers.length > 0) {
      const tierNames = new Set<string>();
      tierPayload = [];
      for (const tier of tiers) {
        const name = tier.name.trim();
        const price = toMinorUnits(tier.price);
        const seats = Number(tier.seatsAvailable);
        if (!name) {
          setErrorMessage("Each seating section needs a name.");
          return;
        }
        if (tierNames.has(name.toLocaleLowerCase())) {
          setErrorMessage("Seating section names must be unique.");
          return;
        }
        if (price === null) {
          setErrorMessage(`Enter a valid price for the ${name} section.`);
          return;
        }
        if (
          !/^\d+$/.test(tier.seatsAvailable) ||
          !Number.isSafeInteger(seats) ||
          seats < 0 ||
          seats > maximumInteger
        ) {
          setErrorMessage(`Enter a valid seat count for the ${name} section.`);
          return;
        }
        tierNames.add(name.toLocaleLowerCase());
        tierPayload.push({ name, price, seatsAvailable: seats });
      }

      const totalSeats = tierPayload.reduce(
        (total, tier) => total + tier.seatsAvailable,
        0
      );
      if (!Number.isSafeInteger(totalSeats) || totalSeats > maximumInteger) {
        setErrorMessage("The total seating capacity is too large.");
        return;
      }
    } else {
      const parsedTicketPrice = toMinorUnits(values.ticketPrice);
      seatsAvailable = Number(values.seatsAvailable);
      if (parsedTicketPrice === null) {
        setErrorMessage(
          "Enter a valid ticket price with no more than two decimal places."
        );
        return;
      }
      ticketPrice = parsedTicketPrice;
      if (
        !/^\d+$/.test(values.seatsAvailable) ||
        !Number.isSafeInteger(seatsAvailable) ||
        seatsAvailable < 0 ||
        seatsAvailable > maximumInteger
      ) {
        setErrorMessage(
          "Available seats must be a whole number between 0 and 2147483647."
        );
        return;
      }
    }

    const payload = {
      eventCode: values.eventCode.trim().toUpperCase(),
      name: values.name.trim(),
      venueId: values.venueId.trim(),
      category: values.category,
      dateTime: dateTime.toISOString(),
      ...(tierPayload
        ? { tiers: tierPayload }
        : event?.tiers && event.tiers.length > 1
          ? {}
          : { ticketPrice, seatsAvailable })
    };

    setIsSubmitting(true);
    setErrorMessage("");
    try {
      if (event) {
        await apiClient.put(`/events/${event.id}`, payload);
      } else {
        await apiClient.post("/events", payload);
      }
      onSuccess();
      onClose();
    } catch (error: unknown) {
      setErrorMessage(
        getErrorMessage(
          error,
          "We couldn't save this event. Please check the details and try again."
        )
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const availableCategories = categories.includes(values.category)
    ? categories
    : [values.category, ...categories];
  const showBasePricing = event
    ? !event.tiers || event.tiers.length <= 1
    : tiers.length === 0;

  const addTier = () => {
    const key = nextTierKey.current;
    nextTierKey.current += 1;
    setTiers((current) => [
      ...current,
      { key, name: "", price: "", seatsAvailable: "" }
    ]);
  };

  const updateTier = (
    key: number,
    field: "name" | "price" | "seatsAvailable",
    value: string
  ) => {
    setTiers((current) =>
      current.map((tier) =>
        tier.key === key ? { ...tier, [field]: value } : tier
      )
    );
    setErrorMessage("");
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/70 p-4"
      onMouseDown={(mouseEvent) => {
        if (mouseEvent.target === mouseEvent.currentTarget && !isSubmitting) {
          onClose();
        }
      }}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="event-form-title"
        className="my-auto w-full max-w-2xl rounded-2xl border border-white/10 bg-bg-surface p-6 shadow-2xl sm:p-8"
      >
        <div className="mb-6 flex items-start justify-between gap-4">
          <div>
            <p className="mb-2 text-[11px] font-bold uppercase tracking-wider text-zinc-400">
              Event management
            </p>
            <h2
              id="event-form-title"
              className="font-display text-2xl font-bold tracking-tight text-white"
            >
              {title}
            </h2>
          </div>
          <button
            type="button"
            aria-label={`Close ${title.toLowerCase()} dialog`}
            disabled={isSubmitting}
            onClick={onClose}
            className="rounded-lg px-2 py-1 text-xl leading-none text-zinc-400 hover:bg-bg-elevated hover:text-white disabled:opacity-50"
          >
            &times;
          </button>
        </div>

        <form onSubmit={(submitEvent) => void handleSubmit(submitEvent)}>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block text-sm font-medium text-zinc-300">
              Event code
              <input
                required
                maxLength={50}
                value={values.eventCode}
                onChange={(changeEvent) =>
                  handleChange("eventCode", changeEvent.currentTarget.value.toUpperCase())
                }
                placeholder="EVT-001"
                className="mt-2 h-11 w-full rounded-lg border border-white/10 bg-bg-elevated px-3 text-[11px] font-bold uppercase tracking-wider text-white outline-none placeholder:text-zinc-500 focus:border-brand-500"
              />
            </label>

            <label className="block text-sm font-medium text-zinc-300">
              Category
              <select
                required
                value={values.category}
                onChange={(changeEvent) =>
                  handleChange("category", changeEvent.currentTarget.value)
                }
                className="mt-2 h-11 w-full rounded-lg border border-white/10 bg-bg-elevated px-3 text-sm text-white outline-none focus:border-brand-500"
              >
                {availableCategories.map((category) => (
                  <option key={category} value={category}>
                    {category}
                  </option>
                ))}
              </select>
            </label>

            <label className="block text-sm font-medium text-zinc-300 sm:col-span-2">
              Event name
              <input
                required
                maxLength={255}
                value={values.name}
                onChange={(changeEvent) => handleChange("name", changeEvent.currentTarget.value)}
                className="mt-2 h-11 w-full rounded-lg border border-white/10 bg-bg-elevated px-3 text-sm text-white outline-none focus:border-brand-500"
              />
            </label>

            <label className="block text-sm font-medium text-zinc-300 sm:col-span-2">
              Venue
              <select
                required
                disabled={isLoadingVenues || venues.length === 0}
                value={values.venueId}
                onChange={(changeEvent) =>
                  handleChange("venueId", changeEvent.currentTarget.value)
                }
                aria-describedby="venue-help"
                className="mt-2 h-11 w-full rounded-lg border border-white/10 bg-bg-elevated px-3 text-sm text-white outline-none focus:border-brand-500 disabled:cursor-not-allowed disabled:opacity-60"
              >
                <option value="">
                  {isLoadingVenues
                    ? "Loading venues..."
                    : venues.length === 0
                      ? "No venues available"
                      : "Select a venue"}
                </option>
                {venues.map((venue) => (
                  <option key={venue.id} value={venue.id}>
                    {venue.name} — {venue.city} (
                    {new Intl.NumberFormat("en-IN").format(venue.capacity)} capacity)
                  </option>
                ))}
              </select>
              <span id="venue-help" className="mt-1 block text-xs text-zinc-400">
                Choose an existing venue. Its ID will be submitted automatically.
              </span>
              {venueError && (
                <div
                  role="alert"
                  className="mt-2 flex flex-wrap items-center justify-between gap-2 text-sm text-red-300"
                >
                  <span>{venueError}</span>
                  <button
                    type="button"
                    onClick={retryLoadingVenues}
                    className="rounded-md border border-red-300/30 px-2.5 py-1 font-semibold text-red-200 transition hover:bg-red-300/10"
                  >
                    Retry
                  </button>
                </div>
              )}
            </label>

            <label className="block text-sm font-medium text-zinc-300">
              Date and time
              <input
                required
                type="datetime-local"
                value={values.dateTime}
                onChange={(changeEvent) =>
                  handleChange("dateTime", changeEvent.currentTarget.value)
                }
                className="mt-2 h-11 w-full rounded-lg border border-white/10 bg-bg-elevated px-3 text-sm text-white outline-none focus:border-brand-500"
              />
            </label>

            {showBasePricing && (
              <>
                <label className="block text-sm font-medium text-zinc-300">
                  Ticket price (INR)
                  <input
                    required
                    type="number"
                    min="0"
                    max="21474836.47"
                    step="0.01"
                    inputMode="decimal"
                    value={values.ticketPrice}
                    onChange={(changeEvent) =>
                      handleChange("ticketPrice", changeEvent.currentTarget.value)
                    }
                    placeholder="0.00"
                    className="mt-2 h-11 w-full rounded-lg border border-white/10 bg-bg-elevated px-3 text-sm tabular-nums text-white outline-none focus:border-brand-500"
                  />
                </label>

                <label className="block text-sm font-medium text-zinc-300">
                  Available seats
                  <input
                    required
                    type="number"
                    min="0"
                    max={maximumInteger}
                    step="1"
                    inputMode="numeric"
                    value={values.seatsAvailable}
                    onKeyDown={handleIntegerKeyDown}
                    onChange={(changeEvent) =>
                      handleChange("seatsAvailable", changeEvent.currentTarget.value)
                    }
                    className="mt-2 h-11 w-full rounded-lg border border-white/10 bg-bg-elevated px-3 text-sm tabular-nums text-white outline-none focus:border-brand-500"
                  />
                </label>
              </>
            )}

            {!event && (
              <section className="rounded-xl border border-white/10 bg-bg-elevated/50 p-4 sm:col-span-2">
                <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="font-display text-base font-bold text-white">
                      Seating sections
                    </h3>
                    <p className="mt-1 text-xs text-zinc-400">
                      Optional. Leave empty to create one General section.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={addTier}
                    className="rounded-lg border border-accent-green/30 px-3 py-2 text-xs font-bold text-accent-green transition hover:bg-accent-green/15"
                  >
                    + Add section
                  </button>
                </div>
                {tiers.length > 0 && (
                  <div className="space-y-3">
                    {tiers.map((tier, index) => (
                      <div
                        key={tier.key}
                        className="grid gap-3 rounded-lg border border-white/10 bg-bg-surface p-3 sm:grid-cols-3"
                      >
                        <label className="block text-xs font-medium text-zinc-300">
                          Section name
                          <input
                            required
                            maxLength={100}
                            value={tier.name}
                            onChange={(changeEvent) =>
                              updateTier(
                                tier.key,
                                "name",
                                changeEvent.currentTarget.value
                              )
                            }
                            placeholder={index === 0 ? "General" : "VIP"}
                            className="mt-2 h-10 w-full rounded-lg border border-white/10 bg-bg-elevated px-3 text-sm text-white outline-none focus:border-brand-500"
                          />
                        </label>
                        <label className="block text-xs font-medium text-zinc-300">
                          Price (INR)
                          <input
                            required
                            type="number"
                            min="0"
                            max="21474836.47"
                            step="0.01"
                            inputMode="decimal"
                            value={tier.price}
                            onChange={(changeEvent) =>
                              updateTier(
                                tier.key,
                                "price",
                                changeEvent.currentTarget.value
                              )
                            }
                            placeholder="0.00"
                            className="mt-2 h-10 w-full rounded-lg border border-white/10 bg-bg-elevated px-3 text-sm tabular-nums text-white outline-none focus:border-brand-500"
                          />
                        </label>
                        <label className="block text-xs font-medium text-zinc-300">
                          Available seats
                          <input
                            required
                            type="number"
                            min="0"
                            max={maximumInteger}
                            step="1"
                            inputMode="numeric"
                            value={tier.seatsAvailable}
                            onKeyDown={handleIntegerKeyDown}
                            onChange={(changeEvent) =>
                              updateTier(
                                tier.key,
                                "seatsAvailable",
                                changeEvent.currentTarget.value
                              )
                            }
                            className="mt-2 h-10 w-full rounded-lg border border-white/10 bg-bg-elevated px-3 text-sm tabular-nums text-white outline-none focus:border-brand-500"
                          />
                        </label>
                        <button
                          type="button"
                          onClick={() =>
                            setTiers((current) =>
                              current.filter((entry) => entry.key !== tier.key)
                            )
                          }
                          className="text-left text-xs font-semibold text-red-300 transition hover:text-red-200 sm:col-span-3"
                        >
                          Remove section
                        </button>
                      </div>
                    ))}
                    <p className="text-xs text-zinc-400">
                      Event capacity and starting price are calculated from these sections.
                    </p>
                  </div>
                )}
              </section>
            )}
          </div>

          {errorMessage && (
            <p
              role="alert"
              className="mt-5 rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-300"
            >
              {errorMessage}
            </p>
          )}

          <div className="mt-6 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
            <button
              type="button"
              disabled={isSubmitting}
              onClick={onClose}
              className="rounded-lg border border-white/10 px-4 py-3 text-sm font-semibold text-zinc-300 transition hover:bg-bg-elevated hover:text-white disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting || isLoadingVenues || venues.length === 0}
              className="rounded-lg bg-brand-500 px-4 py-3 text-sm font-bold text-white transition hover:bg-brand-700 active:bg-brand-800 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {isSubmitting ? "Saving..." : event ? "Save Changes" : "Create Event"}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
