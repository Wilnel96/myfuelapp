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
- Garages have an "Other Offerings" feature stored as flexible JSONB (no schema change per change), restructured into four grouped headings:
  - **Food & Beverages:** Convenience Shop, Branded Convenience Store, Takeaways, Branded Takeaways, Bakery, Coffee Bean to Cup, plus Specialty Offerings (tick + enter count, items listed under the heading).
  - **Toilet Facilities:** Free Toilets, Disability Facilities, Baby Change Facilities.
  - **Other Facilities:** ATM, Carwash, LPG Gas Exchange, Paraffin, Other (count + list).
  - **Loyalty:** program list with name, "How it works" link (e.g. TotalEnergies Club card site) for explanation/registration, and a short description (e.g. bus drivers get R30 free shop spend). Garage-specific loyalty expansion deferred.

## Brand personality & voice

- Practical, consultative tone; confirms intent before implementing.

## Visual design & UX direction

- Global design instructions live in `.bolt/prompt` (beautiful, production-worthy, Tailwind + Lucide React, JSX).
- Offerings now render as four grouped headings in editors (garage portal, admin Garage Management) and all three directories (client, desktop, driver mobile). Loyalty entries show clickable "How it works" links plus description text.
- Count-based offering items (Specialty/Other/Loyalty) display entered items beneath their heading.
- Client directory supports filtering and search by offering names, including loyalty program names (e.g. "eBucks", "bakery", "ATM").
- Garage list/table with status indicators (e.g. "pending" badge) for unreviewed imports.
- Fuel Price Update screen lists zones with prices, garage counts per zone, and garages lacking a Price Zone.
- Draw/Return Vehicle screens include editable Date & Time fields defaulting to now.
- Shared offerings module, shared editor, and shared display helpers used across all five screens; old-format saved offerings still render.

## Decisions, constraints & rationale

- **Zone-based pricing (implemented):** Prices live in a dedicated zone-price table keyed only on zone. Zone import is exactly three columns: `price_zone`, `ulp93`, `ulp95` (cents per litre; 2195 = R21.95).
- Importing zone data automatically prices all garages from their Price Zone; garages without a completed Price Zone get zero prices. "Apply Zone Prices to All Garages" button on Fuel Price Update screen. CSV template download provides the three-column format.
- Invoices delivered as PDF attachments via email; configurable send frequency (at least "instant").
- Garage spreadsheet import populates names/contact details only; imported garages get status "pending" and store credentials securely (no plaintext defaults). Garage emails may be missing.
- **Driver price overrides (implemented):** Drivers can edit fuel price on the purchase screen; a differing price logs a "Fuel price changed by driver" exception (garage, recorded price, entered price, litres, total).
- Exception reports email as PDF to the vehicle's Driver user, falling back to the main user; trigger fires for every new exception row.
- **Editable return date (implemented):** Defaults to now, driver-settable; validation: no future dates, not before draw date. Usage checks use the chosen time; feeds reports/statements.
- **Editable draw date (implemented):** Defaults to now, for backdated capture. Validation: no future dates; cannot predate the vehicle's last return (blocked with message). Changing it away from "now" logs a "Vehicle draw date/time changed by driver" exception and emails the PDF report via standard routing.
- **Grouped offerings restructure (implemented):** Replaced flat loyalty-only checkbox model with the four grouped headings via a shared offerings module/editor/display helpers, rewired across all five screens. No DB migration (JSONB storage). Loyalty implemented as structured list (name + link + description) rather than just a count, since the link enables "how it works / register" — deviated from user's "enter the number" for Loyalty with explanation. Old-format offerings still display. Build passed.

## Open questions & assumptions

- TotalEnergies spreadsheet not yet attached; garage import not run.
- Zone data must be re-imported in the new three-column format (prior town-based imports won't carry over).
- Should garages receive the full PDF invoice or only a short notice?
- Should garage copy apply to all frequencies or only "instant"?
- Assumption: garages without an email are skipped; client still receives their invoice.
- Awaiting user confirmation before implementing garage as second invoice recipient.
- Loyalty links need real URLs from garages (e.g. TotalEnergies Club site); user to supply or garages to fill in.
- Garage-specific loyalty programs to be expanded later for programming purposes; system currently supports link + description only.
- Whether "count + list" entries need per-item free-text capture or just displayed lists is implied by current implementation; confirm if granular item editing is wanted.