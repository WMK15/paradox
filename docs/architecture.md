# Architecture

The first build uses a single Node 24 process, a Vite and Three.js browser interface and SQLite on a persistent volume. The server owns both the story commands and the Conversation Relay socket. This keeps a committed revision and its phone notification in one process for the handset test. The browser refetches signed-session snapshots with modest polling. The managed stack below remains a candidate if tested capacity requires it.

## Story authority

Start with one shared TypeScript story module and one durable store. The story module derives Daniel’s fate, proof variants and ending from the [causal tables](causality.md). It has no browser, provider, model or database dependency. Version the authored definitions with the story so a deployment cannot silently change an open session’s rules.

The browser confirmation is the single command entry point. A valid confirmed command and its idempotency receipt commit in one transaction. The transaction also records either a changed revision and its proof snapshot or a terminal custody decision. Use the revision for world identity and an increasing event sequence plus phase for freshness, including Seal at the same revision. Every client uses authoritative snapshots. Compare event sequences before applying updates so a delayed response cannot restore older proof. On reconnect or a stale confirmation, refetch before offering a new confirmation.

Store room sessions, call attempts, accepted actions, current phase, immutable proof and the ending. Store which authored evidence the player opened if needed to restore the desk. Keep bounded, current-revision dialogue context in memory. Leave persistent raw speech, transcripts and player-authored quotations out of the proof archive. Use session expiry and short operational retention, with retention and production provider settings verified before inviting the public.

## Browser and call

The browser serves the room, readable evidence and confirmed controls. The voice gateway owns the active, authenticated socket and fences output by call attempt, socket generation, event sequence, phase, revision and turn. Both read from the store. Deliver committed changes promptly to both surfaces. For the first slice, use a lightweight refresh signal with a bounded snapshot check to recover missed notices. Prove handset and room timing before adding infrastructure. The browser can advance independently of transport setup, with the first or resumed call selecting facts from the latest Open revision.

Natural speech and typed dialogue use the same bounded intent and response rules. The model can identify an intention or phrase a connecting line. It has no command permission. Evelyn’s facts, signature beats and endings are authored. Replace her context on a changed revision and handle Release as a terminal transport action. Follow the [telephone play specification](voice.md) for Twilio event handling, interruption, handset acknowledgement and recovery.

## Provisional stack

| Part | Starting plan and decision |
| --- | --- |
| Web | Next.js App Router, strict TypeScript and a DOM-first desk. React Three Fiber and Drei are candidates for the fixed scene. Blender to glTF for original room assets. Keep the flat view on the same controls and state. |
| Storage | PostgreSQL with Drizzle, plus Zod at input boundaries. Select the managed service after measuring voice and browser access from the intended hosting region. Supabase remains a candidate. |
| Voice | Twilio Programmable Voice with Conversation Relay. Start with a small persistent Node gateway for the call window. The web app can still run on Vercel. Reconsider a single Vercel deployment only after account-specific duration and full handset tests. Select the model and speaking voice on test calls. |
| Verification | Plan Vitest for the causal table and commit guards, Playwright for keyboard and browser sessions, and real handsets for Twilio. Use pnpm if the application phase keeps this stack. |

Gate work on one genuine call, one confirmed assignment change and one shared revision receipt. Check actual call constraints, interruption, reconnection, secure binding, concurrent sessions and costs before expanding the scene or content. [Delivery and quality](delivery.md)
