# AI log

## Build 1

### Prompt 1: Domain core prompt (docs/build-1.md)
- **What I asked:** Implement the terminal-only Event Ticketing domain core, scripts and package configuration with no outside packages.
- **What came back:** Added cryptographic ids and references, a linked-list FIFO queue, inventory rules with O(1) reference lookup, demo and benchmark scripts, and focused `node:test` coverage.
- **What was wrong (or "nothing"):** Initial draft was adjusted to keep sold-out and failed validation attempts from mutating inventory, and cancellation uses the booking reference or id exactly once before throwing `ALREADY_CANCELLED`.

Every time you give an AI tool a significant prompt, add an entry. Three lines each.
"Nothing was wrong" is allowed, but it is rarely true. Your instructor will read this.

## Build 2

### Prompt 1: Search, sorting and tests (docs/build-2.md)
- **What I asked:** Build 2: add a stable merge sort, event publishing and public summaries, pure search/filter/sort functions, acceptance tests, and the required S04 publishing criteria.
- **What came back:** Added `src/domain/sorting.js` and `src/domain/eventSearch.js`; added publishing, unpublishing and summary support to inventory; added Build 2 acceptance tests; and documented the S04 criteria.
- **What was wrong (or "nothing"):** The existing Build 1 booking status was `confirmed`, and tier capacity allowed zero. I changed bookings to `pending` and tiers to require a minimum capacity of one. I also added real ISO-date validation and kept filtering, sorting and published summaries from mutating their inputs.

## Build 3

### Prompt 1: Build 3 prompt (docs/build-3.md)
- **What I asked:** Build a layered architecture, explicit booking state machine, Node HTTP router/server skeleton, static file serving and Build 3 tests.
- **What came back:** The architecture diagrams were present; I added the booking state machine, a method/path router, a node:http app, configuration/server entry points, public static serving and focused tests.
- **What was wrong (or "nothing"):** No existing behavior needed changing. I kept the state machine in the domain and wired cancellation through it while preserving the existing `ALREADY_CANCELLED` result for repeat cancellation attempts.

## Build 4

### Prompt 1: Build 4 REST API prompt (docs/build-4.md)
- **What I asked:** Build an in-memory REST API using injected repositories and services, mock payments, documented curl requests and real HTTP tests.
- **What came back:** Added async in-memory persistence, event/booking services, API routes, payment gateway and end-to-end HTTP coverage; updated API examples and the architecture diagram.
- **What was wrong (or "nothing"):** No existing Build 3 or domain behavior needed replacing. I reused the inventory rules via repository snapshots and ensured the payment gateway sees only a decline flag, never card data.
## Build 5

### Prompt 1: SQLite and overselling fix (docs/build-5.md)
- **What I asked:** 
- **What came back:** 
- **What was wrong (or "nothing"):** 

## Build 6

### Prompt 1: Frontend on mock data (docs/build-6.md)
- **What I asked:** 
- **What came back:** 
- **What was wrong (or "nothing"):** 

## Build 7

### Prompt 1: Login, roles and a connected app (docs/build-7.md)
- **What I asked:** 
- **What came back:** 
- **What was wrong (or "nothing"):** 

## Build 8

### Prompt 1: Refunds, waitlist, expiry, real test suite (docs/build-8.md)
- **What I asked:** Implement Build 8 refunds, timed waitlist offers, unpaid hold expiry, UI states and focused tests.
- **What came back:** Added a controllable clock, whole-cents refund policy, paid cancellation with CAS and seat release, timed waitlist offers, maintenance, API/UI wiring and Build 8 tests.
- **What was wrong (or "nothing"):** The initial review identified that existing waitlist joins had no repeat guard and that no booking timestamps existed. I added repeat detection, hold timestamps, status CAS helpers and offer expiry handling, and preserved pending cancellation compatibility.

## Build 9

### Prompt 1: QR check-in, CI, security, demo-ready (docs/build-9.md)
- **What I asked:** 
- **What came back:** 
- **What was wrong (or "nothing"):** 