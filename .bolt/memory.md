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
- Garages have an "Other Offerings" feature (flexible JSONB list, no schema change needed per offering) — now includes "Loyalty Program" (checkbox + program name, e.g. eBucks, Smart Shopper), reflecting that oil companies run inhouse or partner loyalty programs.

## Brand personality & voice

- Practical, consultative tone; confirms intent before implementing.

## Visual design & UX direction

- Global design instructions live in `.bolt/prompt` (beautiful, production-worthy, Tailwind + Lucide React, JSX).
- Garage list/table with status indicators (e.g. "pending" badge) for unreviewed imports.
- Fuel Price Update screen lists zones with prices, garage counts per zone, and garages lacking a Price Zone.
- Draw Vehicle and Return Vehicle screens include editable Date & Time fields defaulting to now.
- Offerings appear as checkbox + name input in editors (garage portal, admin Garage Management); displayed with labels in client garage directory/details, desktop garages directory, and driver mobile garage directory; client directory supports filtering and search by loyalty program name.

## Decisions, constraints & rationale

- **Zone-based pricing (implemented):** Prices live in a dedicated zone-price table keyed only on zone. Zone import is exactly three columns: `price_zone`, `ulp93`, `ulp95` (cents per litre; 2195 = R21.95).
- Importing zone data automatically prices all garages from their Price Zone; garages without a completed Price Zone get zero prices. "Apply Zone Prices to All Garages" button on Fuel Price Update screen. CSV template download provides the three-column format.
- Invoices delivered as PDF attachments via email; configurable send frequency (at least "instant").
- Garage spreadsheet import populates names/contact details only; imported garages get status "pending" and store credentials securely (no plaintext defaults). Garage emails may be missing.
- **Driver price overrides (implemented):** Drivers can edit fuel price on the purchase screen; a differing price logs a "Fuel price changed by driver" exception (garage, recorded price, entered price, litres, total).
- Exception reports email as PDF to the vehicle's Driver user, falling back to the main user; trigger fires for every new exception row.
- **Editable return date (implemented):** Defaults to now, driver-settable; validation: no future dates, not before draw date. Usage checks use the chosen time; feeds reports/statements.
- **Editable draw date (implemented):** Defaults to now, for backdated capture. Validation: no future dates; cannot predate the vehicle's last return (blocked with message). Changing it away from "now" logs a "Vehicle draw date/time changed by driver" exception and emails the PDF report via standard routing.
- **Loyalty Program offering (implemented):** Added to the Other Offerings model as checkbox + free-text program name across garage portal editor, admin garage form, and all three directory displays. No DB migration — offerings stored as flexible JSON field. Directory filter and search cover program names.

## Open questions & assumptions

- TotalEnergies spreadsheet not yet attached; garage import not run.
- Zone data must be re-imported in the new three-column format (prior town-based imports won't carry over).
- Should garages receive the full PDF invoice or only a short notice?
- Should garage copy apply to all frequencies or only "instant"?
- Assumption: garages without an email are skipped; client still receives their invoice.
- Awaiting user confirmation before implementing garage as second invoice recipient.
- Loyalty programs only appear in directories once garages fill in the program name on their profile; user may want pre-population of known oil-company programs later.