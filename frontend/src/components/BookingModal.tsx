import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import axios from "axios";
import apiClient from "../api/client";
import { useAuth } from "../context/AuthContext";
import type { Event } from "../types";

interface BookingModalProps {
  event: Event;
  onClose: () => void;
  onSuccess: () => void;
}

interface ApiError {
  message?: string;
}

interface RazorpayPaymentResponse {
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
}

interface RazorpayPaymentFailure {
  error?: {
    code?: string;
    description?: string;
    reason?: string;
  };
}

interface RazorpayOptions {
  key: string;
  amount: number;
  currency: string;
  name: string;
  description: string;
  order_id: string;
  retry?: { enabled: boolean };
  prefill?: { email?: string };
  handler: (response: RazorpayPaymentResponse) => void | Promise<void>;
  modal: { ondismiss: () => void };
  theme: { color: string };
}

interface RazorpayCheckout {
  open: () => void;
  close?: () => void;
  on: (
    event: "payment.failed",
    handler: (failure: RazorpayPaymentFailure) => void
  ) => void;
}

declare global {
  interface Window {
    Razorpay?: new (options: RazorpayOptions) => RazorpayCheckout;
  }
}

const currencyFormatter = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR"
});

let checkoutScriptPromise: Promise<void> | undefined;

function loadRazorpayCheckout(): Promise<void> {
  if (window.Razorpay) {
    return Promise.resolve();
  }
  if (!checkoutScriptPromise) {
    checkoutScriptPromise = new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = "https://checkout.razorpay.com/v1/checkout.js";
      script.async = true;
      script.onload = () => resolve();
      script.onerror = () => {
        checkoutScriptPromise = undefined;
        reject(new Error("Razorpay Checkout could not be loaded."));
      };
      document.body.appendChild(script);
    });
  }
  return checkoutScriptPromise;
}

function getErrorMessage(error: unknown): string {
  if (axios.isAxiosError<ApiError>(error)) {
    return (
      error.response?.data?.message ||
      "We couldn't complete your booking. Please try again."
    );
  }
  if (error instanceof Error && error.message) {
    return error.message;
  }
  return "We couldn't complete your booking. Please try again.";
}

export default function BookingModal({
  event,
  onClose,
  onSuccess
}: BookingModalProps) {
  const { user } = useAuth();
  const [tickets, setTickets] = useState(1);
  const [selectedTierId, setSelectedTierId] = useState(
    () =>
      event.tiers?.find((tier) => tier.name.toLocaleLowerCase() === "general")
        ?.id ?? event.tiers?.[0]?.id ?? "legacy"
  );
  const [holdSeconds, setHoldSeconds] = useState(10 * 60);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const activeCheckoutRef = useRef<RazorpayCheckout | null>(null);
  const tiers =
    event.tiers && event.tiers.length > 0
      ? event.tiers
      : [
          {
            id: "legacy",
            eventId: event.id,
            name: "General",
            price: event.ticketPrice,
            seatsAvailable: event.seatsAvailable
          }
        ];
  const selectedTier =
    tiers.find((tier) => tier.id === selectedTierId) ?? tiers[0];
  const eventDate = new Date(event.dateTime);
  const formattedDate = Number.isNaN(eventDate.getTime())
    ? "Date to be announced"
    : new Intl.DateTimeFormat(undefined, {
        dateStyle: "medium",
        timeStyle: "short"
      }).format(eventDate);
  const totalPrice = tickets * selectedTier.price;
  const canBook =
    Number.isSafeInteger(selectedTier.seatsAvailable) &&
    selectedTier.seatsAvailable >= 1;

  useEffect(() => {
    const interval = window.setInterval(() => {
      setHoldSeconds((seconds) => Math.max(0, seconds - 1));
    }, 1000);
    return () => {
      window.clearInterval(interval);
      try {
        activeCheckoutRef.current?.close?.();
      } catch {
        // Ignore cleanup errors if checkout was already closed.
      }
      activeCheckoutRef.current = null;
    };
  }, []);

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
      quantity <= selectedTier.seatsAvailable
    ) {
      setTickets(quantity);
      setErrorMessage("");
    }
  };

  const handleSubmit = async () => {
    if (
      isSubmitting ||
      !canBook ||
      !Number.isSafeInteger(tickets) ||
      tickets < 1 ||
      tickets > selectedTier.seatsAvailable
    ) {
      return;
    }

    setIsSubmitting(true);
    setErrorMessage("");

    try {
      const orderResponse = await apiClient.post<{
        order_id: string;
        amount: number;
        currency: string;
        key_id?: string;
      }>("/create-order", {
        eventId: event.id,
        tickets,
        ...(event.tiers?.length ? { tierId: selectedTier.id } : {})
      });
      const key =
        orderResponse.data.key_id?.trim() ||
        import.meta.env.VITE_RAZORPAY_KEY_ID?.trim();
      if (!key) {
        throw new Error("Payment service is not configured. Please contact support.");
      }

      await loadRazorpayCheckout();
      if (!window.Razorpay) {
        throw new Error("Razorpay Checkout is unavailable.");
      }

      let paymentResponseReceived = false;
      let paymentFailed = false;
      const checkout = new window.Razorpay({
        key,
        amount: orderResponse.data.amount,
        currency: orderResponse.data.currency,
        name: "Event Booking System",
        description: `${tickets} ticket${tickets === 1 ? "" : "s"} for ${event.name}`.slice(
          0,
          255
        ),
        order_id: orderResponse.data.order_id,
        retry: { enabled: false },
        ...(user?.email ? { prefill: { email: user.email } } : {}),
        handler: async (payment) => {
          paymentResponseReceived = true;
          activeCheckoutRef.current = null;
          let paymentVerified = false;
          try {
            const verification = await apiClient.post<{ verified: boolean }>(
              "/verify-payment",
              payment
            );
            if (!verification.data.verified) {
              throw new Error("Payment verification failed.");
            }
            paymentVerified = true;

            const bookingResponse = await apiClient.post(
              `/events/${event.id}/book`,
              event.tiers?.length
                ? { tickets, tierId: selectedTier.id }
                : { tickets }
            );
            if (bookingResponse.status !== 201) {
              throw new Error("The booking could not be confirmed.");
            }

            onSuccess();
            onClose();
          } catch (error: unknown) {
            const detail = getErrorMessage(error);
            setErrorMessage(
              paymentVerified
                ? `Payment was verified, but your booking could not be confirmed (${detail}). Contact support with payment ID ${payment.razorpay_payment_id}.`
                : `Payment could not be confirmed (${detail}). If you were charged, contact support with payment ID ${payment.razorpay_payment_id}.`
            );
          } finally {
            setIsSubmitting(false);
          }
        },
        modal: {
          ondismiss: () => {
            activeCheckoutRef.current = null;
            if (!paymentResponseReceived && !paymentFailed) {
              setErrorMessage("Checkout was cancelled. No booking was made.");
            }
            if (!paymentResponseReceived) {
              setIsSubmitting(false);
            }
          }
        },
        theme: { color: "#9B26AF" }
      });
      checkout.on("payment.failed", (failure) => {
        paymentFailed = true;
        activeCheckoutRef.current = null;
        try {
          checkout.close?.();
        } catch {
          // Ignore if Razorpay already closed the modal.
        }
        setErrorMessage(
          failure.error?.description ||
            failure.error?.reason ||
            "Payment failed. Please try again."
        );
        setIsSubmitting(false);
      });
      activeCheckoutRef.current = checkout;
      checkout.open();
    } catch (error: unknown) {
      activeCheckoutRef.current = null;
      setErrorMessage(getErrorMessage(error));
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

        <div className="mb-5 flex items-center justify-between rounded-lg border border-accent-green/30 bg-accent-green/10 px-4 py-3">
          <span className="text-xs font-semibold text-zinc-300">
            Checkout seat hold
          </span>
          <span className="text-sm font-bold tabular-nums text-accent-green">
            Seats held for {String(Math.floor(holdSeconds / 60)).padStart(2, "0")}:
            {String(holdSeconds % 60).padStart(2, "0")}
          </span>
        </div>

        <fieldset className="mb-5">
          <legend className="mb-2 text-sm font-medium text-zinc-300">
            Choose your section
          </legend>
          <div className="grid gap-2 sm:grid-cols-2">
            {tiers.map((tier) => (
              <button
                key={tier.id}
                type="button"
                aria-pressed={selectedTier.id === tier.id}
                disabled={tier.seatsAvailable < 1 || isSubmitting}
                onClick={() => {
                  setSelectedTierId(tier.id);
                  setTickets((current) =>
                    Math.min(current, Math.max(1, tier.seatsAvailable))
                  );
                  setErrorMessage("");
                }}
                className={`rounded-xl border p-3 text-left transition disabled:cursor-not-allowed disabled:opacity-40 ${
                  selectedTier.id === tier.id
                    ? "border-brand-500 bg-brand-500/10"
                    : "border-white/10 bg-bg-elevated hover:border-white/20"
                }`}
              >
                <span className="block font-display text-sm font-bold text-white">
                  {tier.name}
                </span>
                <span className="mt-1 flex items-center justify-between gap-2 text-xs">
                  <span className="font-semibold tabular-nums text-accent-green">
                    {currencyFormatter.format(tier.price / 100)}
                  </span>
                  <span className="tabular-nums text-zinc-400">
                    {tier.seatsAvailable} left
                  </span>
                </span>
              </button>
            ))}
          </div>
        </fieldset>

        <div className="mb-6 space-y-3 rounded-xl border border-white/10 bg-bg-elevated p-4">
          <h3 className="font-display text-lg font-bold leading-snug text-white">
            {event.name}
          </h3>
          <p className="text-sm text-zinc-400">{formattedDate}</p>
          <div className="flex items-center justify-between gap-4 text-sm">
            <span className="text-zinc-400">{selectedTier.name} ticket</span>
            <span className="font-semibold tabular-nums text-white">
              {currencyFormatter.format(selectedTier.price / 100)}
            </span>
          </div>
          <div className="flex items-center justify-between gap-4 text-sm">
            <span className="text-zinc-400">Available seats</span>
            <span className="font-semibold tabular-nums text-accent-green">
              {selectedTier.seatsAvailable}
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
            max={selectedTier.seatsAvailable}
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
            disabled={
              !canBook ||
              tickets >= selectedTier.seatsAvailable ||
              isSubmitting
            }
            onClick={() =>
              setTickets((current) =>
                Math.min(selectedTier.seatsAvailable, current + 1)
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
          {isSubmitting ? "Opening checkout..." : "Pay & Book Tickets"}
        </button>
      </section>
    </div>
  );
}
