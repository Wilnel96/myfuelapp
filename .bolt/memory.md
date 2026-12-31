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
- Garages have an "Other Offerings" feature stored as flexible JSONB, structured into four grouped headings:
  - **Food & Beverages:** Convenience Shop, Branded Convenience Store, Takeaways, Branded Takeaways, Bakery, Coffee Bean to Cup, plus Specialty Offerings (tick + enter count).
  - **Toilet Facilities:** Free Toilets, Disability Facilities, Baby Change Facilities.
  - **Other Facilities:** ATM, Carwash, LPG Gas Exchange, Paraffin, Other (count + list).
  - **Loyalty:** list with name, "How it works" website link, and short description.

## Brand personality & voice

- Practical, consultative tone; confirms intent before implementing.

## Visual design & UX direction

- Global design instructions live in `.bolt/prompt` (Tailwind + Lucide React, JSX).
- Offerings render as four grouped headings in editors and all three directories; loyalty entries show "How it works" links (external-link icon, opens in new tab) plus description text.
- Count-based offering items display entered items beneath their heading.
- Client directory supports filtering/search by offering names, including loyalty program names.
- Garage list/table with status indicators (e.g. "pending" badge) for unreviewed imports.
- Fuel Price Update screen lists zones with prices, garage counts per zone, and garages lacking a Price Zone.
- Draw/Return Vehicle screens include editable Date & Time fields defaulting to now.
- Shared offerings module/editor/display helpers used across all five screens; old-format saved offerings still render.

## Decisions, constraints & rationale

- **Zone-based pricing (implemented):** Zone-price table keyed only on zone; import exactly three columns: `price_zone`, `ulp93`, `ulp95` (cents per litre). Importing auto-prices all garages from their Price Zone; garages without a completed zone get zero prices. "Apply Zone Prices to All Garages" button; CSV template download available.
- Invoices delivered as PDF attachments via email; configurable send frequency (at least "instant").
- Garage spreadsheet import populates names/contact details only; imported garages get status "pending" and store credentials securely (no plaintext defaults). Garage emails may be missing.
- **Driver price overrides (implemented):** Differing price logs a "Fuel price changed by driver" exception; exception reports email as PDF to the vehicle's Driver user with fallback to the main user; trigger fires per new exception row.
- **Editable draw/return dates (implemented):** Both default to now, driver-settable. No future dates; return can't precede draw; draw can't predate last return (blocked with message). Backdated draw change logs a "Vehicle draw date/time changed by driver" exception and emails the PDF report.
- **Grouped offerings restructure (implemented):** Shared module across all five screens; no DB migration (JSONB). Loyalty implemented as structured list (name + link + description) rather than a count. Old-format offerings still display. Build passed.
- **Loyalty link handling (implemented):** "How it works" links open the garage's website in a new browser tab from all display surfaces. If a URL was saved without a scheme (e.g. `www.totalenergies.club`), the system now prepends `https://` automatically so the link works; full `https://` URLs already worked. Requires publishing the new build and a page refresh to be live.

## Open questions & assumptions

- Zone data must be re-imported in the new three-column format (prior town-based imports won't carry over).
- Should garages receive the full PDF invoice or only a short notice?
- Should garage copy apply to all frequencies or only "instant"?
- Assumption: garages without an email are skipped; client still receives their invoice.
- Awaiting user confirmation before implementing garage as second invoice recipient.
- Garage-specific loyalty programs to be expanded later; system currently supports link + description only.
- Whether "count + list" entries need per-item free-text capture is implied by current implementation; confirm if granular item editing is wanted.