# Project memory

## Product intent & audience

- System for managing garage refueling transactions and invoicing, plus vehicle/driver management.
- Primary actors: garages (service providers), clients (vehicle owners/operators), and drivers (vehicle users).
- Core flow: client refuels at a garage → invoice generated → emailed to client.
- Garage profiles store contact details including email address.
- Supports bulk import of garages from Excel (e.g. TotalEnergies), mapped to spreadsheet column headings.
- Fuel pricing is zone-driven: each garage has a "Price Zone" and inherits its zone's fuel prices.
- Drivers log refuel purchases and may override the fuel price; overrides are tracked as exceptions.
- Vehicles are drawn and returned by drivers; return date/time and usage are recorded and checked.

## Brand personality & voice

- Practical, consultative tone; confirms intent before implementing.

## Visual design & UX direction

- Global design instructions live in `.bolt/prompt` (beautiful, production-worthy, Tailwind + Lucide React, JSX).
- Garage list/table with status indicators (e.g. "pending" badge) for unreviewed imports.
- Fuel Price Update screen lists zones with prices, garage counts per zone, and garages lacking a Price Zone.
- Return Vehicle screen includes an editable Return Date & Time field defaulting to now.

## Decisions, constraints & rationale

- **Zone-based pricing (implemented):** Prices live in a dedicated zone-price table keyed only on zone. Zone import is exactly three columns: `price_zone`, `ulp93`, `ulp95` (cents per litre; 2195 = R21.95). Town/Magisterial District/Province columns were removed per user request.
- Importing zone data automatically prices all garages from their Price Zone; garages without a completed Price Zone get zero prices. "Apply Zone Prices to All Garages" button exists on the Fuel Price Update screen.
- Old Excel-upload price update method replaced by zone-driven approach — garages can only get prices from their zone.
- A "Download CSV template" button on the import screen provides the three-column format.
- Invoices delivered as PDF attachments via email; sending supports configurable frequency (at least "instant").
- Garage spreadsheet import populates names/contact details only; imported garages get status "pending" and store credentials securely (no plaintext defaults).
- Garage email addresses may be missing from profiles.
- **Driver price overrides (implemented):** Drivers can edit the fuel price on the purchase screen. If the entered price differs from the garage's recorded price for that fuel type, a "Fuel price changed by driver" exception is logged (garage, recorded price, entered price, litres, total).
- Exception reports route to the vehicle's Driver user, falling back to the main user if no Driver user exists. The email trigger fires for every new exception row and attaches a PDF report.
- **Editable return date (implemented):** The Return Vehicle screen defaults return date/time to now but lets the driver set the actual return time. Validation: no future dates, not before draw date. Usage/km-per-time checks use the chosen time to avoid false suspicious-activity warnings; stored return time feeds reports/statements.

## Open questions & assumptions

- TotalEnergies spreadsheet not yet attached; garage import not run.
- Zone data must be re-imported in the new three-column format (any prior town-based imports won't carry over).
- Should garages receive the full PDF invoice or only a short notice?
- Should garage copy apply to all frequencies or only "instant"?
- Assumption: garages without an email are skipped; client still receives their invoice.
- Awaiting user confirmation before implementing garage as second invoice recipient.