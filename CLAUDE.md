# CLAUDE.md
# Project Memory & AI Operating Guidelines
## Event Ticket Booking System – TDD Kata

---

## 1. Executive Summary & Architecture Philosophy

This project is a full-stack, enterprise-grade **Event Ticket Booking System** designed using strict **Test-Driven Development (TDD)** and **SOLID design principles**.

All development must maintain the following principles:

- **Test-First Discipline:** Write tests before writing any production code. Follow the Red → Green → Refactor cycle.
- **Persistent Database Only:** All test suites and development environments must run against real PostgreSQL instances. In-memory databases (e.g., SQLite `:memory:`) are strictly prohibited by the kata rules.
- **Strict Separation of Concerns:** Follow a layered architecture: `Transport/Controller → Domain/Service → Persistence/Repository`.
- **AI Attribution & Transparency:** Every AI-assisted commit must include the appropriate co-author trailer. Full AI conversation transcripts must be maintained inside the `/prompts` directory.

---

## 2. Final Technology Stack & Infrastructure

| Layer | Technology | Purpose & Rationale |
|---|---|---|
| **Backend** | Node.js + TypeScript + Express | Type safety, seamless DTO sharing with the frontend, and structured layered architecture. |
| **Database (Dev/Local)** | PostgreSQL (via pgAdmin / local instance) | Persistent ACID transactions, atomic updates, and row-level concurrency control. |
| **Database (Production)** | Supabase (Managed PostgreSQL) | Managed PostgreSQL infrastructure with connection pooling and SSL enforcement. |
| **Testing** | Vitest + Supertest | Fast TypeScript test runner with native ESM support, running against a dedicated test database. |
| **Frontend** | React (Vite) + Tailwind CSS | Single-page application (SPA), responsive utility-first styling, and decoupled client-side routing. |
| **Deployment (API)** | Render | Hosts the Node.js Express backend with environment secrets and health-check monitoring. |
| **Deployment (SPA)** | Netlify | Static frontend hosting with client-side rewrite rules. |

---

## 3. Repository Structure & Boundaries

The project must follow the directory structure below:

```text
event-ticket-booking/
│
├── backend/
│   ├── src/
│   │   ├── controllers/       # HTTP request parsing, status codes, DTO validation
│   │   ├── services/          # Business logic, state transitions, domain rules
│   │   ├── repositories/      # Database queries, atomic transactions, SQL queries
│   │   ├── middleware/        # JWT authentication, RBAC guards (requireAdmin)
│   │   ├── types/             # Domain interfaces, enums, DTOs
│   │   └── config/            # Database pools (pg/knex/prisma), environment variables
│   │
│   ├── tests/
│   │   ├── unit/              # Domain logic tests with repository mocks
│   │   └── integration/       # Real PostgreSQL HTTP integration tests (Supertest)
│   │
│   ├── package.json
│   └── tsconfig.json
│
├── frontend/
│   ├── src/
│   │   ├── components/        # Reusable UI cards, modals, form controls
│   │   ├── pages/             # Dashboard, Login, Register, MyBookings, AdminConsole
│   │   ├── context/           # AuthContext (JWT, current role, login/logout state)
│   │   └── services/          # API client layer (typed fetch/axios wrappers)
│   │
│   ├── package.json
│   └── tailwind.config.js
│
├── prompts/                   # Raw, unedited AI conversation transcripts (.md/.txt)
│
├── CLAUDE.md                  # Project operating specification
└── README.md                  # Project documentation, setup guide, test results, AI reflection
```

### Architectural Boundaries

Maintain strict separation of responsibilities:

| Layer | Responsibility |
|---|---|
| Controllers | Handle HTTP requests, parse inputs, validate DTOs, and return responses. |
| Services | Implement business rules, domain logic, and state transitions. |
| Repositories | Handle database access, SQL queries, and transactions. |
| Middleware | Handle authentication, authorization, and request-level checks. |
| Types | Define interfaces, enums, DTOs, and shared domain types. |
| Config | Manage database connections and environment configuration. |

---

## 4. TDD Workflow & Git Commit Conventions

Development must strictly follow the **Red → Green → Refactor** cycle.

### 4.1 Red-Green-Refactor Workflow

**RED – Write a failing test**

- Write a test for the expected behavior before implementation.
- Run the test and verify that it fails for the intended reason.
- Commit the failing test.

Commit message:

```text
test: Add failing test for [feature/behavior] (RED)
```

**GREEN – Implement the minimum required code**

- Write the minimum production code necessary to pass the test.
- Run the test suite.
- Verify that the test passes.
- Commit the implementation.

Commit message:

```text
feat: Implement [feature/behavior] to pass tests (GREEN)
```

**REFACTOR – Improve code quality**

- Remove duplication.
- Improve naming and structure.
- Optimize implementation where appropriate.
- Preserve existing behavior.
- Run tests again and verify that everything still passes.
- Commit the refactoring changes.

Commit message:

```text
refactor: Clean up [module] without breaking tests (REFACTOR)
```

### 4.2 Mandatory AI Co-Author Trailer

Whenever an AI tool assists with brainstorming, code generation, debugging, or test-case creation, append the appropriate co-author trailer to the commit message.

Required format:

```text
<commit summary>

<commit description>


Co-authored-by: Claude <noreply@anthropic.com>
```

**Important:** Use the correct co-author identity for the AI tool actually used. The example above is for Claude.

### 4.3 Commit Discipline

- Never combine Red, Green, and Refactor into a single commit.
- Commit the failing test before implementing the feature.
- Commit implementation separately.
- Commit refactoring separately.
- Use meaningful commit messages that describe the actual changes.
- Maintain a transparent development history.

---

## 5. Domain Rules & Core Invariants

### 5.1 Currency & Time Handling

**Currency**

- All monetary values (`ticket_price`, `total_price_paid`) must be stored and calculated as integers in the lowest currency unit (paise for INR).
- Avoid IEEE 754 floating-point rounding errors.
- Convert monetary values into human-readable currency formats only at the presentation layer.

**Time**

- All dates and timestamps must be stored in UTC.
- Use PostgreSQL `TIMESTAMP WITH TIME ZONE` (`TIMESTAMPTZ`).
- Time-boundary checks must use `CURRENT_TIMESTAMP` in PostgreSQL.
- Frontend date and time values must be converted appropriately for display in the user's local timezone.

### 5.2 Booking State Machine

Booking status follows an irreversible state transition:

```text
CONFIRMED
    |
    | Cancellation
    v
CANCELLED
```

Rules:

- A booking starts with `CONFIRMED` status.
- A confirmed booking can transition to `CANCELLED`.
- A cancelled booking is a terminal state.
- A cancelled booking cannot be cancelled again.
- Cancellation must restore the associated tickets exactly once.

### 5.3 Event Status

Event status is derived dynamically.

| Event Status | Condition |
|---|---|
| **Upcoming** | `date_time > now()` AND `seats_available > 0` AND `is_deleted = false` |
| **Sold Out** | `seats_available = 0` AND `date_time > now()` |
| **Started / Past** | `date_time <= now()` |
| **Deleted** | `is_deleted = true` |

Event deletion must use **soft deletion**:

- Set `is_deleted = true`.
- Hide deleted events from public listing and search.
- Preserve event records and booking history.
- Do not physically delete historical booking information.

### 5.4 Concurrency & Race Conditions

To prevent overselling when multiple users attempt to book the last available seat simultaneously, booking operations must use an **Atomic Conditional Update inside a database transaction**.

Required logic:

UPDATE events
SET seats_available = seats_available - :tickets
WHERE id = :id
  AND seats_available >= :tickets
  AND date_time > CURRENT_TIMESTAMP;

Implementation requirements:

1. Execute the conditional update inside a database transaction.
2. Check that exactly one row was affected.
3. If zero rows were affected, determine the reason:
   - Event does not exist.
   - Event is sold out or has insufficient seats.
   - Event has already started.
4. Reject the booking if the update fails.
5. Create the booking snapshot only after successful seat deduction.
6. Ensure both operations commit or roll back together.

### 5.5 Database-Level Safeguards

The database must enforce:


CHECK (seats_available >= 0)

This serves as an additional safeguard against negative seat counts, even if an application-level bug occurs.

## 6. Exhaustive Edge-Case & Validation Matrix

Every endpoint must be tested against the following scenarios.

### 6.1 Authentication

| Scenario | Expected Status | Expected Behavior |
|---|---:|---|
| Register with an already registered email | 409 Conflict | Reject registration with a clear duplicate-email message. |
| Register with invalid email or weak password | 400 Bad Request | Fail schema validation before accessing the database. |
| Login with incorrect password | 401 Unauthorized | Return generic `Invalid credentials`. |
| Login with non-existent email | 401 Unauthorized | Return generic `Invalid credentials` without user enumeration. |
| Expired JWT | 401 Unauthorized | Reject through `requireAuth` middleware. |
| Malformed JWT | 401 Unauthorized | Reject through `requireAuth` middleware. |
| Missing Bearer token | 401 Unauthorized | Reject through `requireAuth` middleware. |
| Regular user accesses an admin route | 403 Forbidden | Reject through `requireAdmin` middleware. |

### 6.2 Event Management

| Scenario | Expected Status | Expected Behavior |
|---|---:|---|
| Create event with duplicate `event_code` | 409 Conflict | Reject using the database unique constraint. |
| Create event with past `date_time` | 400 Bad Request | Reject past event dates. |
| Create event with negative price | 400 Bad Request | Reject invalid monetary values. |
| Create event with negative seats | 400 Bad Request | Reject invalid seat quantities. |
| Update event while retaining its own `event_code` | 200 OK | Allow update; uniqueness validation must ignore the current event ID. |
| Update event using another event's `event_code` | 409 Conflict | Reject duplicate event code. |
| Delete event with confirmed bookings | 200 OK | Soft-delete using `is_deleted = true`. Preserve booking history. |
| Public event listing | 200 OK | Return only future, non-deleted events. |

### 6.3 Event Search

| Scenario | Expected Status | Expected Behavior |
|---|---:|---|
| Case-insensitive name search | 200 OK | Match regardless of letter casing. |
| Case-insensitive venue search | 200 OK | Match regardless of letter casing. |
| Inverted price range (`minPrice > maxPrice`) | 400 Bad Request | Return explicit range validation error. |
| Inverted date range (`startDate > endDate`) | 400 Bad Request | Return explicit temporal range error. |
| No events match the filters | 200 OK | Return an empty array `[]`, not 404. |

### 6.4 Booking

| Scenario | Expected Status | Expected Behavior |
|---|---:|---|
| Book zero tickets | 400 Bad Request | Reject non-positive ticket count. |
| Book negative tickets | 400 Bad Request | Reject non-positive ticket count. |
| Book decimal ticket count (`1.5`) | 400 Bad Request | Reject non-integer values. |
| Book more tickets than available | 400 Bad Request | Reject without changing `seats_available`. |
| Book an event whose start time has passed | 400 Bad Request | Reject past-event booking. |
| Simultaneous requests for the last seat | One 201, one 400 | Atomic decrement allows only one booking. |
| Verify price snapshot | 201 Created | Persist `total_price = event.ticket_price × tickets` using the booking-time price. |
| Admin adds seats | 200 OK | Atomically increment `seats_available` by a positive integer. |

### 6.5 Booking Cancellation

| Scenario | Expected Status | Expected Behavior |
|---|---:|---|
| Cancel another user's booking | 403 Forbidden | Only the booking creator can cancel. |
| Cancel after event has started | 400 Bad Request | Reject cancellation when `event.date_time <= now()`. |
| Cancel an already cancelled booking | 400 Bad Request | Reject duplicate cancellation; do not restore seats again. |
| Successful cancellation | 200 OK | Mark booking as cancelled and restore its tickets. |

---

## 7. Essential Commands Reference

### 7.1 Backend Commands

| Operation | Command |
|---|---|
| Run unit tests | `npm run test:unit` |
| Run integration tests | `npm run test:integration` |
| Run tests in watch mode | `npm run test -- --watch` |
| Generate test coverage | `npm run test:coverage` |
| Sync the Prisma schema to the configured database | `npm run db:push` |
| Start development server | `npm run dev` |

### 7.2 Frontend Commands

| Operation | Command |
|---|---|
| Start Vite development server | `npm run dev` |
| Build for production | `npm run build` |
| Run linter | `npm run lint` |

---

## 8. Instructions for Claude / AI Assistants

All AI assistants contributing to this project must follow these operating rules.

### 8.1 Development Rules

1. **Never write implementation code before writing the corresponding failing test.**
2. Always follow the Red → Green → Refactor workflow.
3. Never skip or combine TDD stages into a single commit.
4. Maintain strict separation between controllers, services, and repositories.
5. Write clean, human-readable TypeScript.
6. Follow SOLID principles and maintainable coding practices.
7. Include comprehensive input validation and error handling.

### 8.2 Database & Testing Rules

1. Never use an in-memory database.
2. Never mock the database in integration tests.
3. All integration tests must execute against the dedicated PostgreSQL test database.
4. Ensure proper table truncation or cleanup between integration tests.
5. Test transactions, concurrency, and rollback behavior using real PostgreSQL.
6. Maintain database constraints for critical business invariants.

### 8.3 AI Transparency Rules

1. Add the appropriate AI co-author trailer to every AI-assisted commit.
2. Preserve complete AI conversation transcripts.
3. Store transcripts in the root `/prompts` directory.
4. Do not summarize, edit, or convert exported conversation histories.
5. Document AI usage honestly in the README.

### 8.4 Before Concluding Any Development Task

Every AI assistant must:

- Confirm which tests were written.
- Report which tests passed or failed.
- Identify any implementation changes made.
- Mention any unresolved issues.
- Remind the developer to save the complete conversation transcript in `/prompts`.
- Ensure the appropriate Git co-author attribution is included when AI-assisted changes are committed.

---

## 9. Final Development Principles

The following principles take precedence throughout the project:

| Principle | Mandatory Requirement |
|---|---|
| TDD | Tests before implementation. |
| Database | Persistent PostgreSQL only. |
| Architecture | Controller → Service → Repository separation. |
| Data integrity | Transactions, atomic updates, and database constraints. |
| Security | JWT authentication and role-based authorization. |
| Code quality | SOLID principles and readable TypeScript. |
| Git | Separate Red, Green, and Refactor commits. |
| AI transparency | Co-author trailers and complete prompt history. |
| Documentation | Maintain an accurate and comprehensive README. |

**Primary Objective:** Build a reliable, maintainable, fully tested Event Ticket Booking System while demonstrating disciplined software engineering practices, sound architectural decisions, database integrity, and responsible AI-assisted development.

---
### 10. District-Inspired Dark Mode & Color Tokens (`src/index.css`)
- **Surfaces:**
  - Page Background: `bg-bg-base` (`#0B0B0F`)
  - Card / Modal Surface: `bg-bg-surface` (`#14141C`) with `border border-white/10`
  - Elevated Input / Hover Surface: `bg-bg-elevated` (`#1E1E2A`)
- **Brand & Accent Colors:**
  - Primary Purple CTA: `bg-brand-500` (`#9B26AF`), hover `hover:bg-brand-700` (`#7A1EA1`), pressed `active:bg-brand-800` (`#691A99`), text `#FFFFFF`.
  - Secondary Mint Green (`#68EFAD`): `text-accent-green` / `bg-accent-green/15 text-accent-green border-accent-green/30` for `CONFIRMED` badges, available seat counts, and key price highlights.
  - Text Hierarchy: Primary headings `#FFFFFF`, secondary/muted metadata `text-zinc-400` (`#A1A1AA`).

### 11. Typography & Micro-UI Rules
- **Font Pairing:** `Plus Jakarta Sans` (`font-display`) for headings/titles; `Inter` (`font-sans`) for body, forms, and metadata.
- **Type Scale:**
  - Hero / Page Title: `font-display text-4xl font-extrabold tracking-tight`
  - Section Heading: `font-display text-2xl font-bold tracking-tight`
  - Event Card Title: `font-display text-lg font-bold leading-snug line-clamp-2`
  - Price / Subheading: `text-base font-semibold tabular-nums`
  - Body Default: `text-sm font-normal`
  - Metadata / Labels: `text-xs font-medium text-zinc-400`
  - Status Badges (`SOLD OUT`, `CONFIRMED`, `CANCELLED`, `EVENT CODE`): `text-[11px] font-bold uppercase tracking-wider`
- **Tabular Numbers:** Always apply `tabular-nums` on ticket prices, ticket counters, and `seatsAvailable` counts so digits never jitter during updates.
- **Currency Formatting:** Backend stores `ticketPrice` and `totalPrice` in integer minor units (paise/cents)—always format cleanly for display (e.g., `(price / 100).toFixed(2)`).

