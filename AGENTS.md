# Contributor instructions

Paradox is one refined voice-first game, independent of Aevor. Read docs before implementing.

## Design
No AI dashboard aesthetics, decorative pills, eyebrows, redundant subheadings, generic gradients, glassmorphism, glowing orbs, excessive cards, Claude-style editorial serif fonts, em dashes in authored copy, or decorative slash-separated slogans such as CREATE / EXPLORE / DISCOVER. Ordinary paths and mathematical notation are exempt. Use restrained industrial sans typography, functional spacing, accessible controls and purposeful motion. No fake waveforms. Every element must serve the experience.

## Engineering
Strict TypeScript. Keep causal rules independent of UI and providers. Validate inputs; models propose actions but never directly mutate reality. Atomic, idempotent state changes. No unnecessary dependencies or features. Protect phone numbers and secrets. Test real calls, not just mocks. No Aevor code or Calgwin lore.

## Git
Focused Conventional Commits with imperative subjects. Separate unrelated changes. Never commit credentials, private recordings or unlicensed assets. Document decisions and unresolved risks. Do not claim tests passed unless run.
