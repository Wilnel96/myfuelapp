# Project memory

## Product intent & audience

- System for managing garage refueling transactions and invoicing.
- Primary actors: garages (service providers) and clients (vehicle owners/operators).
- Core flow: client refuels at a garage → invoice generated → emailed to client.
- Garage profiles store contact details including email address.
- Supports bulk import of garages from Excel (e.g. TotalEnergies), mapped to spreadsheet column headings.
- Fuel pricing is zone-driven: each garage has a "Price Zone" in its info section and inherits its zone's fuel prices.

## Brand personality & voice

- Practical, consultative tone; confirms intent before implementing.

## Visual design & UX direction

- Global design instructions live in `.bolt/prompt` (beautiful, production-worthy, Tailwind + Lucide React, JSX).
- Garage list/table with status indicators (e.g. "pending" badge) for unreviewed imports.
- Fuel Price Update screen lists garages lacking a Price Zone by name, surfacing gaps needing attention.

## Decisions, constraints & rationale

- **Zone-based pricing (implemented):** Zone table stores fuel prices (ULP-93, ULP-95) in cents per litre (e.g. 2195 = R21.95). Garages are priced via a routine that applies their zone's prices; garages without a completed Price Zone get zero prices.
- Price Zone Data Import expects two extra price columns per zone row; import completion automatically applies zone prices to all garages. An "Apply Zone Prices to All Garages" button exists on the Fuel Price Update screen.
- Old Excel-upload price update method was replaced by the zone-driven approach — garages can only get prices from their zone.
- Invoices delivered as PDF attachments via email; sending supports configurable frequency (at least "instant").
- Spreadsheet import populates names/contact details only; other fields blank. Imported garages get status "pending" and default password "123456".
- Garage email addresses may be missing from profiles.

## Open questions & assumptions

- TotalEnergies spreadsheet not yet attached; garage import not run.
- Zone data must be re-imported in the new format (with price columns) after publishing.
- Should garages receive the full PDF invoice or only a short notice?
- Should garage copy apply to all frequencies or only "instant"?
- Assumption: garages without an email are skipped; client still receives their invoice.
- Awaiting user confirmation before implementing garage as second invoice recipient.