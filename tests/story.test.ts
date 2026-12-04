import assert from "node:assert/strict";
import test from "node:test";

import {
  applyAction,
  currentProof,
  describeAction,
  evidence,
  greeting,
  initialState,
  parseAction,
  project,
  proofDocuments,
  reply,
  rewriteLine,
} from "../src/story.ts";
import type { Action, State, World } from "../src/story.ts";

const run = { kind: "test", value: "Run" } as const;
const cancel = { kind: "test", value: "Cancel" } as const;
const chamber = { kind: "assignment", value: "Chamber" } as const;
const annex = { kind: "assignment", value: "Annex" } as const;
const hold = { kind: "seal", value: "Hold" } as const;
const release = { kind: "seal", value: "Release" } as const;
const changes = [run, cancel, chamber, annex] as const;

const rows = [
  { route: [], test: "Run", assignment: "Chamber", alive: false, headline: "Chamber incident" },
  { route: [annex], test: "Run", assignment: "Annex", alive: true, headline: "Test completed" },
  { route: [cancel], test: "Cancel", assignment: "Chamber", alive: true, headline: "Test cancelled" },
  { route: [cancel, annex], test: "Cancel", assignment: "Annex", alive: true, headline: "Test cancelled" },
] as const;

function reach(route: readonly Action[]): State {
  return route.reduce(applyAction, initialState());
}

test("all four open worlds and every control edge agree with the truth table", () => {
  for (const row of rows) {
    const state = reach(row.route);
    const { world } = currentProof(state);
    assert.deepEqual(world, project(row.test, row.assignment));
    assert.equal(world.alive, row.alive);
    assert.equal(world.headline, row.headline);
    assert.match(proofDocuments(currentProof(state)).status, new RegExp(row.assignment, "i"));
    assert.equal(state.revision, row.route.length);
    assert.equal(state.sequence, row.route.length);

    for (const action of changes) {
      const expectedTest = action.kind === "test" ? action.value : row.test;
      const expectedPost = action.kind === "assignment" ? action.value : row.assignment;
      const expected = rows.find((candidate) => candidate.test === expectedTest && candidate.assignment === expectedPost);
      assert.ok(expected);
      const next = applyAction(state, action);
      const projected = currentProof(next).world;
      assert.equal(projected.test, expected.test);
      assert.equal(projected.assignment, expected.assignment);
      assert.equal(projected.alive, expected.alive);
      assert.equal(projected.headline, expected.headline);
      if (world[action.kind] === action.value) {
        assert.strictEqual(next, state);
      } else {
        assert.equal(next.revision, state.revision + 1);
        assert.equal(next.sequence, state.sequence + 1);
        assert.equal(next.proof.length, state.proof.length + 1);
        assert.deepEqual(next.proof.slice(0, -1), state.proof);
      }
    }
  }
});

test("cancellation still allows an assignment change with its own immutable proof", () => {
  const cancelled = reach([cancel]);
  const moved = applyAction(cancelled, annex);
  assert.equal(currentProof(cancelled).world.headline, currentProof(moved).world.headline);
  assert.match(currentProof(cancelled).world.status, /chamber/i);
  assert.match(currentProof(moved).world.status, /annex/i);
  assert.match(proofDocuments(currentProof(moved)).bulletin, /no pulse/i);

  const back = applyAction(moved, chamber);
  assert.equal(back.revision, 3);
  assert.deepEqual(currentProof(cancelled).world, currentProof(back).world);
  assert.notStrictEqual(currentProof(cancelled), currentProof(back));
  assert.deepEqual(back.proof.map((proof) => proof.revision), [0, 1, 2, 3]);
  assert.equal(back.proof[0]?.world.alive, false);
  assert.deepEqual(currentProof(reach([annex, cancel])).world, currentProof(moved).world);
});

test("both custody choices reach the three endings without changing a world revision", () => {
  for (const row of rows) {
    const open = reach(row.route);
    for (const choice of [hold, release]) {
      const prediction = describeAction(open, choice);
      assert.ok(prediction.includes(row.headline));
      assert.ok(prediction.includes(currentProof(open).world.status));

      const sealed = applyAction(open, choice);
      assert.equal(sealed.revision, open.revision);
      assert.equal(sealed.sequence, open.sequence + 1);
      assert.strictEqual(sealed.proof, open.proof);
      assert.ok(sealed.ending);
      assert.equal(sealed.ending.choice, choice.value);
      if (choice.value === "Release") {
        assert.equal(sealed.ending.title, "For the Record");
        assert.equal(sealed.ending.closingLine, null);
        assert.match(sealed.ending.body, row.alive ? /Daniel survived/ : /He died/);
        assert.match(sealed.ending.body, /independent inquiry/i);
        assert.ok(sealed.ending.body.endsWith("“" + evidence.request + "”"));
        assert.match(prediction, /future line ends/i);
      } else {
        assert.equal(sealed.ending.title, row.alive ? "Still on the Line" : "His Empty Chair");
        assert.ok(sealed.ending.closingLine);
        assert.match(sealed.ending.body, row.alive ? /Daniel is alive/ : /he died/);
        assert.match(prediction, /no independent filing/i);
      }
      assert.throws(() => applyAction(sealed, annex), /sealed/i);
      assert.throws(() => applyAction(sealed, choice), /sealed/i);
      assert.equal(greeting(sealed), "");
      assert.equal(rewriteLine(sealed), "");
      assert.deepEqual(reply(sealed, "Where is Daniel?"), { text: "" });
    }
  }
});

test("the first or rewritten line uses the current projection and leaves older memories to the player", () => {
  const fatal = initialState();
  const reassigned = applyAction(fatal, annex);
  const safeChamber = applyAction(fatal, cancel);
  const safeAnnex = applyAction(safeChamber, annex);
  assert.match(greeting(fatal), /still in the chamber/);
  assert.match(greeting(reassigned), /test went through.*annex/);
  assert.match(greeting(safeChamber), /stood down.*chamber/);
  assert.match(greeting(safeAnnex), /stood down.*annex/);
  assert.match(rewriteLine(fatal), /recovery sheet/);
  assert.match(rewriteLine(reassigned), /spoke to him ten minutes/);
  assert.match(rewriteLine(safeAnnex), /alive.*annex/);
  assert.match(reply(fatal, "Where is Daniel?").text, /recovery sheet/);
  assert.match(reply(reassigned, "And Daniel?").text, /annex/);
  assert.match(reply(reassigned, "You just told me he died.").text, /completion sheet.*alive/);
  assert.match(reply(safeChamber, "You just told me he died.").text, /stand-down sheet.*alive/);
  assert.match(reply(fatal, "Can you bring him to the phone?").text, /recovery sheet/);
  assert.match(reply(safeChamber, "Can I speak to Daniel on the phone?").text, /only me/);
});

test("natural requests stage one proposal and do not change the source state", () => {
  const state = initialState();
  const cases: [string, Action][] = [
    ["Can you get him out of that chamber without stopping the test?", annex],
    ["Move him, but keep the test.", annex],
    ["Would you put him in the annex?", annex],
    ["Could you stop the experiment now?", cancel],
    ["Please call it off.", cancel],
    ["Wait, I meant leave him in the chamber.", chamber],
    ["Please send the record to the inquiry.", release],
    ["I want to keep this line open.", hold],
    ["Cancel it. No, run it.", run],
    ["Release the record, actually leave it here and keep the line open.", hold],
    ["Do not cancel. Move Daniel to the annex.", annex],
  ];
  const snapshot = structuredClone(state);
  for (const [input, expected] of cases) {
    assert.deepEqual(reply(state, input).proposal, expected, input);
  }
  assert.deepEqual(state, snapshot);
  assert.match(describeAction(state, annex), /test completed.*alive.*annex/i);
});

test("the desk never mistakes a negative, a quote or a question about options for a decision", () => {
  const state = initialState();
  const guarded = [
    "Do not cancel the test.",
    "Don't cancel the test and move him to the annex.",
    "Don't go with Hold or file the waiver.",
    "You told me to move Daniel to the annex.",
    "The note says 'send the proof'.",
    "Daniel wrote “Please put it in the book.”",
    "Please put it in the book.",
    "‘Move him to the annex.’",
    "What would happen if I move him to the annex and release the record?",
    "Can you tell me whether to cancel the experiment?",
    "When did you cancel the test?",
    "Do you think I should cancel the test?",
    "Run or cancel?",
    "Cancel the test and move him to the annex.",
    "Hold on a moment.",
    "Seal it.",
    "Yes.",
  ];
  for (const input of guarded) {
    assert.equal(reply(state, input).proposal, undefined, input);
  }
  assert.match(reply(state, "Cancel the test and move him to the annex.").text, /which change/i);
  assert.match(reply(state, "Run or cancel?").text, /two choices/i);
  assert.match(reply(state, "Please put it in the book.").text, /he wrote that/i);
  assert.match(reply(state, "Why did you sign?").text, /one shift/i);
  assert.match(reply(state, "What date is it?").text, /date on my bulletin/i);
  assert.match(reply(state, "Who will receive the proof if we release it?").text, /inquiry/i);
});

test("action parsing accepts only an explicit supported kind and value", () => {
  for (const action of [...changes, hold, release]) {
    assert.deepEqual(parseAction(action), action);
  }
  for (const invalid of [
    null,
    undefined,
    42,
    "Annex",
    [],
    {},
    { kind: "test", value: "cancel" },
    { kind: "seal", value: "Run" },
    { kind: "assignment", value: "Hold" },
    { kind: "undo", value: "Annex" },
    Object.create({ kind: "test", value: "Run" }),
  ]) {
    assert.equal(parseAction(invalid), null);
  }
  assert.deepEqual(parseAction({ ...run, alive: true }), run);
});

test("all opposite corners have the same projected result in both action orders", () => {
  for (const row of rows) {
    const start = reach(row.route);
    const testMove: { kind: "test"; value: World["test"] } = row.test === "Run" ? cancel : run;
    const assignmentMove: { kind: "assignment"; value: World["assignment"] } =
      row.assignment === "Chamber" ? annex : chamber;
    const testFirst = applyAction(applyAction(start, testMove), assignmentMove);
    const assignmentFirst = applyAction(applyAction(start, assignmentMove), testMove);
    assert.deepEqual(currentProof(testFirst), currentProof(assignmentFirst));
  }
});
