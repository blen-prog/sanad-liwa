# SANAD at Liwa

A wheelchair borrowing prototype for Liwa Festival in Al Dhafra. Visitors can check sample availability and reserve a chair. The staff dashboard demonstrates collection, return, and inspection.

[Try the live demo](https://sanad-liwa.blitheriver256.chatgpt.site/)

- **Donors** can submit a wheelchair description, condition, and optional photo. After submitting, they can print a certificate and see a sample voucher.
- **Receivers** can choose preset or custom pickup and return times, find their bookings, and view collection and return instructions.
- **Staff** can review donation offers in the first tab and manage loan collection, return, and inspection in the dashboard tab.

## Run locally

Open `dist/index.html` in a browser, or run `python -m http.server 8000 --directory dist` from the repository root and visit http://localhost:8000.

Availability, pickup details, and reservations are for demonstration. Reservations, donation offers, photos, and review decisions are stored in the current browser. Sample vouchers cannot be redeemed.
