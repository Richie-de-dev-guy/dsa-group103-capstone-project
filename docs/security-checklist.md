# Security checklist

- [ ] Keep `.env` out of Git; set distinct, strong `AUTH_TOKEN_SECRET` and
  `TICKET_TOKEN_SECRET` values outside the repository.
- [ ] Ticket QR codes contain only a signed booking reference and issue time;
  verify the HMAC before using the reference.
- [ ] Restrict check-in to staff and use a single conditional database update
  so a ticket can only be admitted once.
- [ ] Reject invalid, cancelled, refunded, wrong-event and previously used
  tickets; show the original check-in time for duplicates.
- [ ] Apply a restrictive Content Security Policy, `X-Content-Type-Options`
  and `Referrer-Policy` to every response.
- [ ] Rate-limit login and check-in attempts by the direct client IP.
- [ ] Run `npm test` locally and rely on the CI workflow for every push and
  pull request.
