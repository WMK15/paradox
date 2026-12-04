# Paradox

Tomorrow is calling. Don't hang up.

A voice-first interactive time-travel experience where conversations across timelines reshape reality. Built for the Twilio Voice AI Hackathon 2026–2027.

Track 2: Voice-First NPC. At the Bracken Relay duty desk, the player answers a real call from tomorrow. Evelyn’s brother has died in a test the player can still change. Saving him changes what Evelyn remembers. Filing the evidence can cost the player the line. Paradox is independent of Aevor.

## Play locally

Use Node.js 24 or newer.

```sh
npm ci
npm run build
npm start
```

Open [the station](http://127.0.0.1:4173/) and choose **Play with text**. Ask Evelyn where Daniel is. Review the routing diagram and try moving him to the annex. Confirm the setting, check the new bulletin and ask the same question again. Open the comparison ledger, turn over the waiver, then decide who should hold the proof.

Use **Flat view** for the same desk and controls without WebGL. The shift and its receipts are available after reloading the same browser. Browser text always uses authored replies and does not call the model provider. Run `npm test` to check the story, storage and simulated Twilio flow. `npm run dev` serves the development build.

## Test a real call

1. Set up a funded Twilio account with an outbound voice number and enable Conversation Relay in Voice Settings. Use a number whose recipient has agreed to the test.
2. Run one persistent Node instance behind public HTTPS and a proxy that passes WebSocket upgrades. Give the instance a writable persistent disk for SQLite. Set `HOST=0.0.0.0` if the hosting environment needs it.
3. Copy `.env.example` to `.env` or use the host’s environment settings. Set `PUBLIC_ORIGIN` and `TWILIO_PUBLIC_URL` to the same canonical HTTPS origin. Configure the Twilio account SID, auth token and E.164 sender. Add consenting, callable test destinations in `TWILIO_ALLOWED_TO` and generate a separate random `TWILIO_RATE_SECRET` of at least 32 characters. The Calls API supplies the signed answer and status routes.
4. Set `OPENAI_API_KEY` and `PARADOX_MODEL` for model-assisted recognition on signed phone calls only. Choose an enabled model that supports Chat Completions JSON responses. The model can select an authored topic. It cannot invent a fact, change a setting or sign a receipt. Verify a model-assisted handset turn before submitting.
5. Open the HTTPS station, choose **Ring my phone**, enter an approved number and acknowledge the call with 1. Move Daniel while Evelyn is speaking, then ask about him again on that call. Test both custody choices, a dropped call and a late answer before opening the route to judges.

Twilio processes speech on phone calls. If configured, the AI provider classifies transcribed phone speech; typed browser dialogue stays within Paradox. Paradox keeps no call recordings or persistent transcripts. The station stores fictional proof and confirmation receipts for the shift. Browser access expires after 48 hours. Phone attempts, destination rate digests and optional live reply text use memory. A gateway restart preserves the shift but can end active calls. [Twilio onboarding](https://www.twilio.com/docs/voice/conversationrelay/onboarding)

For judge-supplied numbers, configure a separate random `TWILIO_JUDGE_CODE` of at least 20 characters and permitted dialling prefixes in `TWILIO_JUDGE_TO_PREFIXES`. Set the account’s geographic permissions and provide the code only in private judging instructions. The call still needs recipient consent and remains subject to the same caps. Test with a judge-like handset outside the team allowlist before submitting.

The room artwork is original to Paradox. IBM Plex Sans and Mono are distributed under the SIL Open Font License. Copies ship in [the asset licences](public/licenses).

## Design and delivery

- [Product and gameplay](docs/product.md)
- [Narrative](docs/narrative.md)
- [Causal rules and endings](docs/causality.md)
- [Paper playthroughs and pacing](docs/playthroughs.md)
- [Art direction](docs/art-direction.md)
- [Architecture](docs/architecture.md)
- [Telephone play](docs/voice.md)
- [Delivery and quality](docs/delivery.md)
- [Contributor instructions](AGENTS.md)

The browser story is playable. Live handset testing, deployment and the consented demo video are release gates. Devpost lists submission by 17:00 Pacific on 25 January 2027 and judging through 17:00 Pacific on 16 February 2027. [Official rules](https://twilio.devpost.com/rules) · [Delivery and quality](docs/delivery.md#submission-and-availability)
