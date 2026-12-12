import { useState, type KeyboardEvent } from "react";
import axios from "axios";
import apiClient from "../api/client";
import type { Event } from "../types";

interface BookingModalProps {
  event: Event;
  onClose: () => void;
  onSuccess: () => void;
}

interface ApiError {
  message?: string;
}

const currencyFormatter = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR"
});

function getErrorMessage(error: unknown): string {
  if (axios.isAxiosError<ApiError>(error)) {
    return (
      error.response?.data?.message ||
      "We couldn't complete your booking. Please try again."
    );
  }
  return "We couldn't complete your booking. Please try again.";
}

export default function BookingModal({
  event,
  onClose,
  onSuccess
}: BookingModalProps) {
  const [tickets, setTickets] = useState(1);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const eventDate = new Date(event.dateTime);
  const formattedDate = Number.isNaN(eventDate.getTime())
    ? "Date to be announced"
    : new Intl.DateTimeFormat(undefined, {
        dateStyle: "medium",
        timeStyle: "short"
      }).format(eventDate);
  const totalPrice = tickets * event.ticketPrice;
  const canBook =
    Number.isSafeInteger(event.seatsAvailable) && event.seatsAvailable >= 1;

  const handleQuantityKeyDown = (keyboardEvent: KeyboardEvent<HTMLInputElement>) => {
    if ([".", ",", "e", "E", "+", "-"].includes(keyboardEvent.key)) {
      keyboardEvent.preventDefault();
    }
  };

  const handleQuantityChange = (value: string) => {
    const quantity = Number(value);
    if (
      /^\d+$/.test(value) &&
      Number.isSafeInteger(quantity) &&
      quantity >= 1 &&
      quantity <= event.seatsAvailable
    ) {
      setTickets(quantity);
    }
  };

  const handleSubmit = async () => {
    if (
      isSubmitting ||
      !canBook ||
      !Number.isSafeInteger(tickets) ||
      tickets < 1 ||
      tickets > event.seatsAvailable
    ) {
      return;
    }

    setIsSubmitting(true);
    setErrorMessage("");
    try {
      const response = await apiClient.post(
        `/events/${event.id}/book`,
        { tickets }
      );
      if (response.status !== 201) {
        setErrorMessage("The booking could not be confirmed. Please try again.");
        return;
      }

      onSuccess();
      onClose();
    } catch (error: unknown) {
      setErrorMessage(getErrorMessage(error));
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
      onMouseDown={(mouseEvent) => {
        if (mouseEvent.target === mouseEvent.currentTarget && !isSubmitting) {
          onClose();
        }
      }}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="booking-modal-title"
        className="w-full max-w-lg rounded-2xl border border-white/10 bg-bg-surface p-6 shadow-2xl sm:p-8"
      >
        <div className="mb-6 flex items-start justify-between gap-4">
          <div>
            <p className="mb-2 text-[11px] font-bold uppercase tracking-wider text-zinc-400">
              {event.eventCode}
            </p>
            <h2
              id="booking-modal-title"
              className="font-display text-2xl font-bold tracking-tight text-white"
            >
              Book tickets
            </h2>
          </div>
          <button
            type="button"
            aria-label="Close booking dialog"
            disabled={isSubmitting}
            onClick={onClose}
            className="rounded-lg px-2 py-1 text-xl leading-none text-zinc-400 hover:bg-bg-elevated hover:text-white disabled:opacity-50"
          >
            &times;
          </button>
        </div>

        <div className="mb-6 space-y-3 rounded-xl border border-white/10 bg-bg-elevated p-4">
          <h3 className="font-display text-lg font-bold leading-snug text-white">
            {event.name}
          </h3>
          <p className="text-sm text-zinc-400">{formattedDate}</p>
          <div className="flex items-center justify-between gap-4 text-sm">
            <span className="text-zinc-400">Ticket price</span>
            <span className="font-semibold tabular-nums text-white">
              {currencyFormatter.format(event.ticketPrice / 100)}
            </span>
          </div>
          <div className="flex items-center justify-between gap-4 text-sm">
            <span className="text-zinc-400">Available seats</span>
            <span className="font-semibold tabular-nums text-accent-green">
              {event.seatsAvailable}
            </span>
          </div>
        </div>

        <label
          htmlFor="booking-ticket-quantity"
          className="mb-2 block text-sm font-medium text-zinc-300"
        >
          Number of tickets
        </label>
        <div className="flex items-center gap-3">
          <button
            type="button"
            aria-label="Decrease ticket quantity"
            disabled={tickets <= 1 || isSubmitting}
            onClick={() => setTickets((current) => Math.max(1, current - 1))}
            className="h-11 w-11 rounded-lg border border-white/10 bg-bg-elevated text-lg font-bold text-white hover:bg-bg-surface disabled:cursor-not-allowed disabled:opacity-40"
          >
            -
          </button>
          <input
            id="booking-ticket-quantity"
            type="number"
            inputMode="numeric"
            min={1}
            max={event.seatsAvailable}
            step={1}
            value={tickets}
            disabled={!canBook || isSubmitting}
            onKeyDown={handleQuantityKeyDown}
            onChange={(changeEvent) =>
              handleQuantityChange(changeEvent.currentTarget.value)
            }
            className="h-11 min-w-0 flex-1 rounded-lg border border-white/10 bg-bg-elevated px-3 text-center font-semibold tabular-nums text-white outline-none focus:border-brand-500 disabled:opacity-50"
          />
          <button
            type="button"
            aria-label="Increase ticket quantity"
            disabled={!canBook || tickets >= event.seatsAvailable || isSubmitting}
            onClick={() =>
              setTickets((current) =>
                Math.min(event.seatsAvailable, current + 1)
              )
            }
            className="h-11 w-11 rounded-lg border border-white/10 bg-bg-elevated text-lg font-bold text-white hover:bg-bg-surface disabled:cursor-not-allowed disabled:opacity-40"
          >
            +
          </button>
        </div>

        <div className="mt-6 flex items-center justify-between border-t border-white/10 pt-5">
          <span className="text-sm font-medium text-zinc-300">Total</span>
          <span className="text-lg font-bold tabular-nums text-accent-green">
            {currencyFormatter.format(totalPrice / 100)}
          </span>
        </div>

        {errorMessage && (
          <p
            role="alert"
            className="mt-4 rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-300"
          >
            {errorMessage}
          </p>
        )}

        <button
          type="button"
          disabled={!canBook || isSubmitting}
          onClick={() => void handleSubmit()}
          className="mt-6 w-full rounded-lg bg-brand-500 px-4 py-3 text-sm font-bold text-white transition hover:bg-brand-700 active:bg-brand-800 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {isSubmitting ? "Booking..." : "Confirm Booking"}
        </button>
      </section>
    </div>
  );
}
