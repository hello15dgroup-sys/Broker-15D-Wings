# Broker Worker deployment requirements

The broker mission-link and urgent booking proxy run in the Cloudflare Worker named `broker-15d-wings` (see `wrangler.toml`). The Supabase service-role credential must be configured as a Worker secret on that exact Worker. A frontend environment variable or a secret on another Worker does not populate this runtime.

Required secrets (set in the Cloudflare dashboard for `broker-15d-wings`, or from this repository with Wrangler authenticated to the correct account):

```sh
npx wrangler secret put SUPABASE_URL
npx wrangler secret put SUPABASE_SERVICE_ROLE_KEY
npx wrangler secret put GAS_WEBHOOK_URL
```

The deployment also needs the `BROKER_PORTAL_ORIGINS` variable and `WEATHER_INTELLIGENCE` service binding in `wrangler.toml`. The mission-link endpoint reports the names of missing required Supabase bindings without exposing their values.

After deploying, test:
- `GET /api/v1/weather?lat=6.57737&lon=3.32116&airport_code=LOS` returns normalized central weather data.
- `POST /api/broker/mission-link` with an authenticated broker session reaches mission lookup; expected business responses include `MISSION_NOT_VISIBLE_YET`, `MISSION_ALREADY_LINKED_TO_ANOTHER_BROKER`, or a successful link. It must not return `BROKER_MISSION_BRIDGE_NOT_CONFIGURED`.
