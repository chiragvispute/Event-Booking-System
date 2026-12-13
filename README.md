![CI Status](https://github.com/chiragvispute/Event-Booking-System/actions/workflows/ci.yml/badge.svg)

# FrontRow — StagePass Event Ticket Booking System

FrontRow is a District-inspired event ticket booking application, presented with StagePass-branded mobile passes. It supports event discovery, section-based ticket tiers, checkout price snapshots, pre-event cancellations, and role-based access control. Booking uses an atomic database transaction to allocate seats and record the booking and seat ledger together, preventing two concurrent requests from claiming the same inventory.

The booking dialog displays a 10-minute checkout countdown. This is a client-side display only: seats are reserved by the server when a booking is submitted; there is no server-side seat hold or automatic hold expiry. Confirmed bookings can be cancelled before the event starts, restoring event and tier inventory exactly once. The M-Ticket view displays a QR code containing booking details; this repository does not include a separate venue scanning/check-in API.

## 1. Project Title & Overview (FrontRow)

The application has a public landing page and authenticated event browsing and booking flows. Admin users can manage events and inventory, while regular users can search the event catalogue, choose a ticket section, manage their bookings, and view their M-Tickets.

The browser title and landing-page copy use **FrontRow**. Seeded account addresses and M-Ticket content use **StagePass** branding.

## 2. Live Deployment & Demo Credentials

| Service | URL / Details |
|---|---|
| Frontend (Netlify) | [https://voluble-licorice-b291e5.netlify.app/](https://voluble-licorice-b291e5.netlify.app/) |
| Backend API (Render) | [https://event-booking-system-u87z.onrender.com/api](https://event-booking-system-u87z.onrender.com/api) |
| Health check | [https://event-booking-system-u87z.onrender.com/api/health](https://event-booking-system-u87z.onrender.com/api/health) |
| Database | PostgreSQL hosted on Supabase |

**Ready to test:** The deployed Netlify frontend is configured to use the Render API, and the Render service is configured to use the Supabase PostgreSQL database. Open the live frontend and sign in with either demo account below; you do not need to clone the repository or configure local environment files to try the deployed application.

The Render free-tier backend may spin down after inactivity. Its first request after a period of inactivity can take approximately **30–40 seconds** while the service wakes up.

The following demo accounts are created by the seed script:

| Role | Email | Password |
|---|---|---|
| Admin | `admin@stagepass.com` | `Admin@123` |
| Regular user | `user@stagepass.com` | `User@123` |

These are shared demo credentials. Do not use them for personal accounts or sensitive data.

To test checkout in **Razorpay Test Mode** (sandbox only — only works with `rzp_test_*` keys), you can use Razorpay's official public test card:

| Field | Test Value |
|---|---|
| Card Number | `4100 2800 0000 1007` (Visa Domestic) |
| Expiry | `12/26` (or any valid future date) |
| CVV | `123` (any 3 digits) |
| OTP | Any 4–10 digits for **success**; fewer than 4 digits for **failure** |

For local development, follow Section 5, **Local Setup & Installation**: configure `backend/.env` with your PostgreSQL connection and JWT secret, and create `backend/.env.test` for the separate test database. The frontend's Vite configuration proxies `/api` to `http://localhost:3000` by default, so running both services locally does not require a frontend environment file. If you want to run the frontend locally against the deployed API instead, create `frontend/.env.local` with:

```dotenv
VITE_API_URL=https://event-booking-system-u87z.onrender.com/api
```

The Render `CORS_ORIGIN` setting must also allow the local Vite origin (normally `http://localhost:5173`) for that setup.

## 3. Application Screenshots

### Public Landing Page

![Public Landing Page](docs/screenshots/public-landing-page.png)

### Authenticated Home & Upcoming Events Dashboard

![Authenticated Home and Upcoming Events Dashboard with search and Fast-Filling badges](docs/screenshots/authenticated-events-dashboard.png)

### Section-Based Tier Booking Modal

![Section-Based Tier Booking Modal with 10-minute checkout countdown](docs/screenshots/tier-booking-modal.png)

### My Bookings & Collectible M-Ticket Pass

![My Bookings page and collectible M-Ticket pass](docs/screenshots/my-bookings-m-ticket.png)

### Admin Management Dashboard

![Admin Management Dashboard](docs/screenshots/admin-management-dashboard.png)

### Razorpay Test Mode Payment Checkout

![Razorpay Test Mode Payment Checkout](docs/screenshots/razorpay-payment-checkout.png)


## 4. Tech Stack & Architectural Highlights

### Technology

- **Frontend:** React, TypeScript, Vite, Tailwind CSS v4, React Router, Axios
- **Backend:** Node.js, TypeScript, Express, Prisma ORM, PostgreSQL, JWT, and bcryptjs
- **Tests:** Vitest and Supertest, run against a dedicated persistent PostgreSQL database named `event_booking_test`
- **Hosting:** Netlify frontend, Render API, and Supabase PostgreSQL

### Architecture and data integrity

### Architecture Digram 

![Architecture Digram](docs/screenshots/system-architecture.jpg)

### Database Schema

![Database Schema](docs/screenshots/database-schema.png)


- **Relational data model:** PostgreSQL tables are represented by Prisma models `User`, `Venue`, `Event`, `TicketTier`, `Booking`, and `SeatLog`. They separate user identity, venue details, events, ticket sections, booking records, and the seat-change audit ledger. Event-level aggregate availability and price fields are retained alongside tier-level inventory and prices for event listing and compatibility.
- **Layered backend:** The current backend is organized as `routes` → `services` → `repositories`. Route handlers perform the HTTP/controller work; services coordinate business operations, and repository functions handle persistence. Shared database setup and authentication middleware live under `backend/src/lib` and `backend/src/middleware`.
- **Atomic booking:** A Prisma `$transaction` performs a conditional PostgreSQL seat decrement, checks tier capacity, creates the booking, and writes the seat log. If any step fails, the transaction rolls back.
- **Price snapshots:** `Booking.totalPrice` stores the booking-time total, so a later ticket price change does not alter an existing booking.
- **Integer currency:** Prices and booking totals are stored in integer minor units (paise for INR), avoiding floating-point currency calculations. The frontend formats these values for display.
- **Cancellation and audit history:** Pre-event cancellation updates booking status and restores event and tier inventory in a transaction. `SeatLog` records allocation, booking, cancellation, and admin inventory changes.
- **Access control:** JWT authentication protects event, booking, and venue APIs; event and inventory management routes additionally require the `ADMIN` role.
- **Tier API shape:** There are no standalone ticket-tier endpoints. Tiers are included in event data, supplied when an admin creates an event, and selected by `tierId` when booking or adding seats.

## 4. API Endpoints Reference

All paths below are relative to the API base URL (`/api`). Authenticated endpoints require `Authorization: Bearer <token>`. Although the frontend landing page is public, event listing and search API endpoints require authentication.

| Method | Endpoint | Access | Description |
|---|---|---|---|
| `GET` | `/health` | Public | Checks API/database availability; returns `200` when connected and `503` otherwise. |
| `POST` | `/auth/register` | Public | Registers a user with an email and password. |
| `POST` | `/auth/login` | Public | Authenticates a user and returns a signed token and user role. |
| `GET` | `/events` | Authenticated | Lists upcoming, non-deleted events with venue and tier details. |
| `GET` | `/events/search` | Authenticated | Filters events by name, venue, category, dates, and minor-unit price range. |
| `POST` | `/events` | Admin Only | Creates an event and its ticket tiers; records the initial seat allocation. |
| `PUT` | `/events/:id` | Admin Only | Updates event fields. Tier changes are not accepted through this route. |
| `POST` | `/events/:id/add-seats` | Admin Only | Adds a positive number of seats to an event, optionally selecting a tier with `tierId`. |
| `DELETE` | `/events/:id` | Admin Only | Soft-deletes an event, preserving its records and booking history. |
| `GET` | `/venues` | Admin Only | Lists venues for event management. |
| `POST` | `/events/:id/book` | Authenticated | Books a positive integer number of tickets; accepts optional `tierId` and returns the booking with a price snapshot. |
| `GET` | `/bookings/me` | Authenticated | Lists bookings belonging to the signed-in user, including event, venue, and tier details. |
| `POST` | `/bookings/:id/cancel` | Authenticated | Cancels the signed-in user's confirmed booking before the event starts and restores inventory. |
| `POST` | `/create-order` | Authenticated | Validates event/tier availability and creates a Razorpay order in integer paise, returning `order_id`, `amount`, `currency`, and public `key_id`. |
| `POST` | `/verify-payment` | Authenticated | Verifies the Razorpay `HMAC-SHA256` payment signature using `RAZORPAY_KEY_SECRET`. |

Search prices (`minPrice` and `maxPrice`) use integer minor currency units, the same units stored by the backend. The event search route is available in the API; the current frontend event dashboard loads `/events` and applies its filters in the client.

## 5. Local Setup & Installation

### Prerequisites

- Node.js and npm
- A reachable PostgreSQL server
- Separate development and test databases; the test database must be named `event_booking_test`

### Clone and install

```bash
git clone https://github.com/chiragvispute/Event-Booking-System.git
cd Event-Booking-System
```

The backend and frontend have separate package manifests, so install dependencies in each directory.

### Configure the backend

```bash
cd backend
npm install
cp .env.example .env
```

Edit `backend/.env` and set values appropriate for your local environment:

```dotenv
PORT=3000
CORS_ORIGIN="http://localhost:5173"
JWT_SECRET=replace-this-with-a-long-random-secret
DATABASE_URL="postgresql://<USER>:<PASSWORD>@<HOST>:5432/event_booking_dev?schema=public"
RAZORPAY_KEY_ID=rzp_test_your_key_id
RAZORPAY_KEY_SECRET=your_razorpay_key_secret
```

Set `DATABASE_URL` to your development PostgreSQL database and use a strong local `JWT_SECRET` (at least 32 characters). Do not commit credentials.

### Configure the Payment Gateway (Razorpay)

1. Sign in to the [Razorpay Dashboard](https://dashboard.razorpay.com/) in **Test Mode**, open **Account & Settings → API Keys**, and generate a **Key ID** (`rzp_test_...`) and **Key Secret**.
2. Set `RAZORPAY_KEY_ID` and `RAZORPAY_KEY_SECRET` in `backend/.env` (never expose `RAZORPAY_KEY_SECRET` to the frontend).
3. Optionally copy `frontend/.env.example` to `frontend/.env` and set `VITE_RAZORPAY_KEY_ID` to the same public `rzp_test_...` Key ID (`POST /api/create-order` also returns the public `key_id` from the backend so Checkout stays synchronized).
4. **Deployment:** Add `RAZORPAY_KEY_ID` and `RAZORPAY_KEY_SECRET` to your backend host environment (e.g., Render) and `VITE_RAZORPAY_KEY_ID` to your frontend host environment (e.g., Netlify), then redeploy.

Create `backend/.env.test` with a separate test-only secret and a URL for the persistent test database. For example:

```dotenv
JWT_SECRET=replace-this-with-a-different-long-test-secret
DATABASE_URL="postgresql://<USER>:<PASSWORD>@<HOST>:5432/event_booking_test?schema=public"
```

The Vitest configuration loads `.env.test` for test runs. Never point it at a production or development database: tests create, update, and clean up database records.

### Prepare the databases and seed development data

From `backend/`, push the Prisma schema to the development database and seed sample records:

```bash
npx prisma db push
npx prisma db seed
```

To prepare the test database, run `npx prisma db push` with `DATABASE_URL` temporarily set to the URL from `.env.test`. For PowerShell, from `backend/`:

```powershell
$testDatabaseUrl = (Get-Content .env.test | Where-Object { $_ -match '^DATABASE_URL=' } | Select-Object -First 1) -replace '^DATABASE_URL=', ''
$env:DATABASE_URL = $testDatabaseUrl.Trim('"')
npx prisma db push
Remove-Item Env:DATABASE_URL
```

For Bash, from `backend/`:

```bash
DATABASE_URL="$(grep '^DATABASE_URL=' .env.test | cut -d= -f2- | tr -d '"')" npx prisma db push
```

### Start the backend

From `backend/`:

```bash
npm run dev
```

The API listens on port `3000` by default. Keep this terminal running.

### Start the frontend

In a second terminal, from the repository root:

```bash
cd frontend
npm install
npm run dev
```

Open the Vite URL printed in the terminal (normally `http://localhost:5173`). The Vite development server proxies `/api` requests to `http://localhost:3000`; the frontend also supports `VITE_API_URL` when a different API base URL is needed.

## 6. Test Suite & Coverage Report

Run the backend Vitest and Supertest suite from `backend/`. It uses `.env.test` and requires the persistent `event_booking_test` PostgreSQL database to be available and schema-prepared.

```bash
cd backend
npm test
```

For individual test names and verbose results:

```bash
npx vitest run --reporter=verbose
```

**Verified run:** `npx vitest run --reporter=verbose` completed successfully against the configured test database.

```text
Test Files  9 passed (9)
     Tests  87 passed (87)
  Duration  25.52s
```

More detailed report available in [`docs`](docs\test-report.txt) directory.

The nine passing test files are `auth.test.ts`, `eventSearch.test.ts`, `bookings.test.ts`, `events.test.ts`, `ticketTiers.test.ts`, `cancelBooking.test.ts`, `payments.test.ts`, `cors.test.ts`, and `health.test.ts`. The backend package currently provides a test script but no coverage script or configured coverage provider, so a line/branch coverage percentage is not reported here.

## 7. My AI Usage

### AI Tools Used

- Google AI Studio / Gemini
- GitHub Copilot in VS Code

### How AI Was Used
 Manual Code Commits do not include `Co-authored-by` while AI-assisted commits include the appropriate `Co-authored-by` trailer so you know which is AI-assisted.

 Prompts were designed by me based on roles like "You are a Principal Full-Stack Engineer helping me add a feature" along with the files to modify, constraints and the edge cases to handle. To reduce token usage techniques like not allowing explanation paragraphs and not allowing unncessary modifications were used.

- **System design and database modeling:** Google AI Studio was used to evaluate schema normalization and the separation of `Venue`, `TicketTier`, and `SeatLog` responsibilities, consider concurrency approaches, and identify edge cases before implementation and helping with prompts for github copilot.
- **Strict TDD (Red–Green–Refactor):** GitHub Copilot assisted in isolated phases: Writing AI-assisted code for the solving the RED Tests for both frontend and backend.
- **Frontend UI and District-inspired design system:** AI assistance helped structure React components, apply Tailwind CSS v4 design tokens, and build responsive booking and M-Ticket modals.

### Audit Trail

Unedited AI conversation logs are preserved in the root [`prompts/`](prompts/) directory. 
Every file is Unedited and provide transparency

### Reflection on AI Impact

AI accelerated repetitive scaffolding, surfaced edge cases, and helped generate focused integration tests. Its suggestions still required human review—especially to preserve the Red–Green–Refactor sequence, verify transaction boundaries around seat updates and booking records, and confirm actual runtime behavior. Deployment troubleshooting also required hands-on validation, including the IPv4 Session Pooler configuration used when connecting Render to Supabase.
