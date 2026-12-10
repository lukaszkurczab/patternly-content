import { validateCaseRecipe, validateCaseRecipes, CLAUDE_CASE_TRACK } from "./case-recipe.mjs";
import { readFileSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";
import { acceptedTrackIdsFromRuntimeBindings } from "./track-runtime-bindings.mjs";
import { isKnownDifficultyLabel } from "./difficulty-vocabulary.mjs";

export const QUESTION_INTERACTION_TYPES = Object.freeze([
  "choice_single",
  "choice_multiple",
  "ordering",
  "complexity",
  "decision_matrix"
]);
export const APPROACH_CHALLENGE_INTERACTION_TYPE = "approach_choice";

export const ACCEPTED_TRACK_IDS = acceptedTrackIdsFromRuntimeBindings();

const REQUIRED_QUESTION_KEYS = [
  "questionId",
  "trackId",
  "nodeId",
  "mentalUnitId",
  "prompt",
  "interaction",
  "answer",
  "feedback",
  "difficulty"
];
const OPTIONAL_QUESTION_KEYS = ["constraints", "sourceRefs", "questionRelation", "caseRecipe", "examMetadata", "glossaryTermIds"];
export const GLOSSARY_TERM_ID_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const QUESTION_KEYS = [...REQUIRED_QUESTION_KEYS, ...OPTIONAL_QUESTION_KEYS];
const CATALOG_KEYS = ["schemaVersion", "tracks"];
const TRACK_KEYS = ["trackId", "contentVersion", "completionRule"];
const REQUIRED_TRACK_KEYS = ["trackId", "contentVersion"];
const QUESTION_FIXTURE_KEYS = ["schemaVersion", "questions"];

// Keep this character class in sync with the JSON Schema learnerText/id
// patterns and the temporary migration writer. It is intentionally explicit:
// JavaScript trim() and the regex engines used by JSON Schema validators
// disagree on a few control characters (notably U+001C/U+001F and U+FEFF).
export const CONTRACT_WHITESPACE_CLASS = "\\u0009-\\u000D\\u001C-\\u001F\\u0020\\u0085\\u00A0\\u1680\\u2000-\\u200A\\u2028\\u2029\\u202F\\u205F\\u3000\\uFEFF";
const LEARNER_TEXT_HAS_CONTENT = new RegExp(`[^${CONTRACT_WHITESPACE_CLASS}]`, "u");
const TRIM_CLEAN_EDGE = new RegExp(`^[${CONTRACT_WHITESPACE_CLASS}]|[${CONTRACT_WHITESPACE_CLASS}]$`, "u");

const SCORING_METHODS = Object.freeze({
  approach_choice: "graded_option",
  choice_single: "exact_selected_set",
  choice_multiple: "exact_selected_set",
  ordering: "adjacent_relations",
  complexity: "dimension_exact",
  decision_matrix: "dimension_exact"
});

const FEEDBACK_KINDS = Object.freeze({
  approach_choice: Object.freeze([]),
  choice_single: Object.freeze(["wrong_option"]),
  choice_multiple: Object.freeze(["wrong_option", "omitted_option"]),
  ordering: Object.freeze(["wrong_element", "broken_relation"]),
  complexity: Object.freeze(["wrong_value", "omitted_dimension"]),
  decision_matrix: Object.freeze(["wrong_value", "omitted_dimension"])
});

export class QuestionContractError extends Error {
  constructor(message, errors = []) {
    super(message);
    this.name = "QuestionContractError";
    this.errors = errors;
  }
}

function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function addError(errors, pathName, message) {
  errors.push(`${pathName}: ${message}`);
}

function exactKeys(value, expectedKeys, pathName, errors, requiredKeys = expectedKeys) {
  if (!isRecord(value)) {
    addError(errors, pathName, "must be an object");
    return false;
  }
  const expected = new Set(expectedKeys);
  for (const key of requiredKeys) {
    if (!Object.prototype.hasOwnProperty.call(value, key)) addError(errors, `${pathName}.${key}`, "is required");
  }
  for (const key of Object.keys(value)) {
    if (!expected.has(key)) addError(errors, `${pathName}.${key}`, "is not allowed");
  }
  return true;
}

function trimCleanString(value, pathName, errors) {
  if (typeof value !== "string") {
    addError(errors, pathName, "must be a non-empty string");
    return false;
  }
  if (value.length === 0) {
    addError(errors, pathName, "must be a non-empty string");
    return false;
  }
  if (TRIM_CLEAN_EDGE.test(value)) {
    addError(errors, pathName, "must not contain surrounding whitespace");
    return false;
  }
  return true;
}

function learnerTextString(value, pathName, errors) {
  if (typeof value !== "string") {
    addError(errors, pathName, "must be a non-empty string");
    return false;
  }
  if (!LEARNER_TEXT_HAS_CONTENT.test(value)) {
    addError(errors, pathName, "must contain a non-whitespace character");
    return false;
  }
  return true;
}

function validateQuestionRelation(relation, pathName, errors) {
  const keys = ["counterpartQuestionId", "kind", "changedCondition", "decisionBoundary"];
  if (!exactKeys(relation, keys, pathName, errors)) return;
  trimCleanString(relation.counterpartQuestionId, `${pathName}.counterpartQuestionId`, errors);
  if (!["near_variant", "condition_contrast"].includes(relation.kind)) {
    addError(errors, `${pathName}.kind`, "must be near_variant or condition_contrast");
  }
  learnerTextString(relation.changedCondition, `${pathName}.changedCondition`, errors);
  learnerTextString(relation.decisionBoundary, `${pathName}.decisionBoundary`, errors);
}

function nullableString(value, pathName, errors) {
  if (value === null) return true;
  return trimCleanString(value, pathName, errors);
}

function uniqueStrings(values, pathName, errors, { minItems = 0 } = {}) {
  if (!Array.isArray(values)) {
    addError(errors, pathName, "must be an array");
    return false;
  }
  if (values.length < minItems) addError(errors, pathName, `must contain at least ${minItems} item(s)`);
  const seen = new Set();
  values.forEach((value, index) => {
    if (!trimCleanString(value, `${pathName}[${index}]`, errors)) return;
    if (seen.has(value)) addError(errors, `${pathName}[${index}]`, "must not contain duplicates");
    seen.add(value);
  });
  return true;
}

function exactIdSet(values, expectedValues, pathName, errors) {
  if (!Array.isArray(values)) return;
  const expected = new Set(expectedValues);
  const actual = new Set(values);
  for (const id of expected) if (!actual.has(id)) addError(errors, pathName, `is missing ${id}`);
  for (const id of actual) if (!expected.has(id)) addError(errors, pathName, `contains unknown id ${id}`);
  if (values.length !== expectedValues.length) addError(errors, pathName, "must contain exactly the expected IDs");
}

function validateJsonValue(value, pathName, errors) {
  if (value === null || typeof value === "boolean") return true;
  if (typeof value === "string") return learnerTextString(value, pathName, errors);
  if (typeof value === "number") {
    if (!Number.isFinite(value)) addError(errors, pathName, "must contain only finite JSON numbers");
    return Number.isFinite(value);
  }
  if (Array.isArray(value)) {
    value.forEach((entry, index) => validateJsonValue(entry, `${pathName}[${index}]`, errors));
    return true;
  }
  if (isRecord(value)) {
    Object.entries(value).forEach(([key, entry]) => validateJsonValue(entry, `${pathName}.${key}`, errors));
    return true;
  }
  addError(errors, pathName, "must be a JSON value");
  return false;
}

function validateOptionList(options, pathName, errors) {
  if (!Array.isArray(options)) {
    addError(errors, pathName, "must be an array");
    return [];
  }
  if (options.length < 2) addError(errors, pathName, "must contain at least two options");
  const ids = [];
  options.forEach((option, index) => {
    const optionPath = `${pathName}[${index}]`;
    if (!exactKeys(option, ["optionId", "text"], optionPath, errors)) return;
    if (trimCleanString(option.optionId, `${optionPath}.optionId`, errors)) ids.push(option.optionId);
    learnerTextString(option.text, `${optionPath}.text`, errors);
  });
  if (new Set(ids).size !== ids.length) addError(errors, pathName, "option IDs must be unique");
  return ids;
}

function validateElementList(elements, pathName, errors) {
  if (!Array.isArray(elements)) {
    addError(errors, pathName, "must be an array");
    return [];
  }
  if (elements.length < 2) addError(errors, pathName, "must contain at least two elements");
  const ids = [];
  elements.forEach((element, index) => {
    const elementPath = `${pathName}[${index}]`;
    if (!exactKeys(element, ["elementId", "text"], elementPath, errors)) return;
    if (trimCleanString(element.elementId, `${elementPath}.elementId`, errors)) ids.push(element.elementId);
    learnerTextString(element.text, `${elementPath}.text`, errors);
  });
  if (new Set(ids).size !== ids.length) addError(errors, pathName, "element IDs must be unique");
  return ids;
}

function validateAliases(aliases, valueIds, pathName, errors) {
  if (!isRecord(aliases)) {
    addError(errors, pathName, "must be an object");
    return;
  }
  for (const [alias, target] of Object.entries(aliases)) {
    trimCleanString(alias, `${pathName}.${alias}`, errors);
    if (valueIds.includes(alias)) addError(errors, `${pathName}.${alias}`, "must not shadow a canonical value ID");
    if (!trimCleanString(target, `${pathName}.${alias}`, errors) || !valueIds.includes(target)) {
      addError(errors, `${pathName}.${alias}`, `must reference an existing value ID (${target})`);
    }
  }
}

function validateDimensions(dimensions, pathName, errors, type) {
  if (!Array.isArray(dimensions)) {
    addError(errors, pathName, "must be an array");
    return [];
  }
  if (dimensions.length < 1) addError(errors, pathName, "must contain at least one dimension");
  const dimensionIds = [];
  const details = [];
  dimensions.forEach((dimension, index) => {
    const dimensionPath = `${pathName}[${index}]`;
    const allowedKeys = type === "complexity" ? ["dimensionId", "label", "values", "acceptedValueIds", "aliases"] : ["dimensionId", "label", "values", "acceptedValueIds"];
    if (!exactKeys(dimension, allowedKeys, dimensionPath, errors, ["dimensionId", "label", "values", "acceptedValueIds"])) return;
    const dimensionIdIsValid = trimCleanString(dimension.dimensionId, `${dimensionPath}.dimensionId`, errors);
    if (dimensionIdIsValid) dimensionIds.push(dimension.dimensionId);
    learnerTextString(dimension.label, `${dimensionPath}.label`, errors);
    const values = Array.isArray(dimension.values) ? dimension.values : [];
    if (!Array.isArray(dimension.values)) addError(errors, `${dimensionPath}.values`, "must be an array");
    if (values.length < 2) addError(errors, `${dimensionPath}.values`, "must contain at least two values");
    const valueIds = [];
    values.forEach((value, valueIndex) => {
      const valuePath = `${dimensionPath}.values[${valueIndex}]`;
      if (!exactKeys(value, ["valueId", "text"], valuePath, errors)) return;
      if (trimCleanString(value.valueId, `${valuePath}.valueId`, errors)) valueIds.push(value.valueId);
      learnerTextString(value.text, `${valuePath}.text`, errors);
    });
    if (new Set(valueIds).size !== valueIds.length) addError(errors, `${dimensionPath}.values`, "value IDs must be unique");
    const accepted = dimension.acceptedValueIds;
    if (!Array.isArray(accepted) || accepted.length < 1) {
      addError(errors, `${dimensionPath}.acceptedValueIds`, "must contain at least one accepted value ID");
    } else {
      uniqueStrings(accepted, `${dimensionPath}.acceptedValueIds`, errors, { minItems: 1 });
      const valueSet = new Set(valueIds);
      for (const acceptedId of accepted) {
        if (!valueSet.has(acceptedId)) addError(errors, `${dimensionPath}.acceptedValueIds`, `references unknown value ${acceptedId}`);
      }
    }
    if (type === "complexity" && Object.prototype.hasOwnProperty.call(dimension, "aliases")) validateAliases(dimension.aliases, valueIds, `${dimensionPath}.aliases`, errors);
    details.push({
      dimensionId: dimension.dimensionId,
      valueIds,
      acceptedValueIds: Array.isArray(accepted) ? accepted : [],
      aliases: type === "complexity" && isRecord(dimension.aliases) ? dimension.aliases : {}
    });
  });
  if (new Set(dimensionIds).size !== dimensionIds.length) addError(errors, pathName, "dimension IDs must be unique");
  return details;
}

function validateFeedback(feedback, type, referenceIds, dimensions, answer, pathName, errors) {
  if (!exactKeys(feedback, ["type", "reason", "details", "messages", "course"], pathName, errors, ["type", "reason", "details"])) return;
  if (feedback.type !== type) addError(errors, `${pathName}.type`, `must equal ${type}`);
  learnerTextString(feedback.reason, `${pathName}.reason`, errors);
  validateJsonValue(feedback.details, `${pathName}.details`, errors);
  if (Object.prototype.hasOwnProperty.call(feedback, "course")) {
    const course = feedback.course;
    const coursePath = `${pathName}.course`;
    if (exactKeys(course, ["title", "url", "section", "requiresAccount"], coursePath, errors, ["title", "url", "requiresAccount"])) {
      learnerTextString(course.title, `${coursePath}.title`, errors);
      if (Object.prototype.hasOwnProperty.call(course, "section")) learnerTextString(course.section, `${coursePath}.section`, errors);
      if (typeof course.requiresAccount !== "boolean") addError(errors, `${coursePath}.requiresAccount`, "must be boolean");
      let validUrl = false;
      try { validUrl = typeof course.url === "string" && /^https:\/\/[^\s/?#]+(?:[/?#][^\s]*)?$/.test(course.url) && new URL(course.url).protocol === "https:"; } catch { /* invalid URL */ }
      if (!validUrl) addError(errors, `${coursePath}.url`, "must be an HTTPS URL");
    }
  }
  if (!Object.prototype.hasOwnProperty.call(feedback, "messages")) return;
  if (!Array.isArray(feedback.messages)) {
    addError(errors, `${pathName}.messages`, "must be an array");
    return;
  }
  const allowedKinds = new Set(FEEDBACK_KINDS[type]);
  const targetSet = new Set(referenceIds);
  const dimensionIds = new Set(dimensions?.map((dimension) => dimension.dimensionId) ?? []);
  const validDimensionValueTargets = new Set(dimensions?.flatMap((dimension) => dimension.valueIds.map((valueId) => `${dimension.dimensionId}|${valueId}`)) ?? []);
  const validRelations = type === "ordering" && Array.isArray(answer?.orderedElementIds)
    ? answer.orderedElementIds.slice(0, -1).map((id, index) => `${id}->${answer.orderedElementIds[index + 1]}`)
    : [];
  for (const [index, message] of feedback.messages.entries()) {
    const messagePath = `${pathName}.messages[${index}]`;
    if (!exactKeys(message, ["kind", "targetId", "text"], messagePath, errors)) continue;
    if (!allowedKinds.has(message.kind)) addError(errors, `${messagePath}.kind`, `must be one of ${[...allowedKinds].join(", ")}`);
    trimCleanString(message.targetId, `${messagePath}.targetId`, errors);
    learnerTextString(message.text, `${messagePath}.text`, errors);
    const validTarget = message.kind === "wrong_option" || message.kind === "omitted_option" || message.kind === "wrong_element"
      ? targetSet.has(message.targetId)
      : message.kind === "broken_relation"
        ? validRelations.includes(message.targetId)
        : message.kind === "omitted_dimension"
          ? dimensionIds.has(message.targetId)
          : validDimensionValueTargets.has(message.targetId);
    if (!validTarget) addError(errors, `${messagePath}.targetId`, "does not reference this interaction");
  }
  const messageKeys = feedback.messages.map((message) => `${message?.kind}|${message?.targetId}`);
  if (new Set(messageKeys).size !== messageKeys.length) addError(errors, `${pathName}.messages`, "must not contain duplicate kind/targetId pairs");
}

function validateDimensionAnswer(answer, type, dimensions, pathName, errors) {
  if (!exactKeys(answer, ["type", "selectedValueIdsByDimension"], pathName, errors)) return;
  if (answer.type !== type) addError(errors, `${pathName}.type`, `must equal ${type}`);
  const selections = answer.selectedValueIdsByDimension;
  const dimensionIds = dimensions.map((dimension) => dimension.dimensionId);
  if (!isRecord(selections)) {
    addError(errors, `${pathName}.selectedValueIdsByDimension`, "must be an object");
    return;
  }
  exactIdSet(Object.keys(selections), dimensionIds, `${pathName}.selectedValueIdsByDimension`, errors);
  for (const dimension of dimensions) {
    const selectedPath = `${pathName}.selectedValueIdsByDimension.${dimension.dimensionId}`;
    const selected = selections[dimension.dimensionId];
    uniqueStrings(selected, selectedPath, errors, { minItems: 1 });
    if (Array.isArray(selected)) {
      for (const id of selected) if (!dimension.valueIds.includes(id)) addError(errors, selectedPath, `references an unknown value ${id}`);
      exactIdSet(selected, dimension.acceptedValueIds, selectedPath, errors);
    }
  }
}

function validateQuestionInternal(question, options = {}) {
  const { catalogTrackIds, allowApproachChoice = false } = options;
  const errors = [];
  if (!exactKeys(question, QUESTION_KEYS, "question", errors, REQUIRED_QUESTION_KEYS)) return errors;

  for (const key of ["questionId", "trackId", "nodeId", "mentalUnitId"]) trimCleanString(question[key], `question.${key}`, errors);
  learnerTextString(question.prompt, "question.prompt", errors);
  if (nullableString(question.difficulty, "question.difficulty", errors) && !isKnownDifficultyLabel(question.difficulty)) addError(errors, "question.difficulty", `is not in the difficulty vocabulary (${question.difficulty})`);
  if (Array.isArray(catalogTrackIds) && !catalogTrackIds.includes(question.trackId)) addError(errors, "question.trackId", `is not present in the supplied catalog (${question.trackId})`);
  for (const key of OPTIONAL_QUESTION_KEYS) {
    if (!Object.prototype.hasOwnProperty.call(question, key)) continue;
    if (key === "caseRecipe") {
      errors.push(...validateCaseRecipe(question[key]));
      if (question.trackId !== CLAUDE_CASE_TRACK) errors.push("caseRecipe: unavailable for this track");
      continue;
    }
    if (key === "questionRelation") {
      validateQuestionRelation(question[key], "question.questionRelation", errors);
      continue;
    }
    if (key === "glossaryTermIds") {
      // Bank-level checks (term exists, alias occurs in prompt/constraints) live in glossary-contract.mjs.
      if (uniqueStrings(question.glossaryTermIds, "question.glossaryTermIds", errors, { minItems: 1 })) {
        question.glossaryTermIds.forEach((termId, index) => {
          if (typeof termId === "string" && !GLOSSARY_TERM_ID_PATTERN.test(termId)) addError(errors, `question.glossaryTermIds[${index}]`, "must be a lowercase kebab-case term ID");
        });
      }
      continue;
    }
    if (key === "examMetadata") {
      if (question.trackId !== "claude-certified-architect-professional-certification") addError(errors, "question.examMetadata", "is only available for CCAR-P");
      if (!exactKeys(question.examMetadata, ["decisionSkill", "scenarioFamilyId"], "question.examMetadata", errors, ["decisionSkill"])) continue;
      if (!["knowledge", "diagnosis", "prerequisite", "next_action", "contextual_choice"].includes(question.examMetadata.decisionSkill)) {
        addError(errors, "question.examMetadata.decisionSkill", "must be one of knowledge, diagnosis, prerequisite, next_action, contextual_choice");
      }
      if (Object.prototype.hasOwnProperty.call(question.examMetadata, "scenarioFamilyId") &&
          (typeof question.examMetadata.scenarioFamilyId !== "string" || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(question.examMetadata.scenarioFamilyId))) {
        addError(errors, "question.examMetadata.scenarioFamilyId", "must be a non-empty lowercase kebab-case identifier");
      }
      continue;
    }
    if (!Array.isArray(question[key])) addError(errors, `question.${key}`, "must be an array");
    else question[key].forEach((entry, index) => {
      const validate = key === "constraints" ? learnerTextString : trimCleanString;
      validate(entry, `question.${key}[${index}]`, errors);
    });
  }

  if (!isRecord(question.interaction)) {
    addError(errors, "question.interaction", "must be an object");
    return errors;
  }
  const isApproachChoice = allowApproachChoice === true && question.interaction.type === APPROACH_CHALLENGE_INTERACTION_TYPE;
  if (typeof question.interaction.type !== "string" || (!QUESTION_INTERACTION_TYPES.includes(question.interaction.type) && !isApproachChoice)) {
    addError(errors, "question.interaction.type", `must be one of ${QUESTION_INTERACTION_TYPES.join(", ")}${allowApproachChoice === true ? `, ${APPROACH_CHALLENGE_INTERACTION_TYPE}` : ""}`);
    return errors;
  }

  const type = question.interaction.type;
  let referenceIds = [];
  let dimensions = [];
  if (type === "approach_choice") {
    if (!exactKeys(question.interaction, ["type", "scoringMethod", "options"], "question.interaction", errors)) return errors;
    if (question.interaction.scoringMethod !== SCORING_METHODS[type]) addError(errors, "question.interaction.scoringMethod", `must equal ${SCORING_METHODS[type]}`);
    if (!Array.isArray(question.interaction.options)) addError(errors, "question.interaction.options", "must be an array");
    else {
      if (question.interaction.options.length < 2) addError(errors, "question.interaction.options", "must contain at least two options");
      const optionIds = [], approachIds = [];
      question.interaction.options.forEach((option, index) => {
        const path = `question.interaction.options[${index}]`;
        if (!exactKeys(option, ["optionId", "approachId", "text", "grade", "feedback"], path, errors)) return;
        if (trimCleanString(option.optionId, `${path}.optionId`, errors)) optionIds.push(option.optionId);
        if (trimCleanString(option.approachId, `${path}.approachId`, errors)) approachIds.push(option.approachId);
        learnerTextString(option.text, `${path}.text`, errors);
        learnerTextString(option.feedback, `${path}.feedback`, errors);
        if (!["correct", "partial", "incorrect"].includes(option.grade)) addError(errors, `${path}.grade`, "must be correct, partial, or incorrect");
      });
      if (new Set(optionIds).size !== optionIds.length) addError(errors, "question.interaction.options", "option IDs must be unique");
      if (new Set(approachIds).size !== approachIds.length) addError(errors, "question.interaction.options", "approach IDs must be unique");
    }
    if (exactKeys(question.answer, ["type"], "question.answer", errors) && question.answer.type !== type) addError(errors, "question.answer.type", `must equal ${type}`);
  } else if (type === "choice_single" || type === "choice_multiple") {
    const interactionKeys = type === "choice_multiple"
      ? ["type", "scoringMethod", "options", ...(Object.hasOwn(question.interaction, "requiredSelectionCount") ? ["requiredSelectionCount"] : [])]
      : ["type", "scoringMethod", "options"];
    if (!exactKeys(question.interaction, interactionKeys, "question.interaction", errors)) return errors;
    if (type === "choice_multiple" && question.trackId === "claude-certified-architect-professional-certification" && !Object.hasOwn(question.interaction, "requiredSelectionCount")) addError(errors, "question.interaction.requiredSelectionCount", "is required for CCAR-P multiple-choice questions");
    if (question.interaction.scoringMethod !== SCORING_METHODS[type]) addError(errors, "question.interaction.scoringMethod", `must equal ${SCORING_METHODS[type]}`);
    referenceIds = validateOptionList(question.interaction.options, "question.interaction.options", errors);
    if (type === "choice_single") {
      if (exactKeys(question.answer, ["type", "optionId"], "question.answer", errors)) {
        if (question.answer.type !== type) addError(errors, "question.answer.type", `must equal ${type}`);
        if (trimCleanString(question.answer.optionId, "question.answer.optionId", errors) && !referenceIds.includes(question.answer.optionId)) addError(errors, "question.answer.optionId", "references an option that does not exist");
      }
    } else if (exactKeys(question.answer, ["type", "optionIds"], "question.answer", errors)) {
      if (question.answer.type !== type) addError(errors, "question.answer.type", `must equal ${type}`);
      const ids = question.answer.optionIds;
      uniqueStrings(ids, "question.answer.optionIds", errors, { minItems: 1 });
      if (Object.hasOwn(question.interaction, "requiredSelectionCount")) {
        if (!Number.isInteger(question.interaction.requiredSelectionCount) || question.interaction.requiredSelectionCount < 1 || question.interaction.requiredSelectionCount > referenceIds.length) addError(errors, "question.interaction.requiredSelectionCount", "must be a positive integer no greater than the option count");
        if (Array.isArray(ids) && ids.length !== question.interaction.requiredSelectionCount) addError(errors, "question.answer.optionIds", "must contain exactly requiredSelectionCount IDs");
        const countLabels = { 1: "(?:1|one)", 2: "(?:2|two|both)", 3: "(?:3|three)", 4: "(?:4|four)", 5: "(?:5|five)" };
        const countLabel = countLabels[question.interaction.requiredSelectionCount];
        if (countLabel && !new RegExp(`(?:select|choose)\\s+(?:exactly\\s+)?${countLabel}\\b`, "i").test(question.prompt)) addError(errors, "question.prompt", "must state the required number of selected options");
      }
      if (Array.isArray(ids)) for (const id of ids) if (!referenceIds.includes(id)) addError(errors, "question.answer.optionIds", `references unknown option ${id}`);
    }
  } else if (type === "ordering") {
    if (!exactKeys(question.interaction, ["type", "scoringMethod", "elements"], "question.interaction", errors)) return errors;
    if (question.interaction.scoringMethod !== SCORING_METHODS[type]) addError(errors, "question.interaction.scoringMethod", `must equal ${SCORING_METHODS[type]}`);
    referenceIds = validateElementList(question.interaction.elements, "question.interaction.elements", errors);
    if (exactKeys(question.answer, ["type", "orderedElementIds"], "question.answer", errors)) {
      if (question.answer.type !== type) addError(errors, "question.answer.type", `must equal ${type}`);
      uniqueStrings(question.answer.orderedElementIds, "question.answer.orderedElementIds", errors, { minItems: 2 });
      exactIdSet(question.answer.orderedElementIds, referenceIds, "question.answer.orderedElementIds", errors);
    }
  } else {
    if (!exactKeys(question.interaction, ["type", "scoringMethod", "dimensions"], "question.interaction", errors)) return errors;
    if (question.interaction.scoringMethod !== SCORING_METHODS[type]) addError(errors, "question.interaction.scoringMethod", `must equal ${SCORING_METHODS[type]}`);
    dimensions = validateDimensions(question.interaction.dimensions, "question.interaction.dimensions", errors, type);
    validateDimensionAnswer(question.answer, type, dimensions, "question.answer", errors);
  }

  validateFeedback(question.feedback, type, referenceIds, dimensions, question.answer, "question.feedback", errors);
  return errors;
}

export function validateQuestion(question, options = {}) {
  const errors = validateQuestionInternal(question, options);
  return { valid: errors.length === 0, errors };
}

export function validateQuestionRelations(questions) {
  const errors = [];
  if (!Array.isArray(questions)) return { valid: false, errors: ["questions: must be an array"] };
  errors.push(...validateCaseRecipes(questions));
  const byId = new Map(questions.map((question) => [question?.questionId, question]));
  for (const question of questions) {
    const relation = question?.questionRelation;
    if (!isRecord(relation)) continue;
    const label = `question ${question.questionId}`;
    if (relation.counterpartQuestionId === question.questionId) {
      addError(errors, `${label}.questionRelation.counterpartQuestionId`, "must not reference itself");
      continue;
    }
    const counterpart = byId.get(relation.counterpartQuestionId);
    if (!counterpart) {
      addError(errors, `${label}.questionRelation.counterpartQuestionId`, "does not reference a question in this track");
      continue;
    }
    const reciprocal = counterpart.questionRelation;
    if (!isRecord(reciprocal) || reciprocal.counterpartQuestionId !== question.questionId) {
      addError(errors, `${label}.questionRelation`, "must be reciprocated by its counterpart");
      continue;
    }
    for (const key of ["trackId", "nodeId", "mentalUnitId"]) {
      if (question[key] !== counterpart[key]) addError(errors, `${label}.questionRelation`, `counterpart must share ${key}`);
    }
    for (const key of ["kind", "changedCondition", "decisionBoundary"]) {
      if (relation[key] !== reciprocal[key]) addError(errors, `${label}.questionRelation.${key}`, "must match the reciprocal annotation");
    }
  }
  return { valid: errors.length === 0, errors };
}

export function isValidQuestion(question, options = {}) {
  return validateQuestion(question, options).valid;
}

export function assertValidQuestion(question, options = {}) {
  const result = validateQuestion(question, options);
  if (!result.valid) throw new QuestionContractError("Question does not satisfy the canonical contract", result.errors);
  return question;
}

export function validateCatalog(catalog, { acceptedTrackIds = ACCEPTED_TRACK_IDS } = {}) {
  const errors = [];
  if (!exactKeys(catalog, CATALOG_KEYS, "catalog", errors)) return { valid: false, errors };
  if (catalog.schemaVersion !== "patternly-content-catalog-v1") addError(errors, "catalog.schemaVersion", "must equal patternly-content-catalog-v1");
  const expectedTrackIds = Array.isArray(acceptedTrackIds) ? acceptedTrackIds : [];
  if (!Array.isArray(acceptedTrackIds) || expectedTrackIds.length === 0 || expectedTrackIds.some((trackId) => typeof trackId !== "string" || !trackId || trackId.trim() !== trackId) || new Set(expectedTrackIds).size !== expectedTrackIds.length) {
    addError(errors, "catalog.trackBindings", "must be a non-empty unique list of clean track IDs");
  }
  if (!Array.isArray(catalog.tracks)) {
    addError(errors, "catalog.tracks", "must be an array");
    return { valid: false, errors };
  }
  if (catalog.tracks.length !== expectedTrackIds.length) addError(errors, "catalog.tracks", `must contain exactly ${expectedTrackIds.length} tracks`);
  const ids = [];
  catalog.tracks.forEach((track, index) => {
    const trackPath = `catalog.tracks[${index}]`;
    if (!exactKeys(track, TRACK_KEYS, trackPath, errors, REQUIRED_TRACK_KEYS)) return;
    if (trimCleanString(track.trackId, `${trackPath}.trackId`, errors)) ids.push(track.trackId);
    trimCleanString(track.contentVersion, `${trackPath}.contentVersion`, errors);
    if (Object.hasOwn(track, "completionRule")) {
      errors.push(...validatePackageCompletionRule(track.completionRule, `${trackPath}.completionRule`).errors);
    }
  });
  if (new Set(ids).size !== ids.length) addError(errors, "catalog.tracks", "track IDs must be unique");
  exactIdSet(ids, expectedTrackIds, "catalog.tracks", errors);
  return { valid: errors.length === 0, errors };
}

export function validatePackageCompletionRule(rule, pathName = "completionRule", questions) {
  const errors = [];
  if (!exactKeys(rule, ["ruleVersion", "chapters"], pathName, errors)) return { valid: false, errors };
  if (rule.ruleVersion !== 2 && rule.ruleVersion !== 3) addError(errors, `${pathName}.ruleVersion`, "must equal 2 or 3");
  const withCoverage = rule.ruleVersion === 3;
  if (!Array.isArray(rule.chapters) || rule.chapters.length === 0) {
    addError(errors, `${pathName}.chapters`, "must be a non-empty complete chapter inventory");
    return { valid: false, errors };
  }
  const nodeIds = new Set();
  const requiredUnitIds = new Set();
  for (const [index, chapter] of rule.chapters.entries()) {
    const chapterPath = `${pathName}.chapters[${index}]`;
    if (!exactKeys(chapter, ["nodeId", "mentalUnitCount", "minimumAttemptCount", "rollingWindowSize", "qualityThreshold", ...(withCoverage ? ["units"] : [])], chapterPath, errors)) continue;
    if (withCoverage) {
      if (!Array.isArray(chapter.units) || chapter.units.length === 0 || chapter.units.length !== chapter.mentalUnitCount) addError(errors, `${chapterPath}.units`, "must declare every required mental unit exactly once");
      const seenUnits = new Set();
      for (const [unitIndex, unit] of (Array.isArray(chapter.units) ? chapter.units : []).entries()) {
        const unitPath = `${chapterPath}.units[${unitIndex}]`;
        if (!exactKeys(unit, ["mentalUnitId", "requiredCorrectQuestionCount"], unitPath, errors)) continue;
        trimCleanString(unit.mentalUnitId, `${unitPath}.mentalUnitId`, errors);
        if (seenUnits.has(unit.mentalUnitId) || requiredUnitIds.has(unit.mentalUnitId)) addError(errors, `${unitPath}.mentalUnitId`, "must be unique across the required package inventory");
        requiredUnitIds.add(unit.mentalUnitId);
        seenUnits.add(unit.mentalUnitId);
        if (unit.requiredCorrectQuestionCount !== 4) addError(errors, `${unitPath}.requiredCorrectQuestionCount`, "must equal 4");
      }
    }
    trimCleanString(chapter.nodeId, `${chapterPath}.nodeId`, errors);
    if (typeof chapter.nodeId === "string" && nodeIds.has(chapter.nodeId)) addError(errors, `${chapterPath}.nodeId`, "must be unique");
    if (typeof chapter.nodeId === "string") nodeIds.add(chapter.nodeId);
    if (!Number.isSafeInteger(chapter.mentalUnitCount) || chapter.mentalUnitCount <= 0) addError(errors, `${chapterPath}.mentalUnitCount`, "must be a positive safe integer");
    if (chapter.rollingWindowSize !== 20) addError(errors, `${chapterPath}.rollingWindowSize`, "must equal 20");
    if (chapter.qualityThreshold !== 0.8) addError(errors, `${chapterPath}.qualityThreshold`, "must equal 0.8");
    if (Number.isSafeInteger(chapter.mentalUnitCount) && chapter.mentalUnitCount > 0) {
      const required = Math.max(20, Math.ceil((4 * chapter.mentalUnitCount) / 20) * 20);
      if (!Number.isSafeInteger(required) || chapter.minimumAttemptCount !== required) addError(errors, `${chapterPath}.minimumAttemptCount`, "does not match the approved per-chapter minimum");
    }
  }
  if (questions !== undefined && Array.isArray(questions)) {
    const unitsByNode = new Map();
    const questionIds = new Set();
    for (const question of questions) {
      if (withCoverage) {
        if (!trimCleanString(question?.questionId, `${pathName}.artifactQuestion.questionId`, errors) || questionIds.has(question?.questionId)) addError(errors, `${pathName}.artifactQuestion.questionId`, "must be a unique question identity");
        questionIds.add(question?.questionId);
      }
      if (!isRecord(question) || !trimCleanString(question.nodeId, `${pathName}.artifactQuestion.nodeId`, errors) || !trimCleanString(question.mentalUnitId, `${pathName}.artifactQuestion.mentalUnitId`, errors)) continue;
      const units = unitsByNode.get(question.nodeId) ?? new Set();
      units.add(question.mentalUnitId);
      unitsByNode.set(question.nodeId, units);
    }
    if (unitsByNode.size !== nodeIds.size || [...unitsByNode.keys()].some((nodeId) => !nodeIds.has(nodeId))) {
      addError(errors, `${pathName}.chapters`, "must exactly match the complete artifact node inventory");
    }
    for (const chapter of rule.chapters) {
      const units = unitsByNode.get(chapter?.nodeId);
      if (!units || units.size !== chapter?.mentalUnitCount) addError(errors, `${pathName}.chapters`, `mental-unit count does not match artifact node ${chapter?.nodeId}`);
      if (withCoverage && Array.isArray(chapter?.units)) {
        const declared = new Set(chapter.units.map((unit) => unit?.mentalUnitId));
        if (!units || declared.size !== units.size || [...units].some((id) => !declared.has(id))) addError(errors, `${pathName}.chapters`, `required units do not exactly match artifact node ${chapter.nodeId}`);
        for (const unit of chapter.units) {
          const ids = new Set(questions.filter((question) => question?.nodeId === chapter.nodeId && question?.mentalUnitId === unit?.mentalUnitId).map((question) => question.questionId));
          if (ids.size < 4 || [...ids].some((id) => typeof id !== "string" || !id.trim())) addError(errors, `${pathName}.chapters`, `required unit ${unit?.mentalUnitId} needs at least four distinct reachable questions`);
        }
      }
    }
  }
  return { valid: errors.length === 0, errors };
}

export function assertValidCatalog(catalog) {
  const result = validateCatalog(catalog);
  if (!result.valid) throw new QuestionContractError("Catalog does not satisfy the canonical contract", result.errors);
  return catalog;
}

const DEFAULT_ROOT_DIRECTORY = path.resolve(fileURLToPath(new URL("../../", import.meta.url)));

export function loadCanonicalCatalog({ rootDirectory = DEFAULT_ROOT_DIRECTORY } = {}) {
  return JSON.parse(readFileSync(path.join(rootDirectory, "content/catalog.json"), "utf8"));
}

export function validateFixture(fixture, catalog = loadCanonicalCatalog()) {
  const errors = [];
  if (!exactKeys(fixture, QUESTION_FIXTURE_KEYS, "fixture", errors)) return { valid: false, errors };
  if (fixture.schemaVersion !== "patternly-question-fixture-v1") addError(errors, "fixture.schemaVersion", "must equal patternly-question-fixture-v1");
  const catalogResult = validateCatalog(catalog);
  errors.push(...catalogResult.errors);
  if (!Array.isArray(fixture.questions)) {
    addError(errors, "fixture.questions", "must be an array");
    return { valid: false, errors };
  }
  const trackIds = catalog && Array.isArray(catalog.tracks) ? catalog.tracks.map((track) => track.trackId) : undefined;
  const questionIds = [];
  fixture.questions.forEach((question, index) => {
    const result = validateQuestion(question, { catalogTrackIds: trackIds });
    errors.push(...result.errors.map((error) => `fixture.questions[${index}].${error.replace(/^question\.?/, "")}`));
    if (typeof question?.questionId === "string") questionIds.push(question.questionId);
  });
  errors.push(...validateQuestionRelations(fixture.questions).errors.map((error) => `fixture.${error}`));
  if (new Set(questionIds).size !== questionIds.length) addError(errors, "fixture.questions", "question IDs must be unique");
  return { valid: errors.length === 0, errors };
}

export function assertValidFixture(fixture, catalog = loadCanonicalCatalog()) {
  const result = validateFixture(fixture, catalog);
  if (!result.valid) throw new QuestionContractError("Fixture does not satisfy the canonical contract", result.errors);
  return fixture;
}

function scoreResult(maxPoints, earnedPoints, details = {}) {
  return {
    status: earnedPoints === maxPoints ? "correct" : earnedPoints > 0 ? "partial" : "incorrect",
    earnedPoints,
    maxPoints,
    ...details
  };
}

function responseShapeMatches(response, type, payloadKeys) {
  if (!isRecord(response)) return false;
  const allowedKeys = new Set(["type", ...payloadKeys]);
  if (Object.keys(response).some((key) => !allowedKeys.has(key))) return false;
  return Object.prototype.hasOwnProperty.call(response, "type") && response.type === type;
}

function normalizeDimensionValue(dimension, valueId, type) {
  if (type === "complexity" && Object.prototype.hasOwnProperty.call(dimension.aliases ?? {}, valueId)) return dimension.aliases[valueId];
  return valueId;
}

function scoreDimensionResponse(question, response) {
  const type = question.interaction.type;
  if (!responseShapeMatches(response, type, ["selectedValueIdsByDimension"])) return scoreResult(maxPointsFor(question), 0, { invalidResponse: true });
  const dimensions = question.interaction.dimensions;
  const selections = response?.selectedValueIdsByDimension;
  if (!isRecord(selections)) return scoreResult(dimensions.length, 0, { invalidResponse: true, incorrectDimensionIds: dimensions.map((dimension) => dimension.dimensionId) });
  const dimensionIds = new Set(dimensions.map((dimension) => dimension.dimensionId));
  const extraDimensions = Object.keys(selections).filter((id) => !dimensionIds.has(id));
  if (extraDimensions.length > 0) return scoreResult(dimensions.length, 0, { invalidResponse: true, extraDimensionIds: extraDimensions });
  const correctDimensionIds = [];
  const incorrectDimensionIds = [];
  const missingDimensionIds = [];
  for (const dimension of dimensions) {
    if (!Object.prototype.hasOwnProperty.call(selections, dimension.dimensionId)) {
      missingDimensionIds.push(dimension.dimensionId);
      continue;
    }
    const selected = selections[dimension.dimensionId];
    const valueIds = dimension.values.map((value) => value.valueId);
    const aliases = type === "complexity" ? (dimension.aliases ?? {}) : {};
    if (!Array.isArray(selected) || new Set(selected).size !== selected.length || selected.some((id) => !valueIds.includes(id) && !Object.prototype.hasOwnProperty.call(aliases, id))) {
      return scoreResult(dimensions.length, 0, { invalidResponse: true, incorrectDimensionIds: dimensions.map((candidate) => candidate.dimensionId) });
    }
    const normalized = selected.map((id) => normalizeDimensionValue({ ...dimension, aliases }, id, type));
    if (new Set(normalized).size !== normalized.length) {
      return scoreResult(dimensions.length, 0, { invalidResponse: true, incorrectDimensionIds: dimensions.map((candidate) => candidate.dimensionId) });
    }
    const accepted = new Set(dimension.acceptedValueIds);
    if (normalized.length === accepted.size && normalized.every((id) => accepted.has(id))) correctDimensionIds.push(dimension.dimensionId);
    else incorrectDimensionIds.push(dimension.dimensionId);
  }
  return scoreResult(dimensions.length, correctDimensionIds.length, { correctDimensionIds, incorrectDimensionIds, missingDimensionIds });
}

export function scoreQuestion(question, response) {
  assertValidQuestion(question, { allowApproachChoice: question?.interaction?.type === APPROACH_CHALLENGE_INTERACTION_TYPE });
  const type = question.interaction.type;

  if (type === APPROACH_CHALLENGE_INTERACTION_TYPE) {
    if (!responseShapeMatches(response, type, ["optionId"])) return scoreResult(1, 0, { invalidResponse: true });
    const selected = question.interaction.options.find((option) => option.optionId === response.optionId);
    if (!selected) return scoreResult(1, 0, { invalidResponse: true, selectedOptionId: response.optionId });
    return { status: selected.grade, earnedPoints: selected.grade === "correct" ? 1 : 0, maxPoints: 1, selectedOptionId: selected.optionId, grade: selected.grade };
  }

  if (type === "choice_single") {
    if (!responseShapeMatches(response, type, ["optionId"])) return scoreResult(1, 0, { invalidResponse: true });
    const selected = response?.optionId;
    const correct = selected === question.answer.optionId;
    return scoreResult(1, correct ? 1 : 0, { selectedOptionId: selected, correctOptionId: question.answer.optionId });
  }

  if (type === "choice_multiple") {
    if (!responseShapeMatches(response, type, ["optionIds"])) return scoreResult(question.interaction.options.length, 0, { invalidResponse: true });
    const expected = question.answer.optionIds;
    const selected = response?.optionIds;
    const optionIds = question.interaction.options.map((option) => option.optionId);
    if (!Array.isArray(selected) || new Set(selected).size !== selected.length || selected.some((id) => !optionIds.includes(id))) {
      return scoreResult(optionIds.length, 0, { invalidResponse: true, correctOptionIds: expected, selectedOptionIds: Array.isArray(selected) ? selected : [] });
    }
    const selectedSet = new Set(selected);
    const expectedSet = new Set(expected);
    const correctOptionIds = selected.filter((id) => expectedSet.has(id));
    const incorrectOptionIds = selected.filter((id) => !expectedSet.has(id));
    const omittedOptionIds = expected.filter((id) => !selectedSet.has(id));
    const correctlyResolvedOptionIds = optionIds.filter((id) => expectedSet.has(id) ? selectedSet.has(id) : !selectedSet.has(id));
    const earnedPoints = selected.length === 0 || incorrectOptionIds.length > 0 ? 0 : correctlyResolvedOptionIds.length;
    return scoreResult(optionIds.length, earnedPoints, { correctlyResolvedOptionIds, correctOptionIds, incorrectOptionIds, omittedOptionIds });
  }

  if (type === "ordering") {
    if (!responseShapeMatches(response, type, ["orderedElementIds"])) return scoreResult(question.answer.orderedElementIds.length - 1, 0, { invalidResponse: true });
    const expected = question.answer.orderedElementIds;
    const selected = response?.orderedElementIds;
    const known = new Set(expected);
    if (!Array.isArray(selected) || new Set(selected).size !== selected.length || selected.some((id) => !known.has(id))) {
      return scoreResult(expected.length - 1, 0, { invalidResponse: true, brokenRelations: expected.slice(0, -1).map((id, index) => `${id}->${expected[index + 1]}`) });
    }
    const expectedRelations = new Set(expected.slice(0, -1).map((id, index) => `${id}->${expected[index + 1]}`));
    const actualRelations = selected.slice(0, -1).map((id, index) => `${id}->${selected[index + 1]}`);
    const earnedPoints = actualRelations.filter((relation) => expectedRelations.has(relation)).length;
    return scoreResult(expectedRelations.size, earnedPoints, { brokenRelations: [...expectedRelations].filter((relation) => !actualRelations.includes(relation)) });
  }

  return scoreDimensionResponse(question, response);
}

function maxPointsFor(question) {
  const type = question?.interaction?.type;
  if (type === "choice_single") return 1;
  if (type === "choice_multiple") return question.interaction.options.length;
  if (type === "ordering") return question.answer.orderedElementIds.length - 1;
  if (type === "complexity" || type === "decision_matrix") return question.interaction.dimensions.length;
  return 0;
}

export function loadCanonicalFixture({ rootDirectory = path.resolve(fileURLToPath(new URL("../../", import.meta.url))) } = {}) {
  const catalog = loadCanonicalCatalog({ rootDirectory });
  const fixture = JSON.parse(readFileSync(path.join(rootDirectory, "tests/fixtures/shared-contract-fixture.json"), "utf8"));
  return { catalog, fixture };
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const { catalog, fixture } = loadCanonicalFixture();
  const result = validateFixture(fixture, catalog);
  if (!result.valid) {
    console.error(result.errors.join("\n"));
    process.exitCode = 1;
  } else {
    console.log(`Canonical fixture valid: ${fixture.questions.length} questions, ${catalog.tracks.length} tracks`);
  }
}
