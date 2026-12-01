# Architecture

Proposed modular monolith: Next.js App Router, strict TypeScript, React Three Fiber and Drei, Blender glTF, Tailwind custom styling, Vercel AI SDK, Twilio Programmable Voice and ConversationRelay, PostgreSQL with Drizzle, Zod, Vitest, Playwright and pnpm. Supabase is a candidate, not selected.

Keep pure causal rules independent of UI, persistence and voice. Next.js handles browser, sessions and webhooks. Prototype Vercel WebSocket support with a full-length call; if duration or compatibility fails, use a small Node WebSocket gateway or self-host Next.js.

Persist sessions, call lifecycle, immutable timeline revisions, validated events, minimal conversation context and discovered evidence. Static story definitions live in version-controlled files. Derive facts from an acyclic graph or explicit truth table. Mutations check expected revision and idempotency key transactionally. Publish committed revisions; reconnect with fresh snapshots.

Model interprets speech and proposes allowed actions; never directly mutates state. Confirm timeline changes. Rebuild character context after revisions, excluding superseded memories.

Validate Twilio signatures, bind calls to authorised sessions and stream short responses. On interruption cancel generation, retain only heard text where supported, discard stale output using turn and revision tokens. Committed actions survive interruptions. Handle silence, disconnection and provider failures.

Benchmark actual calls before choosing model, voice or hosting. Proposed targets: median audible response under 1.2s, p95 under 2s, interruption recovery under 500ms. Not measured.

Consent for outbound calls, signed session access, rate and duration limits, spend monitoring, webhook replay protection, minimal phone and transcript retention, redacted logs, no raw audio retention by default.

References: https://www.twilio.com/docs/voice/conversationrelay and https://vercel.com/docs/functions/websockets.
