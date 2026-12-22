// Language of a question (its text, not the interface). A third language needs one value in
// QUESTION_LANGUAGES and its names here: the filter, the form, the mark and the import follow.
// No "@/" alias: the Site, the API Worker, lib/demo and Node tests all load this file directly.

import { QUESTION_LANGUAGES, isOneOf } from "./canonical-values.ts";

export type QuestionLanguage = (typeof QUESTION_LANGUAGES)[number];

/** Language of a question that does not say which one it is. */
export const DEFAULT_QUESTION_LANGUAGE: QuestionLanguage = "pt-BR";

/** Displayed name of each language, by interface locale. */
const NAMES: Record<QuestionLanguage, { en: string; "pt-BR": string }> = {
  "pt-BR": { en: "Portuguese", "pt-BR": "Português" },
  en: { en: "English", "pt-BR": "Inglês" },
};

export function questionLanguageName(locale: "en" | "pt-BR", language: string) {
  return isOneOf(QUESTION_LANGUAGES, language) ? NAMES[language][locale] : language;
}

/** "PT", "EN": the mark shown beside a question. */
export const questionLanguageCode = (language: string) => language.split("-")[0].toUpperCase();

/**
 * Choices of an exam filter (board, organization...) for the chosen language: without the entries that
 * belong to another one, except those already selected. An empty `language` keeps them all.
 */
export const inQuestionLanguage = <T extends { id: number; language?: QuestionLanguage }>(items: readonly T[] | undefined, language: string, selected: readonly number[]) =>
  (items ?? []).filter((item) => !language || !item.language || item.language === language || selected.includes(item.id));

/** The languages in `values` that exist, in canonical order (GET /api/meta). */
export const sortQuestionLanguages = (values: unknown[]) => QUESTION_LANGUAGES.filter((language) => values.includes(language));

/**
 * The `languages` filter: values separated by commas, as in the other multiple filters. None means
 * every language; an unknown value returns null (the caller answers 400).
 */
export function parseQuestionLanguages(values: string[]): QuestionLanguage[] | null {
  const parts = values.flatMap((value) => value.split(",")).map((value) => value.trim()).filter(Boolean);
  return parts.every((value) => isOneOf(QUESTION_LANGUAGES, value)) ? [...new Set(parts as QuestionLanguage[])] : null;
}

const comparable = (value: string) => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z]+/g, " ").trim();

/** Reads a language written by a person ("Português", "pt-BR", "Inglês", "English", "en"); null when unknown. */
export function readQuestionLanguage(value: string): QuestionLanguage | null {
  const wanted = comparable(value);
  return QUESTION_LANGUAGES.find((language) =>
    [language, language.split("-")[0], ...Object.values(NAMES[language])].some((name) => comparable(name) === wanted)) ?? null;
}
