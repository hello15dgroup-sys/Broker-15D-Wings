# Published Empty Legs — Broker Desk

The Broker Suite includes a **Published Empty Legs** desk in the main navigation and iOS feature directory. It reads the public, read-only MTLEG inventory feed from the charter-operators Worker.

Configure `VITE_MTLEG_PUBLIC_API_URL` to the public feed endpoint (default: `https://operator.15dwings.com.ng/api/public/empty-legs`). The feed exposes only opportunities that have been published by ICC and have not expired. The desk lets brokers review route, timing, aircraft, seats and customer price, then open or copy the canonical public listing.

The broker desk does not reserve an aircraft, confirm availability, issue formal offers, accept payment or activate a mission. Customer enquiries continue through the public listing and the operator reconfirms availability before a formal offer.
