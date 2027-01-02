# Project memory

## Product intent & audience

- System for managing garage refueling transactions and invoicing, plus vehicle/driver management.
- Primary actors: garages (service providers), clients (vehicle owners/operators), and drivers (vehicle users).
- Core flow: client refuels at a garage → invoice generated → emailed to client.
- Garage profiles store contact details including email address.
- Supports bulk import of garages from Excel (e.g. TotalEnergies), mapped to spreadsheet column headings.
- Fuel pricing is zone-driven: each garage has a "Price Zone" and inherits its zone's fuel prices.
- Drivers log refuel purchases and may override the fuel price; overrides are tracked as exceptions.
- Vehicles are drawn and returned by drivers; draw/return date-times and usage are recorded and checked.
- Garages have an "Other Offerings" feature stored as flexible JSONB, structured into four grouped headings: **Food & Beverages** (convenience/takeaway/bakery/coffee items, some with counts), **Toilet Facilities**, **Other Facilities** (ATM, carwash, LPG, paraffin, etc.), and **Loyalty** (name, "How it works" link, short description).

## Brand personality & voice

- Practical, consultative tone; confirms intent before implementing.

## Visual design & UX direction

- Global design instructions live in `.bolt/prompt` (Tailwind + Lucide React, JSX).
- Offerings render as four grouped headings in editors and all three directories; loyalty entries show "How it works" links (external-link icon, new tab) plus description; count-based items display entered items beneath their heading.
- Client directory supports filtering/search by offering names, including loyalty program names.
- Garage list/table with status badges: amber "Active (Pending)" (plus card-only note).
- Fuel Price Update screen lists zones with prices, garage counts per zone, and garages lacking a Price Zone.
- Draw/Return Vehicle screens have editable Date & Time fields defaulting to now.
- Shared offerings module used across all five screens; old-format saved offerings still render.
- Driver purchase pickers and nearest-garage card label pending-finalization garages "(Card Only)".
- Driver Garage Directory note: refueling possible at any listed garage with Credit/Debit card payment; garages with an organization account show as "Active Account". Active Accounts toggle filter and search support for drivers from organizations with accounts.
- **New payment choice screen ("How Will You Pay?")**: at non-account garages with no company card loaded (including card-only garages), drivers choose between Company Card and My Own Card/Cash instead of hitting a dead end; own-payment path skips PIN/card details and uses a simpler till-scan prompt.

## Decisions, constraints & rationale

- **Zone-based pricing (implemented):** Zone-price table keyed on zone; import takes exactly three columns: `price_zone`, `ulp93`, `ulp95` (cents per litre). Import auto-prices all garages from their Price Zone; "Apply Zone Prices to All Garages" button; CSV template download available.
- Invoices delivered as PDF attachments via email; configurable send frequency (at least "instant").
- Garage spreadsheet import populates names/contact details only; imported garages store credentials securely (no plaintext defaults). Garage emails may be missing.
- **Driver price overrides (implemented):** Differing price logs a "Fuel price changed by driver" exception; exception reports email as PDF to the vehicle's Driver user with fallback to the main user.
- **Editable draw/return dates (implemented):** Default to now, driver-settable; no future dates, return can't precede draw, draw can't predate last return. Backdated draw change logs an exception and emails PDF report.
- **Grouped offerings restructure (implemented):** Shared module across all five screens; no DB migration (JSONB). Old-format offerings still display.
- **Loyalty links:** open in new tab; schemeless URLs get `https://` prepended.
- **Pending finalization / card-only (implemented):** ~3,775 imported garages activated with a "pending finalization by garage dealer" flag, displayed as "Active (Pending)". Drivers can refuel there but account refueling is blocked client-side and server-side in the transaction edge function. Dealer finalization = untick flag in Garage Management. Status stays `pending` in DB; listings/driver flow treat flagged garages as active.
- **Garage directory fix:** new pending-finalization column required a column-permissions grant; publishing required to go live.
- **Personal payment method (implemented):** new `personal_card` payment method on transactions records driver-paid fuel (own card/cash) at non-account garages, distinguishable for review/reimbursement. No spending-limit or card checks run for this path; server-side enforcement prevents charging personal payments to a garage account. Choosing Company Card follows the normal flow (PIN, till scan) — the card must be loaded by an administrator.

## Open questions & assumptions

- Zone data must be re-imported in the new three-column format (prior town-based imports won't carry over).
- Should garages receive the full PDF invoice or only a short notice? Should garage copy apply to all frequencies or only "instant"?
- Assumption: garages without an email are skipped; client still receives their invoice.
- Awaiting user confirmation before implementing garage as second invoice recipient.
- Garage-specific loyalty programs to be expanded later; currently link + description only.
- Whether "count + list" offering entries need per-item free-text capture.
- Company Card option at non-account garages assumes a company card will be available; whether drivers should be blocked if none is loaded needs confirmation.