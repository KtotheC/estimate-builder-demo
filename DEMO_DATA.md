# Demo data

Every name, price and address in this demo is made up. This file is the single source for the
fake values used in `src/` defaults, test fixtures and the `supabase/migrations/` seed data, so
they stay consistent with each other.

## Companies and people

| Kind | Values |
|---|---|
| Vendor (the company that sends estimates) | Demo Event Services LLC (US), Demo Event Services Ltd (UK) |
| Vendor website | www.example.com |
| Vendor US address | 123 Example Avenue, Suite 100, Springfield, WA 98000 |
| Vendor UK address | Demo Event Services Ltd, 1 Example Street, Exampletown, EX1 2MP, Tel: 01632 960000 |
| UK legal footer | Registered no: 00000000 · Registered Office 1 Example Street, Exampletown · VAT No: GB 000 0000 00 |
| Clients | Acme Events (default demo client, id `acme-events`), Globex Corporation, Initech Conferences |
| Client billing address | Acme Events Inc., Attn: Accounts Payable, 100 Example Street, Springfield, WA 98000 |
| Venues | Lakeside Convention Center, Harbor Expo Hall, Riverside Pavilion |
| Shows / projects | Acme Spring Summit, Globex Partner Expo, Initech Dev Days |
| Staff | Jordan Lee, Sam Patel, Alex Rivera (emails `firstname@example.com`) |
| Reviewer account | reviewer@example.com |

## Rate card: labor (per day, TR rate = OS rate)

| Role | US (USD) | UK (GBP) |
|---|---|---|
| Technician | 800 | 600 |
| Lead Technician | 950 | 700 |
| Network Technician | 900 | 650 |
| Network Lead | 1000 | 750 |
| VIP Support Technician | 900 | 650 |
| VIP Support Lead | 1000 | 750 |
| Project Manager | 1100 | 800 |

Planning rates (per day): pre-event config 1000 / 750, project management 900 / 680,
inventory 850 / 640, reconciliation 850 / 640 (US / UK).

## Expenses

| Expense | Basis | US (USD) | UK (GBP) |
|---|---|---|---|
| Transportation | per person | 700 | 450 |
| Meals | per day | 65 | 45 |
| Lodging | per night | 180 | 140 |

## Rental equipment (unit price)

Generic names only: no brands or model numbers.

| Item | US (USD) | UK (GBP) |
|---|---|---|
| Color Printer (11x17) | 650 | 500 |
| Wi-Fi Access Point | 400 | 300 |
| 10-port Switch | 120 | 90 |
| 24-port Switch | 260 | 200 |
| 48-port Switch | 300 | 230 |
| Fibre Aggregation Switch | 450 | 340 |
| Copper Aggregation Switch | 300 | 230 |
| Server Rack (Large) | 24000 | 18000 |
| Server Rack (Medium) | 16000 | 12000 |
| Server Rack (Small) | 12000 | 9000 |
| Edge Rack (Large) | 6000 | 4500 |
| Edge Rack (Small) | 3500 | 2600 |
| Wi-Fi Controller | 2500 | 1900 |
| Firewall Kit | 3000 | 2300 |
| SD-WAN Appliance Pair | 2800 | 2100 |
| SD-WAN Appliance (Medium) | 900 | 680 |
| SD-WAN Appliance (Small) | 450 | 340 |
| Branch Router | 200 | 150 |
| Branch Router (Wi-Fi) | 200 | 150 |
| Streaming Encoder Kit | 6500 | 4900 |
| Stackable Switch Rental | 700 | 530 |

Client-specific discounts in the demo: Acme Events gets a 3% event discount.
