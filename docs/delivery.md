# Delivery and quality

## Hackathon review

The project brief gives all five criteria equal weight and lists technological implementation as the first tie-breaker. The assessment below is based on the design. A judge-facing claim needs the evidence in its row.

| Criterion | Weight | Assessment | Evidence to show |
| --- | ---: | --- | --- |
| Technological implementation | 20% | The key dependency is a real phone call that stays coherent while authoritative state changes in the browser. An interruption or a stale response could expose the join. | Show a real Twilio call, a natural interruption and a confirmed assignment change. The same call continues as the proof tray updates and Evelyn answers from the new revision. Keep a redacted trace of one call, one accepted action and one published revision. Measure the latency and recovery gates in the voice plan. |
| Design | 20% | The proof tray can teach cause and effect with very little interface. A legible receipt and believable character response matter more than visual complexity. | Let a first-time player find the assignment control and identify which document changed. Show the same essential actions and evidence through keyboard navigation and the text presentation. Verify that the player can explain the cost of Release before choosing it. |
| Potential impact | 20% | The case is stronger for short narrative games and escape-room audiences than for a broad product market. Its value depends on the phone making players feel directly responsible for a person. | Ask players what they tried to save, whether they would replay for another outcome, and what changed because the voice was on their phone. Record counts and anonymised observations from the playtest. Limit impact claims to that sample. |
| Innovation | 20% | The interesting mechanic is questioning a character whose memory changes during the conversation. A phone call plus a document viewer would leave that claim unproven. | Ask Evelyn about Daniel, move him to the Annex, then ask the same question on the same call. Pair her different answer with the superseded and current proof sheets. Show that she cannot recover the first memory even when the player still can. |
| Presentation | 20% | The signature moment can fit in the opening minute. Conveying the ethical cost of the ending in the time remaining is the harder edit. | Use one uninterrupted before-and-after sequence, caption the phone dialogue and make the Release receipt readable. Finish with the playable link, the repository link and a short account of how Twilio, the story rules and the room connect. |

## Release gates

| Target | Demonstrate before advancing |
| --- | --- |
| 7 December 2026 | One opted-in call to a real handset. Evelyn can be interrupted and can change her account after one confirmed assignment change while the proof tray replaces one sheet. Run one full-length rehearsal and test the text route on the same story. Choose a voice host and either keep fixed-perspective 3D or switch to the fixed-view 2D workstation based on the voice and room gates. |
| 14 December | Review every reachable causal configuration and both Seal choices. Read the opening, reversal, hints and ending beats aloud. Paper-play the prescribed recovery paths and fix any clue that relies on guessing a rule or remembering an interrupted line. |
| 28 December | Complete the entire playable story via a real call and through the accessible text path. Exercise each ending and both codas of **For the Record**, with the corresponding evidence and room state. |
| 4 January 2027 | Freeze features. Confirm that two simultaneous sessions remain independent, that retries are safe and that a reconnect resumes the saved revision. |
| 11 January | Run blind external playtests. Aim for ten consenting first-time players across target devices, including keyboard-only and phone-unavailable attempts. A playtest shortfall stays visible in the release evidence. |
| 18 January | Fix comprehension, call and accessibility failures. Re-run the full journey after each fix to a required gate. |
| 22 January | Rehearse from a clean browser and supported handset, test from outside the development environment, and prepare links, entry copy, setup instructions and the public video. Verify the live demo operating budget beyond submission. |
| 25 January | Submit with time to recheck published links before the listed deadline. Keep the service available for judging and assign team ownership for call availability and spend checks. |

### Test evidence

- Check every causal row, both directions of each reversible change, duplicate and stale confirmations, client refresh, narrator knowledge resets and the final receipt. Confirm that the local archive still shows an older sheet with its original revision. After Seal, a repeated request returns the original result and cannot replay the decision.
- Use the real Twilio path for no answer, a natural interruption, a first answer after a revision changed, a call dropped before confirmation, a call dropped after a confirmed revision and a call dropped around Seal. Verify that a dropped call with the session in progress can be recovered without a duplicate mutation and that a sealed session recovers through its room and receipt. Test an invalid or missed handset acknowledgement, rejected webhook signatures, simultaneous sessions and destination or rate limits. Repeat with a second supported handset or carrier, at least two distinct speaking voices and ordinary room noise. Keep aggregate timings and observations with no private call audio or phone numbers.
- Ask each first-time player immediately after Seal what happened to Daniel, what happened to the line and why that was their outcome. For a ten-person pilot, the proposed release targets are at least eight unaided completions in 20 minutes, at least eight accurate accounts of the cause and Seal consequence, and zero blockers in evidence, confirmation or recovery. Treat the sample as a usability check. Record completion time, hint requests, call recovery, the redacted explanation, and replay interest.
- On mobile, with keyboard only, with reduced motion enabled and with WebGL unavailable, verify that a player can reach both controls, compare proof sheets, understand the trade-off, confirm and read the ending. Test in background and foreground while the same phone is used for the call. Use supported phone and browser combinations in the demo instructions.

## Scope cuts

Make cuts in this order if a release gate is at risk.

1. Simplify non-interactive desk props, material details and optional sound effects. Keep the receipt, revision change, focus treatment and restrained call cue.
2. Replace animated switch detents and the moving proof feed with a static visual update. Keep the fixed framing, direct object selection and close-readable evidence.
3. Replace the 3D room with the fixed-view 2D workstation if mobile performance, legibility or production time still fails. Preserve the same prop positions, clue access, controls, proof variants and character response.
4. Narrow open conversation to authored topics, with intent recognition for natural paraphrases and short in-character redirects. Keep grounding in the current revision, interruption, callback or resume and the accessible text route.

The release minimum is one complete story, one Evelyn voice over a real eligible Twilio call, a same-call revision with visible evidence and altered recall, both reversible controls, all three endings, and recovery and access paths. Treat a missing release minimum as a failed gate.

## Demo

Target 2 minutes 45 seconds. Use a team member’s explicitly consented public demo take on the deployed service, with separate screen and audio capture. Keep service-side call recording disabled. Keep the real phone proof visible while leaving out phone numbers. Captions should preserve the contrast between Evelyn’s two accounts.

| Time | What the audience sees and hears |
| --- | --- |
| 0:00–0:20 | Open on the station and the actual ringing phone. Identify the player as duty operator. Evelyn, calling from tomorrow, asks about her brother Daniel. |
| 0:20–1:05 | Show the chamber assignment and the current proof sheet. Interrupt Evelyn with a natural question, then confirm **Annex** on the station. Keep the same phone connection visible across the change. Ask where Daniel is and hear her new answer. |
| 1:05–1:50 | Compare the original and current proof. Read Daniel's handwritten request, “Please put it in the book.” Show what Hold and Release do, then confirm Release. Let the phone fall quiet and finish on the independent filing receipt. |
| 1:50–2:45 | Show the accessible text route and the entry point. Briefly trace one causal revision from browser confirmation to the changed proof and Evelyn's refreshed context. Put the playable demo and repository links on screen. |

If the presentation call fails, show the previously captured real call and label it as recorded. Let the judge open the text route as a playable fallback and keep the real phone route available for a retry.

## Submission and availability

The [Devpost event listing](https://devpost.com/hackathons?challenge_type%5B%5D=online&managed_by_devpost_badge=1) lists the Twilio Voice AI Hackathon from 1 December 2026 to 25 January 2027. The existing project brief records a cutoff of 17:00 Pacific on 25 January (01:00 GMT on 26 January) and judging through 16 February 2027. The event listing confirms the submission day. Verify the cutoff time, judging end date, exact criteria, tie-breaker, track and credit terms against the full official rules before relying on them.

- Submit for Track 2, Voice-First NPC, with working eligible Twilio voice integration, a playable URL and usable dial-in or web-triggered outbound calling instructions. Make the demo free to access through the judging window. Publish supported destinations and any carrier charges a dial-in user could incur.
- Keep the GitHub repository public with its detectable MIT licence, setup instructions, project description and a concise data-use explanation. Include a public YouTube video under three minutes as specified in the brief. Use original or licensed text, voices, fonts, art and audio with provenance. Paradox uses independent assets and story material. Keep Aevor and Calgwin materials outside the repository and demo.
- The earlier brief lists $25 in Twilio credits, a 22 January deadline at noon Pacific, a processing pause from 23 December to 4 January and expiry at submission. Verify those terms before applying. Calculate judging costs separately using the chosen destinations, funded number, Twilio voice and relay minutes, model and hosting costs. Confirm rate limits, spending limits and who can restore service after caps or failures before publishing.

## Risks to resolve

| Risk | Decide with evidence |
| --- | --- |
| Telephony availability and cost | Verify allowed destinations, verified-caller limitations, one full call from a judge-like device, two concurrent sessions and funded capacity through judging. Keep the support path visible if an eligible player cannot connect. |
| Latency or revision drift | Match call and browser revision in test traces and measure what the handset actually plays, especially after an interruption or mid-sentence change. Apply the hosting decision in the voice plan before content polish. |
| Room scope | Prove the proof-tray swap at final viewer scale before modelling background props. Use the cut order if the scene fails the loading or accessibility gate. |
| Emotional clarity | Check whether uncoached players can distinguish saving Daniel from getting his evidence filed and whether the call loss lands as a deliberate cost. Tighten the authored beats and prop labels if either answer is unclear. |
| Submission eligibility | The detailed rules, phone routes, provider and budget are open. Reconfirm the live path, supported destinations and precise time windows before entering. |

[Product and gameplay](product.md) · [Narrative](narrative.md) · [Causality](causality.md) · [Paper playthroughs](playthroughs.md) · [Art direction](art-direction.md) · [Voice plan](voice.md)
