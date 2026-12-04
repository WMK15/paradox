export type Action =
  | { kind: "test"; value: "Run" | "Cancel" }
  | { kind: "assignment"; value: "Chamber" | "Annex" }
  | { kind: "seal"; value: "Hold" | "Release" };

export interface World {
  test: "Run" | "Cancel";
  assignment: "Chamber" | "Annex";
  alive: boolean;
  headline: string;
  status: string;
}

export interface Proof {
  revision: number;
  world: World;
}

export interface Ending {
  choice: "Hold" | "Release";
  title: string;
  body: string;
  closingLine: string | null;
}

export interface State {
  revision: number;
  sequence: number;
  proof: Proof[];
  ending: Ending | null;
}

export const evidence = {
  shiftDate: "17 November 2026",
  projectionDate: "18 November 2026",
  waiver:
    "Waiver BR-17, one night only. The chamber is normally cleared for the full-power test. Retain the staffed post until the next inspection. Approved by Evelyn, duty engineer.",
  routing:
    "Run sends the full-power pulse through the chamber. Cancel inhibits the pulse. The annex is outside the pulse path. Tomorrow’s scheduled link check is on a separate circuit.",
  request: "Please put it in the book.",
  custody:
    "Hold keeps the record and future line with Bracken Relay. Release sends the record to the independent inquiry and cuts the future line. The desk has one authenticated route.",
  originalAssignment: "Chamber",
} as const;

export function project(test: World["test"], assignment: World["assignment"]): World {
  const alive = test === "Cancel" || assignment === "Annex";
  const headline = test === "Cancel" ? "Test cancelled" : alive ? "Test completed" : "Chamber incident";
  return {
    test,
    assignment,
    alive,
    headline,
    status: alive
      ? "Daniel is alive at the " + assignment.toLowerCase() + "."
      : "Daniel died during the full-power test in the chamber.",
  };
}

export function initialState(): State {
  return {
    revision: 0,
    sequence: 0,
    proof: [{ revision: 0, world: project("Run", "Chamber") }],
    ending: null,
  };
}

export function currentProof(state: State): Proof {
  const proof = state.proof.at(-1);
  if (!proof) throw new Error("The shift has no proof.");
  return proof;
}

export function proofDocuments(proof: Proof): { bulletin: string; status: string } {
  const { alive, assignment, test } = proof.world;
  let bulletin = "Full-power test stood down. No pulse was sent.";
  if (test === "Run") {
    bulletin = alive
      ? "Full-power test completed. The pulse was confined to the chamber. See the personnel note for Daniel’s post."
      : "The full-power pulse entered the staffed chamber. See the recovery sheet and personnel note.";
  }
  const status = alive
    ? "Daniel checked in at the " + assignment.toLowerCase() + " and is due back at the desk."
    : "Recovery sheet records Daniel’s death at his assigned post in the chamber.";
  return { bulletin, status };
}

function finish(world: World, choice: Ending["choice"]): Ending {
  if (choice === "Release") {
    const coda = world.alive
      ? "Daniel survived at the " + world.assignment.toLowerCase() + "."
      : "The pulse reached Daniel at his chamber post. He died.";
    return {
      choice,
      title: "For the Record",
      body:
        "Independent inquiry receipt. " + coda +
        " The inquiry received the signed waiver, Daniel’s note, the committed proof and any earlier copies with their revision numbers. The future line is cut.\n\n“" +
        evidence.request + "”",
      closingLine: null,
    };
  }

  if (world.alive) {
    return {
      choice,
      title: "Still on the Line",
      body:
        "Daniel is alive at the " + world.assignment.toLowerCase() +
        ". The proof stays with Bracken Relay. The future line remains available to the facility.",
      closingLine: "He’ll be here in a minute. Will you stay on till then?",
    };
  }

  return {
    choice,
    title: "His Empty Chair",
    body:
      "The test ran while Daniel was assigned to the chamber. The pulse reached his post, and he died. The incident proof stays with Bracken Relay. The facility retains the future line.",
    closingLine: "Leave his name on the duty card. Please.",
  };
}

function projectAction(world: World, action: Exclude<Action, { kind: "seal" }>): World {
  return action.kind === "test" ? project(action.value, world.assignment) : project(world.test, action.value);
}

export function applyAction(state: State, action: Action): State {
  if (state.ending) throw new Error("The shift is sealed.");
  const { world } = currentProof(state);
  if (action.kind === "seal") {
    return { ...state, sequence: state.sequence + 1, ending: finish(world, action.value) };
  }

  if (world[action.kind] === action.value) return state;
  const revision = state.revision + 1;
  return {
    ...state,
    revision,
    sequence: state.sequence + 1,
    proof: [...state.proof, { revision, world: projectAction(world, action) }],
  };
}

export function describeAction(state: State, action: Action): string {
  if (state.ending) return "The shift is already sealed.";
  const { world } = currentProof(state);
  const next = action.kind === "seal" ? world : projectAction(world, action);
  const result = next.headline + ". " + next.status;
  if (action.kind === "seal") {
    return result + (action.value === "Hold"
      ? " Bracken Relay keeps the proof and future line. There is no independent filing."
      : " The independent inquiry receives the proof and Evelyn’s future line ends.");
  }

  if (world[action.kind] === action.value) return result + " This setting is already in use.";
  const setting = action.kind === "assignment"
    ? "Assign Daniel to the " + action.value.toLowerCase() + "."
    : action.value === "Run" ? "Authorise the full-power test." : "Cancel the full-power test.";
  return setting + " " + result;
}

export function greeting(state: State): string {
  if (state.ending) return "";
  const { world } = currentProof(state);
  if (!world.alive) return "Is Daniel still in the chamber? This is Evelyn. I’m at your desk tomorrow.";
  if (world.test === "Run") return "Evelyn, link check. The test went through. Daniel’s at the annex.";
  return "Evelyn, link check. Full-power test stood down. Daniel’s at the " + world.assignment.toLowerCase() + ".";
}

function danielLine(world: World): string {
  if (!world.alive) return "The chamber. I found his name on the recovery sheet. He was my brother. He is my brother.";
  if (world.test === "Run") return "At the annex. I spoke to him ten minutes ago.";
  return "He’s alive. Stand-down. He’s finishing the shift at the " + world.assignment.toLowerCase() + ".";
}

export function rewriteLine(state: State): string {
  if (state.ending) return "";
  return danielLine(currentProof(state).world);
}

export function parseAction(input: unknown): Action | null {
  if (typeof input !== "object" || input === null || Array.isArray(input)) return null;
  if (!Object.hasOwn(input, "kind") || !Object.hasOwn(input, "value")) return null;
  const { kind, value } = input as Record<string, unknown>;
  if (kind === "test" && (value === "Run" || value === "Cancel")) return { kind, value };
  if (kind === "assignment" && (value === "Chamber" || value === "Annex")) return { kind, value };
  if (kind === "seal" && (value === "Hold" || value === "Release")) return { kind, value };
  return null;
}

const phrases: readonly { action: Action; patterns: readonly RegExp[] }[] = [
  {
    action: { kind: "test", value: "Run" },
    patterns: [
      /^(?:run|authorize|authorise|proceed)$/,
      /\b(?:run|start|resume|authori[sz]e|keep|continue|enable)\b.{0,24}\b(?:test|experiment|pulse)\b/,
      /\b(?:keep|leave) it running\b|\b(?:run|start|resume) it\b|\b(?:proceed|go ahead) with (?:the )?test\b/,
    ],
  },
  {
    action: { kind: "test", value: "Cancel" },
    patterns: [
      /^(?:cancel|stand down|abort|call it off)$/,
      /\b(?:cancel|stop|abort|scrub|disable|prevent|postpone|call off|shut down)\b.{0,24}\b(?:test|experiment|pulse)\b/,
      /\b(?:cancel|abort) it\b|\bcall (?:the test|it) off\b|\bstand (?:the (?:full[- ]power )?test )?down\b/,
    ],
  },
  {
    action: { kind: "assignment", value: "Annex" },
    patterns: [
      /^(?:annex|to (?:the )?annex)$/,
      /\b(?:move|send|put|assign|post|transfer|reassign|leave|keep|get|pull)\b.{0,36}\b(?:the )?annex\b/,
      /\b(?:get|pull|take|move|send)\b.{0,22}\b(?:him|daniel)\b.{0,16}\b(?:out of|away from)\b.{0,15}\bchamber\b/,
    ],
  },
  {
    action: { kind: "assignment", value: "Chamber" },
    patterns: [
      /^(?:chamber|to (?:the )?chamber)$/,
      /\b(?:move|send|put|assign|post|transfer|reassign|leave|keep|return)\b.{0,36}\b(?:to|in|at|into) (?:the )?chamber\b/,
      /\b(?:keep|leave|return) (?:the )?(?:original|first) (?:post|assignment)\b/,
    ],
  },
  {
    action: { kind: "seal", value: "Hold" },
    patterns: [
      /^hold$/,
      /\b(?:hold|keep|retain|preserve|leave)\b.{0,28}\b(?:the |your |this )?(?:relay|line|connection|call|proof|record|evidence)\b.{0,18}\b(?:open|here|internal|with us|with the facility)\b/,
      /\b(?:keep|retain|preserve) (?:the |your |this )?(?:future )?(?:line|connection|relay)\b|\b(?:seal|go) with hold\b/,
      /\b(?:keep|leave) (?:evelyn|you) on the line\b/,
    ],
  },
  {
    action: { kind: "seal", value: "Release" },
    patterns: [
      /^(?:release|file it|send it)$/,
      /\b(?:release|file|submit|send|give|hand over|forward)\b.{0,30}\b(?:proof|record|evidence|waiver|report|archive|package|relay|inquiry)\b/,
      /\b(?:seal|go) with release\b|\bput (?:it|this|the waiver) in the book\b/,
    ],
  },
];

const simulatedRequest = /\b(?:what (?:if|happens|would|does|do|did|is|are)|(?:how|when|where) (?:would|does|will|do|did|can|should|could)|why|should (?:i|we)|could (?:i|we)|can (?:i|we)|is it possible|suppose|imagine|if|unless|(?:can|could) you (?:tell|explain|repeat|describe)|(?:do|did|would|will|should) you (?:want|recommend|prefer|think|know|remember|mean|need)|tell me (?:about|what|how))\b/;
const reportedRequest = /\b(?:(?:i|you|he|she|they|daniel|evelyn) (?:just |already )?(?:said|told|asked|wrote|heard)|did (?:i|you|he|she) (?:say|tell|ask)|(?:the |this )?(?:note|waiver|report|card|bulletin) (?:says|reads)|(?:tell|ask) me to|repeat after me|say the words|(?:word|phrase) for)\b/;
const negatedRequest = /\b(?:not|never|don't|dont|didn't|didnt|shouldn't|shouldnt|won't|wont|wouldn't|wouldnt|can't|cant|couldn't|couldnt|no)\b/;
const correction = /(?:\b(?:i (?:really )?meant|on second thought|scratch that|actually|correction|no wait)\b|(?:^|[,.!?])\s*no\s*,)[\s,.!:-]*/;
const quotedSpeech = /"[^"]*"|(^|[\s:,])'[^'\r\n]+'(?=$|[\s,.?!:])/g;
const partBoundary = /[,.?!;]|\b(?:and then|and|or|but|then)\b/;

function commandIntent(input: string, world: World): Action[] {
  const outsideQuotes = input.replace(quotedSpeech, " ");
  if (/"|(?:^\s*'[^']*$)/.test(outsideQuotes)) return [];
  const latest = outsideQuotes.split(correction).at(-1) ?? "";
  if (simulatedRequest.test(latest) || reportedRequest.test(latest) ||
      /\b(?:not|never|don't|dont)\b[^,.!?;]*\b(?:and|or)\b/.test(latest) ||
      /^please put it in the book[.!?]*$/.test(latest.trim())) return [];

  const parts = latest.split(partBoundary);
  const found: Action[] = [];
  for (const part of parts) {
    const withoutConstraint = part.split(/\bwithout\b/, 1)[0]?.trim() ?? "";
    if (!withoutConstraint || negatedRequest.test(withoutConstraint)) continue;
    for (const { action, patterns } of phrases) {
      if (patterns.some((pattern) => pattern.test(withoutConstraint)) &&
          !found.some((existing) => existing.kind === action.kind && existing.value === action.value)) {
        found.push(action);
      }
    }
  }

  if (found.some((action) => action.kind === "test" && action.value === "Run") &&
      !found.some((action) => action.kind === "assignment") &&
      parts.some((part) => /^(?:please )?move (?:him|daniel)$/.test(part.trim()))) {
    found.push({ kind: "assignment", value: "Annex" });
  }
  const oneChoicePerSetting = new Set(found.map((action) => action.kind)).size === found.length;
  if (found.length > 1 && oneChoicePerSetting && !/\bor\b/.test(latest)) {
    const changes = found.filter((action) => action.kind === "seal" || world[action.kind] !== action.value);
    if (changes.length > 0) return changes;
  }
  return found;
}

function proposalLine(world: World, action: Action): string {
  if (action.kind === "seal") {
    return action.value === "Hold"
      ? "I can put Hold on the desk. Our line stays with the facility, and the proof stays here."
      : "Read me his last line, if you have it. Sign Release at the desk when you’re ready. After that I won’t hear what happens next.";
  }
  if (world[action.kind] === action.value) return "That’s already how it’s set. Check the desk.";
  if (action.kind === "assignment") {
    return action.value === "Annex"
      ? "Put him in the annex. It’s outside the pulse path. The desk needs your confirmation."
      : "The chamber is on the pulse path. Read what the desk predicts before you confirm.";
  }
  return action.value === "Cancel"
    ? "Stand the test down. That keeps the pulse out of the chamber. Sign the change on your desk."
    : "Run sends the pulse through the chamber. Check his assignment before you confirm on the desk.";
}

export function reply(state: State, input: string): { text: string; proposal?: Action } {
  if (state.ending) return { text: "" };
  const { world } = currentProof(state);
  const message = input.normalize("NFKC").toLowerCase().replace(/[‘’]/g, "'").replace(/[“”]/g, '"').trim();
  const commands = commandIntent(message, world);
  if (commands.length > 1) {
    const kinds = new Set(commands.map((command) => command.kind));
    return { text: kinds.size === 1
      ? "I heard two choices for the same control. Which one should I put on the desk?"
      : "Those are separate controls. Which change should I put on the desk first?" };
  }
  const proposal = commands[0];
  if (proposal) return { text: proposalLine(world, proposal), proposal };

  if (/\b(?:you (?:just )?(?:said|told)|i heard you|earlier (?:you|when))\b/.test(message) &&
      /\b(?:dead|died|alive|annex|chamber|remember)\b/.test(message)) {
    if (!world.alive) return { text: "I have the recovery sheet in front of me. His name is on it." };
    const sheet = world.test === "Run" ? "completion" : "stand-down";
    return { text: "I’m looking at the " + sheet + " sheet. He’s alive. What date did I give you?" };
  }
  if (/\b(?:please put it in the book|his (?:note|handwriting|last line)|back of (?:the )?waiver|daniel(?:'s)? (?:note|request|objection))\b/.test(message)) {
    return { text: "He wrote that where I wouldn’t have to look at it. He wanted somebody outside this room to see the waiver." };
  }
  if (/\b(?:sign(?:ed|ature)?|waiver|inspection|your fault|blame)\b/.test(message)) {
    return { text: "It was one shift. I thought he’d keep his post if my name was on it." };
  }
  if (/\b(?:bring|put|get|speak to|talk to)\b.{0,28}\b(?:him|daniel|your brother)\b/.test(message) &&
      /\b(?:phone|line|speak|talk)\b/.test(message)) {
    return { text: world.alive
      ? "He’s still at the " + world.assignment.toLowerCase() + ". It’s only me on this line."
      : "I can’t put him on. The recovery sheet is all I have." };
  }
  if (/\b(?:who (?:is this|are you)|your name|evelyn)\b/.test(message) &&
      !/\b(?:daniel|waiver|record|line)\b/.test(message)) {
    return { text: "Evelyn. Duty engineer. I’m at Bracken Relay, at the same desk, tomorrow night." };
  }
  if (/\b(?:what (?:date|day|time)|when are you|tomorrow|24 hours|future|prove it|proof of)\b/.test(message)) {
    return { text: "It’s 21:10 here. Read the date on my bulletin against your night assignment card." };
  }
  if (/\b(?:inquiry|filing|file|seal|hold|release|who (?:gets|receives|keeps)|proof goes|keep (?:talking|the line)|archive custody)\b/.test(message)) {
    return { text: "Hold leaves the proof here and keeps our line. Release sends it to the inquiry. They take custody of the relay, and you lose me." };
  }
  if (/\b(?:good[ -]?bye|before you go|last words|i have to go)\b/.test(message)) {
    return { text: "If you’re sending it, read me his last line first. I can stay until you sign." };
  }
  if (/\b(?:repeat|say (?:it|that) again|didn't hear|sorry what|couldn't hear)\b/.test(message)) {
    return { text: danielLine(world) };
  }
  if (/\b(?:routing|pulse|without (?:running|stopping)|cancel|run (?:it|the test)|how (?:can|do) (?:we|i) save|what if|where (?:do|can) i (?:start|begin))\b/.test(message)) {
    return { text: world.alive
      ? "The pulse runs through the chamber. The annex is outside its path. Standing down the test stops the pulse."
      : "Look at his duty card. Stand the test down, or put him in the annex before the pulse. Either gets him clear." };
  }
  if (/\b(?:daniel|brother|he dead|he alive|where is he|where was he|did he (?:die|survive)|is he (?:safe|alive)|what happened to him|is he ok(?:ay)?)\b/.test(message)) {
    return { text: danielLine(world) };
  }
  if (/\b(?:test|experiment|bulletin|report|chamber|annex|what happened)\b/.test(message)) {
    return { text: world.headline + ". I’ve sent the bulletin to your tray." };
  }
  if (/^(?:yes|okay|ok|do it|confirm|seal it|go ahead)[.!?]*$/.test(message)) {
    return { text: "I can’t sign it here. Confirm the named action on your desk." };
  }
  return { text: "Keep the duty card in front of you. Ask me about Daniel, the test, or where the record goes." };
}
