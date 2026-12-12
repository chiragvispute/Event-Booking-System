import { useState, type FormEvent, type KeyboardEvent } from "react";
import axios from "axios";
import apiClient from "../api/client";
import type { TicketTier } from "../types";

interface AddSeatsModalProps {
  eventId: string;
  eventName: string;
  tiers?: TicketTier[];
  onClose: () => void;
  onSuccess: (seatsAvailable: number) => void;
}

interface ApiError {
  message?: string;
}

function getErrorMessage(error: unknown): string {
  if (axios.isAxiosError<ApiError>(error)) {
    return (
      error.response?.data?.message ||
      "We couldn't add seats. Please check the quantity and try again."
    );
  }
  return "We couldn't add seats. Please try again.";
}

export default function AddSeatsModal({
  eventId,
  eventName,
  tiers = [],
  onClose,
  onSuccess
}: AddSeatsModalProps) {
  const [seats, setSeats] = useState("");
  const [selectedTierId, setSelectedTierId] = useState(
    () =>
      tiers.find((tier) => tier.name.toLocaleLowerCase() === "general")?.id ??
      (tiers.length === 1 ? tiers[0].id : "")
  );
  const [updatedSeats, setUpdatedSeats] = useState<number | null>(null);
  const [errorMessage, setErrorMessage] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleIntegerKeyDown = (keyboardEvent: KeyboardEvent<HTMLInputElement>) => {
    if ([".", ",", "e", "E", "+", "-"].includes(keyboardEvent.key)) {
      keyboardEvent.preventDefault();
    }
  };

  const handleSubmit = async (submitEvent: FormEvent<HTMLFormElement>) => {
    submitEvent.preventDefault();
    const seatCount = Number(seats);
    if (
      isSubmitting ||
      !/^\d+$/.test(seats) ||
      !Number.isSafeInteger(seatCount) ||
      seatCount < 1
    ) {
      setErrorMessage("Enter a positive whole number of seats.");
      return;
    }
    if (tiers.length > 1 && !selectedTierId) {
      setErrorMessage("Choose the section that should receive the additional seats.");
      return;
    }

    setIsSubmitting(true);
    setErrorMessage("");
    try {
      const response = await apiClient.post<{ seatsAvailable: number }>(
        `/events/${eventId}/add-seats`,
        {
          seats: seatCount,
          ...(selectedTierId ? { tierId: selectedTierId } : {})
        }
      );
      setUpdatedSeats(response.data.seatsAvailable);
      onSuccess(response.data.seatsAvailable);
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
        aria-labelledby="add-seats-title"
        className="w-full max-w-md rounded-2xl border border-white/10 bg-bg-surface p-6 shadow-2xl sm:p-8"
      >
        <div className="mb-6 flex items-start justify-between gap-4">
          <div>
            <p className="mb-2 text-[11px] font-bold uppercase tracking-wider text-zinc-400">
              Event capacity
            </p>
            <h2
              id="add-seats-title"
              className="font-display text-2xl font-bold tracking-tight text-white"
            >
              Add Seats
            </h2>
            <p className="mt-2 text-sm text-zinc-400">{eventName}</p>
          </div>
          <button
            type="button"
            aria-label="Close add seats dialog"
            disabled={isSubmitting}
            onClick={onClose}
            className="rounded-lg px-2 py-1 text-xl leading-none text-zinc-400 hover:bg-bg-elevated hover:text-white disabled:opacity-50"
          >
            &times;
          </button>
        </div>

        {updatedSeats === null ? (
          <form onSubmit={(submitEvent) => void handleSubmit(submitEvent)}>
            {tiers.length > 1 && (
              <label className="mb-4 block text-sm font-medium text-zinc-300">
                Seating section
                <select
                  required
                  value={selectedTierId}
                  onChange={(changeEvent) => {
                    setSelectedTierId(changeEvent.currentTarget.value);
                    setErrorMessage("");
                  }}
                  className="mt-2 h-11 w-full rounded-lg border border-white/10 bg-bg-elevated px-3 text-sm text-white outline-none focus:border-brand-500"
                >
                  <option value="">Select a section</option>
                  {tiers.map((tier) => (
                    <option key={tier.id} value={tier.id}>
                      {tier.name} ({tier.seatsAvailable} seats)
                    </option>
                  ))}
                </select>
              </label>
            )}
            <label
              htmlFor="additional-seats"
              className="block text-sm font-medium text-zinc-300"
            >
              Seats to add
            </label>
            <input
              id="additional-seats"
              required
              type="number"
              min="1"
              step="1"
              inputMode="numeric"
              value={seats}
              onKeyDown={handleIntegerKeyDown}
              onChange={(changeEvent) => {
                setSeats(changeEvent.currentTarget.value);
                setErrorMessage("");
              }}
              className="mt-2 h-11 w-full rounded-lg border border-white/10 bg-bg-elevated px-3 text-sm tabular-nums text-white outline-none focus:border-brand-500"
            />

            {errorMessage && (
              <p
                role="alert"
                className="mt-4 rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-300"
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
                disabled={isSubmitting}
                className="rounded-lg bg-brand-500 px-4 py-3 text-sm font-bold text-white transition hover:bg-brand-700 active:bg-brand-800 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {isSubmitting ? "Adding..." : "Add Seats"}
              </button>
            </div>
          </form>
        ) : (
          <div>
            <p className="rounded-lg border border-accent-green/30 bg-accent-green/15 px-4 py-3 text-sm text-accent-green">
              Seats updated successfully.
            </p>
            <p className="mt-4 flex items-center justify-between gap-4 text-sm">
              <span className="text-zinc-400">Available seats</span>
              <span className="font-semibold tabular-nums text-accent-green">
                {updatedSeats}
              </span>
            </p>
            <button
              type="button"
              onClick={onClose}
              className="mt-6 w-full rounded-lg bg-brand-500 px-4 py-3 text-sm font-bold text-white transition hover:bg-brand-700 active:bg-brand-800"
            >
              Done
            </button>
          </div>
        )}
      </section>
    </div>
  );
}
