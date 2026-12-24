# Open Exercise DB

An open, curated database of strength, mobility, and conditioning exercises.
Public domain, one JSON file per exercise, validated by CI on every pull request.

This project started as a successor to
[free-exercise-db](https://github.com/yuhonas/free-exercise-db), which is public
domain (Unlicense) and no longer active. It keeps that dataset's 870+ exercises
and images, and adds a curation layer on top:

- **Exercise families** — one broad movement per family. Every squat variant —
  sumo, front, single-leg, box — belongs to the one squat family, with a
  controlled body-region category per family and an optional `variantGroup`
  label for finer sub-grouping inside it.
- **Measurement type** — how a set of this exercise is measured (`weight_reps`,
  `reps`, `time`, …). Intrinsic to the movement. An exercise without one is a
  draft.
- **Laterality** — bilateral or unilateral, so apps can track left/right sides.
- **Demo videos** — a YouTube URL per exercise.
- **Aliases** — alternative English names for the same movement, so search
  matches common phrasings.
- **Translations** — the name, aliases and steps of every exercise in Spanish.
  Each file says if a person has read it; the rest are machine translations.
- **A richer equipment vocabulary** — the upstream `other` bucket resolved into
  real equipment types (trap bar, sled, suspension trainer, …), each with a
  `loading` characteristic that tells how the implement takes external load
  (plates per side, a fixed implement weight, a pin-selected stack, …).

## Repository layout

```
schema/        JSON Schema for exercise, family and translation files
vocab/         Controlled vocabularies (muscles, equipment, categories, …)
exercises/     One JSON file per exercise, named by slug
families/      One JSON file per family, named by slug
translations/  One folder per language, one JSON file per exercise
images/        Exercise photos: images/<exercise-id>/<n>.jpg
clips/         Licence of the 3D clips, which ship as releases
scripts/       Validation and build tooling
```

Fields whose values must come from a vocabulary are marked with `x-vocab` in the
schema; validation checks membership against the matching file in `vocab/`.
Adding a vocabulary value is a data change, not a code change. Most
vocabularies are flat name arrays; `vocab/equipment.json` holds objects that
pair each name with a `loading` characteristic
(`schema/equipment.schema.json` describes the shape).

## Consuming the data

Each data release (`v*`) ships `exercises.json` — every exercise merged into a single
array, with derived fields (such as loaded joint regions) computed at build
time. It also ships `translations.json`: for each language, the `name`,
`aliases`, `instructions` and `reviewed` mark of each exercise, keyed by id.
`startsWith` says whether a rep starts with the lifting or the lowering phase,
and `movement` is the word for the lifting phase, for an app that counts tempo.
An exercise without one of them has not been read for it yet.
Consume releases, not `main`. Released ids are stable. A set
measurement type, laterality or directionality changes only as a correction
listed in `corrected-exercises.json`: CI compares every change against the
latest release and fails on any other change, so consumers can take the
newest release without fear of orphaned references. A measurement type
correction ships as a minor release.

Releases are cut automatically: every merge to `main` that changes the
shipped data publishes a new release. Version numbers follow a simple
policy — **patch** for additive or corrective data changes, **minor** for
changes consumers should review before upgrading (exercise removals,
measurement type corrections, vocabulary or schema changes), and **major**
for incompatible schema restructures. The automatic release picks patch, or
minor when an exercise is gone or a schema or a vocabulary changed. Any other
version is cut by hand: push a `vX.Y.0` tag, or run the "Auto release" workflow
with an explicit version.

Every release's notes carry a generated "Data changes" section — added ids,
removed ids with their tombstone reasons, and modified ids with the fields
that changed — followed by GitHub's merged-PR notes.

Removing an exercise is exceptional. It requires a tombstone entry in
`removed-exercises.json` (id, date, reason); CI rejects any other deletion of
a released id. Consumers can read that file to migrate references away from
ids that will not return.

## 3D clips

Every exercise has a looping 3D clip that colours the working muscles, and a
still of it, each in a light and a dark version: `<id>.mp4`, `<id>.dark.mp4`,
`<id>.webp` and `<id>.dark.webp`. They are not in git. Each `clips-<n>`
[release](https://github.com/erikpr1994/open-exercise-db/releases) holds one
`clips.tar`. `clips-1` holds the whole first set, and each later one holds only
the new and changed files, so unpack them in order. A clip release is never
marked as the latest release: that one is always the data.

The clips are [CC BY 4.0](clips/LICENSE.md): use them anywhere, with credit to
Peak Health.

## Contributing

Every change lands as a pull request. CI validates schema conformance, unique
ids, resolvable family references, vocabulary membership, and image paths, so
review is about content, not structure. You can propose a new exercise without
touching JSON by opening a "New exercise" issue — an action turns it into a
pull request.

## License

[Unlicense](LICENSE) — public domain, except the 3D clips, which are
[CC BY 4.0](clips/LICENSE.md). The exercise data and images originate
from free-exercise-db (also Unlicense). Attribution is appreciated, not
required.
