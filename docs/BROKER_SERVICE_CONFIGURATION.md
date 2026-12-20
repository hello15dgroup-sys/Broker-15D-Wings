# Broker Worker service configuration

The broker Worker must have the following Cloudflare secrets configured in the **broker-15d-wings** Worker environment.

| Secret | Used by | Required |
|---|---|---|
| `SUPABASE_URL` | Broker authentication, mission bridge, mail identity, booking ownership | Yes |
| `SUPABASE_SERVICE_ROLE_KEY` | Server-side Supabase lookups and controlled mission linking | Yes |
| `GAS_WEBHOOK_URL` | Premium Mail Studio delivery relay | Yes for sending email |

Set them from the repository root:

```sh
npx wrangler secret put SUPABASE_URL
npx wrangler secret put SUPABASE_SERVICE_ROLE_KEY
npx wrangler secret put GAS_WEBHOOK_URL
```

Wrangler prompts for each value. Do not put these values in `wrangler.toml`, frontend environment variables, source files, screenshots, or the broker dashboard.

The urgent booking API defaults to `https://urgent.15dwings.com.ng`. It can be overridden with the non-secret Worker variable `URGENT_BOOKING_API_URL`. The standard booking API remains `https://bookingapi.15dwingsltd.workers.dev`.

After setting secrets, deploy the Worker:

```sh
npx wrangler deploy
```

Then sign in to `https://broker.15dwings.com.ng`, open **CRM & Sales Desk → Mail Studio**, and use **Check again** in the Service connections panel.

The diagnostic endpoint `GET /api/system/config` exposes only configuration booleans and fixed API base URLs. It never returns secret values. The broker app cannot create or reveal Cloudflare secrets; only an authorised Worker administrator can do that.

## Booking ownership

The broker booking flow authenticates the current Supabase user server-side. After a booking service creates its mission row, the broker Worker links that mission to the authenticated broker by setting `missions.broker_id`. It refuses to overwrite a mission already linked to another broker. If the upstream mission row is not visible yet, the UI reports that linking is pending rather than creating a duplicate mission.

Urgent API calls are proxied through the broker Worker using an explicit route allowlist. The broker cannot call the upstream payment-authority webhook.

## Experience bookings

The current Experience portal does not yet have a verified booking API contract in this repository. The native broker booking screen therefore shows this as a separate, visibly pending lane. Do not invent availability, pricing, payment, or mission-link endpoints. Enable it only after the Experience API contract is documented and tested.
