export type UserRole = "USER" | "ADMIN";

export interface User {
  id: string;
  email: string;
  role: UserRole;
  createdAt: string;
}

export interface Event {
  id: string;
  venueId: string;
  venue?: { name: string };
  eventCode: string;
  name: string;
  category: string;
  dateTime: string;
  ticketPrice: number;
  seatsAvailable: number;
  tiers?: TicketTier[];
  isDeleted: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface TicketTier {
  id: string;
  eventId: string;
  name: string;
  price: number;
  seatsAvailable: number;
}

export type BookingStatus = "CONFIRMED" | "CANCELLED";

export interface Booking {
  id: string;
  userId: string;
  eventId: string;
  tickets: number;
  totalPrice: number;
  tierId?: string | null;
  tier?: TicketTier | null;
  status: BookingStatus;
  bookedAt: string;
  cancelledAt: string | null;
  createdAt: string;
  updatedAt: string;
  event?: Event;
}

export interface AuthResponse {
  token: string;
  user: User;
}
