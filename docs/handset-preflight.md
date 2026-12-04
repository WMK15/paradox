# Live handset preflight

## First call

Use one consenting handset. On the Twilio account, confirm billing, an eligible voice-enabled sender and Conversation Relay access. The account owner accepts the Voice AI terms. Enable only geographic destinations needed for this test. If an eligible number already exists, reuse it; a separate TwiML application is not needed for this outbound flow.

Start the existing Node server behind a temporary HTTPS tunnel that forwards WebSocket upgrades. Set `PUBLIC_ORIGIN` and `TWILIO_PUBLIC_URL` to the same HTTPS origin, with no path. In private environment settings, set `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_FROM`, `TWILIO_ALLOWED_TO` to the consenting handset, and an independent random `TWILIO_RATE_SECRET` of at least 32 characters. Use no judge code and leave both model values unset for the first call. Never paste credentials into the repo, a log, or chat. Do not point an ingress proxy at anything but this server.

Open the HTTPS build. Choose **Ring my phone**, answer, and press **1**. Ask about Daniel. Confirm Annex using the station controls while the call stays open, then ask Evelyn again. Verify that her answer and the bulletin change without redialling. Interrupt a line once, then check that Release ends the call. If voice does not connect, inspect Twilio's Call Log and Debugger rather than retrying calls blindly.

## Judging host

The Render Blueprint is an optional paid setup, not an active deployment. It runs one Node service with a persistent SQLite disk. Deploy it in text-only mode first, set `PUBLIC_ORIGIN` to the assigned HTTPS hostname, and confirm that an in-progress shift survives a restart. Never use a temporary hostname for judging.

After the handset test, configure the same public origin as `TWILIO_PUBLIC_URL`, load the provider secrets using the host dashboard and repeat the call through the actual host. For a judge-provided number use the private judge code and restricted geographic prefixes described in the README. Keep any budget limits and provider monitoring in place before enabling model-assisted calls. Avoid redeploying mid-call. Verify that someone outside the team's outbound allowlist can follow the private judge instructions successfully before submitting.

The funding promo expires at submission, **26 January 2027, 01:00 UK**. Keep the deployment and call balance available through **17 February 2027, 01:00 UK**, when judging ends.

[Twilio setup](https://www.twilio.com/docs/voice/conversationrelay/onboarding) · [Official contest rules](https://twilio.devpost.com/rules) · [Render WebSockets](https://render.com/docs/websocket) · [Render disks](https://render.com/docs/disks)
