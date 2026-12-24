import { existsSync } from "node:fs";
import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Ajv2020 } from "ajv/dist/2020.js";

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const errors = [];

function report(file, message) {
  errors.push({ file, message });
}

async function loadVocabs() {
  const vocabs = new Map();
  const dir = path.join(root, "vocab");
  const validateEquipment = await compileValidator(
    new Ajv2020({ allErrors: true }),
    "equipment.schema.json",
  );
  for (const name of (await readdir(dir)).filter((n) => n.endsWith(".json"))) {
    const file = `vocab/${name}`;
    let data;
    try {
      data = JSON.parse(await readFile(path.join(dir, name), "utf8"));
    } catch (cause) {
      report(file, `invalid JSON: ${cause.message}`);
      continue;
    }
    const values =
      name === "equipment.json"
        ? equipmentNames(file, data, validateEquipment)
        : stringValues(file, data);
    if (values === undefined) continue;
    if (new Set(values).size !== values.length) {
      report(file, "contains duplicate values");
    }
    vocabs.set(name.replace(/\.json$/, ""), new Set(values));
  }
  return vocabs;
}

function stringValues(file, data) {
  if (!Array.isArray(data) || !data.every((v) => typeof v === "string")) {
    report(file, "must be a flat array of strings");
    return undefined;
  }
  return data;
}

function equipmentNames(file, data, validate) {
  if (!reportSchemaErrors({ file, data }, validate)) return undefined;
  return data.map((entry) => entry.name);
}

function createAjv(vocabs) {
  const ajv = new Ajv2020({ allErrors: true });
  ajv.addKeyword({
    keyword: "x-vocab",
    schemaType: "string",
    errors: true,
    validate: function checkVocab(vocabName, value) {
      const members = vocabs.get(vocabName);
      if (members === undefined) {
        checkVocab.errors = [
          {
            keyword: "x-vocab",
            message: `schema refers to unknown vocabulary "${vocabName}"`,
            params: { vocab: vocabName },
          },
        ];
        return false;
      }
      if (members.has(value)) return true;
      checkVocab.errors = [
        {
          keyword: "x-vocab",
          message: `value ${JSON.stringify(value)} is not in vocab/${vocabName}.json`,
          params: { vocab: vocabName },
        },
      ];
      return false;
    },
  });
  return ajv;
}

async function compileValidator(ajv, schemaFile) {
  const schema = JSON.parse(
    await readFile(path.join(root, "schema", schemaFile), "utf8"),
  );
  return ajv.compile(schema);
}

async function readCollection(dirName) {
  const dir = path.join(root, dirName);
  if (!existsSync(dir)) return [];
  const names = (await readdir(dir)).filter((n) => n.endsWith(".json")).sort();
  const entries = [];
  for (const name of names) {
    const file = `${dirName}/${name}`;
    try {
      entries.push({
        file,
        stem: name.replace(/\.json$/, ""),
        data: JSON.parse(await readFile(path.join(dir, name), "utf8")),
      });
    } catch (cause) {
      report(file, `invalid JSON: ${cause.message}`);
    }
  }
  return entries;
}

function reportSchemaErrors(entry, validate) {
  if (validate(entry.data)) return true;
  for (const error of validate.errors ?? []) {
    const where = error.instancePath === "" ? "" : `${error.instancePath} `;
    report(entry.file, `${where}${error.message}`);
  }
  return false;
}

function checkFileName(entry) {
  if (typeof entry.data.id === "string" && entry.data.id !== entry.stem) {
    report(
      entry.file,
      `file name does not match id "${entry.data.id}"; the file must be named ${entry.data.id}.json`,
    );
  }
}

function checkUniqueIds(entries) {
  const seen = new Map();
  for (const entry of entries) {
    const { id } = entry.data;
    if (typeof id !== "string") continue;
    if (seen.has(id)) {
      report(entry.file, `duplicate id "${id}", already used by ${seen.get(id)}`);
    } else {
      seen.set(id, entry.file);
    }
  }
}

function checkFamilyReference(entry) {
  const { family } = entry.data;
  if (typeof family !== "string") return;
  if (!existsSync(path.join(root, "families", `${family}.json`))) {
    report(
      entry.file,
      `family "${family}" does not resolve to families/${family}.json`,
    );
  }
}

function checkMuscleOverlap(entry) {
  const { primaryMuscles, secondaryMuscles } = entry.data;
  if (!Array.isArray(primaryMuscles) || !Array.isArray(secondaryMuscles)) return;
  const primary = new Set(primaryMuscles);
  for (const muscle of secondaryMuscles) {
    if (primary.has(muscle)) {
      report(
        entry.file,
        `muscle "${muscle}" appears in both primaryMuscles and secondaryMuscles`,
      );
    }
  }
}

function checkImages(entry) {
  const { id, images } = entry.data;
  if (typeof id !== "string" || !Array.isArray(images)) return;
  for (const image of images) {
    if (typeof image !== "string") continue;
    if (!image.startsWith(`${id}/`)) {
      report(entry.file, `image path "${image}" must start with "${id}/"`);
    }
    if (!existsSync(path.join(root, "images", image))) {
      report(entry.file, `image file images/${image} does not exist`);
    }
  }
}

function checkAliases(entry) {
  const { aliases } = entry.data;
  if (aliases === undefined) return;
  if (!Array.isArray(aliases) || !aliases.every((a) => typeof a === "string")) {
    report(entry.file, "aliases must be a flat array of strings");
  }
}

function normalizeName(value) {
  return value.trim().toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

export function checkTranslations(language, translations, exercises, report) {
  const translated = new Map(
    translations.map((entry) => [entry.data.id, entry]),
  );
  const ids = new Set(exercises.map((entry) => entry.data.id));
  for (const entry of translations) {
    if (!ids.has(entry.data.id)) {
      report(entry.file, `no exercise has the id "${entry.data.id}"`);
    }
  }
  for (const { file, data } of exercises) {
    const entry = translated.get(data.id);
    if (entry === undefined) {
      report(
        file,
        `has no translation; add translations/${language}/${data.id}.json, a machine translation with "reviewed": false is enough`,
      );
      continue;
    }
    const steps = entry.data.instructions?.length;
    if (steps !== data.instructions?.length) {
      report(
        entry.file,
        `holds ${steps} step(s) and ${file} holds ${data.instructions?.length}; translate each English step`,
      );
    }
  }
}

export function checkNotRemoved(entries, removedIds, report) {
  for (const entry of entries) {
    const { id } = entry.data;
    if (typeof id === "string" && removedIds.has(id)) {
      report(
        entry.file,
        `id "${id}" was tombstoned in removed-exercises.json and must not be reused`,
      );
    }
  }
}

export function checkAliasCollisions(entries, report) {
  const byName = new Map();
  for (const entry of entries) {
    const { name } = entry.data;
    if (typeof name === "string") byName.set(normalizeName(name), entry.file);
  }
  for (const entry of entries) {
    const { name, aliases } = entry.data;
    if (!Array.isArray(aliases)) continue;
    for (const alias of aliases) {
      if (typeof alias !== "string") continue;
      const key = normalizeName(alias);
      if (typeof name === "string" && key === normalizeName(name)) {
        report(entry.file, `alias "${alias}" repeats this exercise's own name`);
        continue;
      }
      const owner = byName.get(key);
      if (owner !== undefined && owner !== entry.file) {
        report(
          entry.file,
          `alias "${alias}" repeats the canonical name of ${owner}`,
        );
      }
    }
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const vocabs = await loadVocabs();
  const ajv = createAjv(vocabs);
  const validateExercise = await compileValidator(ajv, "exercise.schema.json");
  const validateFamily = await compileValidator(ajv, "family.schema.json");

  const exercises = await readCollection("exercises");
  const families = await readCollection("families");
  const validateTranslation = await compileValidator(
    ajv,
    "translation.schema.json",
  );
  const languages = (await readdir(path.join(root, "translations"))).filter(
    (name) => !name.startsWith("."),
  );

  for (const language of languages) {
    const translations = await readCollection(`translations/${language}`);
    for (const entry of translations) {
      reportSchemaErrors(entry, validateTranslation);
      checkFileName(entry);
    }
    checkTranslations(language, translations, exercises, report);
  }

  for (const entry of families) {
    reportSchemaErrors(entry, validateFamily);
    checkFileName(entry);
  }

  for (const entry of exercises) {
    reportSchemaErrors(entry, validateExercise);
    checkFileName(entry);
    checkFamilyReference(entry);
    checkMuscleOverlap(entry);
    checkImages(entry);
    checkAliases(entry);
  }

  checkUniqueIds(exercises);
  checkUniqueIds(families);
  checkAliasCollisions(exercises, report);

  const removedIds = new Set(
    JSON.parse(
      await readFile(path.join(root, "removed-exercises.json"), "utf8"),
    ).map((entry) => entry.id),
  );
  checkNotRemoved(exercises, removedIds, report);

  console.log(
    `Validated ${exercises.length} exercise file(s) and ${families.length} family file(s), each exercise in ${languages.length} more language(s).`,
  );

  if (errors.length > 0) {
    const byFile = new Map();
    for (const { file, message } of errors) {
      if (!byFile.has(file)) byFile.set(file, []);
      byFile.get(file).push(message);
    }
    console.error(`\n${errors.length} error(s) in ${byFile.size} file(s):`);
    for (const [file, messages] of byFile) {
      console.error(`\n${file}`);
      for (const message of messages) console.error(`  - ${message}`);
    }
    process.exit(1);
  }

  console.log("All files are valid.");
}
