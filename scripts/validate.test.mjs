import assert from "node:assert/strict";
import test from "node:test";
import {
  checkAliasCollisions,
  checkNotRemoved,
  checkTranslations,
} from "./validate.mjs";

function entry(file, name, aliases) {
  return { file, data: { name, aliases } };
}

function collect(entries) {
  const errors = [];
  checkAliasCollisions(entries, (file, message) => errors.push({ file, message }));
  return errors;
}

test("accepts aliases that do not collide with any name", () => {
  const errors = collect([
    entry("exercises/a.json", "Barbell Squat", ["back squat"]),
    entry("exercises/b.json", "Front Squat", ["barbell front squat"]),
  ]);
  assert.deepEqual(errors, []);
});

test("rejects an alias that repeats another exercise's canonical name", () => {
  const errors = collect([
    entry("exercises/a.json", "Barbell Full Squat", ["barbell squat"]),
    entry("exercises/b.json", "Barbell Squat", []),
  ]);
  assert.equal(errors.length, 1);
  assert.equal(errors[0].file, "exercises/a.json");
});

test("rejects an alias that repeats another name after punctuation is ignored", () => {
  const errors = collect([
    entry("exercises/a.json", "Push-Ups With Feet Elevated", ["decline push up"]),
    entry("exercises/b.json", "Decline Push-Up", []),
  ]);
  assert.equal(errors.length, 1);
  assert.equal(errors[0].file, "exercises/a.json");
});

test("rejects an alias that repeats the exercise's own name", () => {
  const errors = collect([entry("exercises/a.json", "Sit-Up", ["sit up"])]);
  assert.equal(errors.length, 1);
  assert.match(errors[0].message, /own name/);
});

test("does not flag an entry against itself when it has no aliases", () => {
  const errors = collect([entry("exercises/a.json", "Deadlift", undefined)]);
  assert.deepEqual(errors, []);
});

function idEntry(file, id) {
  return { file, data: { id } };
}

function collectRemoved(entries, removedIds) {
  const errors = [];
  checkNotRemoved(entries, removedIds, (file, message) =>
    errors.push({ file, message }),
  );
  return errors;
}

test("accepts an id that was never removed", () => {
  const errors = collectRemoved(
    [idEntry("exercises/a.json", "barbell-squat")],
    new Set(["bicycling"]),
  );
  assert.deepEqual(errors, []);
});

test("rejects an id that reuses a tombstoned id", () => {
  const errors = collectRemoved(
    [idEntry("exercises/elliptical-trainer.json", "elliptical-trainer")],
    new Set(["elliptical-trainer"]),
  );
  assert.equal(errors.length, 1);
  assert.match(errors[0].message, /tombstoned/);
});

function translationErrors(translations) {
  const errors = [];
  const text = (dir) => (data) => ({ file: `${dir}/${data.id}.json`, data });
  checkTranslations(
    "es",
    translations.map(text("translations/es")),
    [{ id: "squat", instructions: ["Stand.", "Squat."] }].map(text("exercises")),
    (file) => errors.push(file),
  );
  return errors;
}

test("accepts a translation with one step for each English step", () => {
  assert.deepEqual(
    translationErrors([{ id: "squat", instructions: ["De pie.", "Baja."] }]),
    [],
  );
});

test("rejects a missing translation, a lost step and an unknown id", () => {
  assert.deepEqual(translationErrors([]), ["exercises/squat.json"]);
  assert.deepEqual(
    translationErrors([{ id: "squat", instructions: ["Baja."] }]),
    ["translations/es/squat.json"],
  );
  assert.deepEqual(
    translationErrors([
      { id: "squat", instructions: ["De pie.", "Baja."] },
      { id: "flying-carpet", instructions: [] },
    ]),
    ["translations/es/flying-carpet.json"],
  );
});
