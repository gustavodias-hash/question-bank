import { DEFAULT_QUESTION_LANGUAGE, readQuestionLanguage, type QuestionLanguage } from "./question-language.ts";
import { parseQuestionYear } from "./year.ts";

export type ParsedOption = {
  label: string;
  content: string;
  position: number;
};

export type ParsedBaseText = {
  key: string;
  title: string;
  content: string;
  questionRange: string | null;
  questionNumbers: number[];
};

export type ParsedCandidate = {
  detectedNumber: string;
  rawText: string;
  statement: string;
  language: QuestionLanguage;
  options: ParsedOption[];
  answerKey: string | null;
  comment: string | null;
  commentOrigin: string;
  commentReviewStatus: string;
  baseTextKey: string | null;
  board: string | null;
  organization: string | null;
  contest: string | null;
  role: string | null;
  year: number | null;
  explicitDiscipline: string | null;
  explicitTopic: string | null;
  explicitSubtopic: string | null;
  sourceType: string | null;
  difficulty: string | null;
  status: string | null;
  metadata: Record<string, string | null>;
  conflicts: Array<{ field: string; values: string[] }>;
  suggestedDiscipline: string | null;
  suggestedTopic: string | null;
  suggestedSubtopic: string | null;
  classificationMethod: "Automática" | "Metadado explícito";
  classificationConfidence: "Alta" | "Média" | "Baixa";
  classificationReviewRequired: boolean;
  confidence: number;
  warnings: string[];
};

export type ParsedImport = {
  normalizedText: string;
  candidates: ParsedCandidate[];
  baseTexts: ParsedBaseText[];
  answerKeyCount: number;
  warnings: string[];
};

// The terms exist in Portuguese and in English. English prose starts sentences with "Answer", "Comment"
// or "Question" much more often, so the English terms ask for more: a colon, a number or a capital.
const explicitQuestionPatterns = [
  /^\s*(?:QUEST(?:Ã|A)O|Q\.?)\s*[º°#-]*(\d{1,6})\s*[:.)-]?\s*(.*)$/i,
  // "Question 4 depends on..." is a sentence, not a header.
  /^(?:QUESTION|[Qq]uestion)\s*[º°#-]*(\d{1,6})(?![\d,'’]|\s+[a-z])\s*[:.)-]?\s*(.*)$/,
];
const questionPatterns = [...explicitQuestionPatterns, /^\s*(\d{1,4})\s*[.)-]\s+(.+)$/];
const optionPattern = /^\s*(?:\(([A-Z])\)|([A-Z])[).:-])\s*(.*)$/i;
const firstOptionPattern = /^(?:\(A\)|A[).:-])\s+\S/;
const bareTrueFalsePattern = /^\s*(CERTO|ERRADO)\s*$/i;
const englishTrueFalsePattern = /^(TRUE|FALSE)$/i;
const optionsHeadingPattern = /^ALTERNATIVAS\s*[:.-]?\s*$/i;
const englishOptionsHeadingPattern = /^(?:OPTIONS\s*:?|Options\s*:?|options\s*:)$/;
const statementHeadingPattern = /^ENUNCIADO\s*[:.-]?\s*$/i;
const englishStatementHeadingPattern = /^STATEMENT\s*:$/i;
const baseTextPattern = /^\s*(TEXTO\s*-?\s*BASE(?:\s+\d{1,6})?|TEXTO\s+PARA\s+AS\s+QUEST(?:ÕES|OES).*)\s*[:.-]?\s*$/i;
const englishBaseTextPattern = /^(?=[A-Z]|.*:$)(?:BASE\s*-?\s*TEXT|[Bb]ase\s*-?\s*[Tt]ext|PASSAGE|[Pp]assage)(?:\s+\d{1,6})?\s*[:.-]?$/;
const englishSharedTextPattern = /^(?:(?:BASE\s*-?\s*)?TEXT|PASSAGE)\s+FOR\s+(?:THE\s+)?QUESTIONS\s+\d{1,4}\s*(?:TO|THROUGH|AND|[-–])\s*\d{1,4}\s*[:.-]?$/i;
const englishInlineBasePattern = /^(?:BASE\s*-?\s*TEXT|PASSAGE)\s*:$/i;
const englishBaseReferencePattern = /^(?:BASE\s*-?\s*TEXT|PASSAGE)\s*:\s*((?:(?:BASE\s*-?\s*TEXT|PASSAGE|TEXTO\s*-?\s*BASE)\s+)?\d{1,6})$/i;
const answerHeadingPattern = /^\s*(GABARITO|RESPOSTAS?)\s*[:.-]?\s*$/i;
const answerHeadingStartPattern = /^\s*(GABARITO|RESPOSTAS?)\s*[:.-]?\s*(.*)$/i;
// "ANSWER KEY" and "ANSWERS" (group 1) name a key by themselves; "ANSWER" needs the colon.
const englishAnswerHeadingPattern = /^(?:(ANSWER\s+KEY|(?:CORRECT\s+)?ANSWERS)\s*[:.-]?|(?:CORRECT\s+)?ANSWER\s*:)\s*(.*)$/i;
const blankEnglishAnswerPattern = /^(?:ANSWER\s+KEY|(?:CORRECT\s+)?ANSWERS?)\s*:$/i;
const inlineAnswerPattern = /^\s*GABARITO\s*:\s*([A-Z]|ANULAD[AO]?|NULA|ANNULLED)\s*$/i;
const englishAnswerLabel = "(?:(?:ANSWER\\s+KEY|(?:CORRECT\\s+)?ANSWER|ANS)\\s*:|ANS\\s*\\.\\s*:?)";
const englishInlineAnswerPattern = new RegExp(`^${englishAnswerLabel}\\s*([A-Z]|ANULAD[AO]?|NULA|ANNULLED)$`, "i");
// "Answer: B) Paris", "Answer: B. Paris" and "Answer: (B)": the letter, then the text of the option.
const answerWithTextPattern = new RegExp(`^(?:GABARITO\\s*:|${englishAnswerLabel})\\s*(?:\\(([A-Z])\\)\\s*|([A-Z])(?:\\)\\s*|\\.(?:\\s+|$)))(.*)$`, "i");
const trueFalseAnswerPattern = new RegExp(`^(?:GABARITO\\s*:\\s*(CERTO|ERRADO)|${englishAnswerLabel}\\s*(TRUE|FALSE))\\.?$`, "i");
const lowerOptionPattern = /^(?:(\()([a-z])\)\s*|([a-z])(?:(\))\s*|\.(?:\s+|$)))(.*)$/;
const keyEntry = "(\\d{1,4})\\s*[-.:)]?\\s*([A-Z]|ANULAD[AO]|NULA|ANNULLED)";
const keyEntriesPattern = new RegExp(`(?:^|[\\s,;|])${keyEntry}(?=[\\s,;|]|$)`, "gi");
const keyLinePattern = new RegExp(`^(?:${keyEntry}(?:[\\s,;|]+|$))+$`, "i");
const commentMarkerPattern = /^\s*(COMENT(?:Á|A)RIO(?:\s+DA\s+QUEST(?:Ã|A)O)?|RESOLU(?:ÇÃ|CA)O(?:\s+COMENTADA)?|EXPLICA(?:ÇÃ|CA)O|JUSTIFICATIVA)\s*[:.-]\s*(.*)$/i;
const englishCommentMarkerPattern = /^(?:COMMENT|EXPLANATION|SOLUTION)\s*:\s*(.*)$/i;

const isExplicitQuestion = (line: string) => explicitQuestionPatterns.some((pattern) => pattern.test(line));
const isTrueFalse = (line: string) => bareTrueFalsePattern.test(line) || englishTrueFalsePattern.test(line);
const isOptionsHeading = (line: string) => optionsHeadingPattern.test(line) || englishOptionsHeadingPattern.test(line);
const inlineAnswerOf = (line: string) => line.match(inlineAnswerPattern) ?? line.match(englishInlineAnswerPattern);
// The text of an answer and the one of its option, whatever the capitals, the accents, the spaces and the final
// punctuation. Signs and symbols count: "−5" is not "5".
const answerText = (value: string) => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim().replace(/\s*[.;,]+$/, "");
const answerValue = (value: string) => (/ANULAD|NULA|ANNULLED/i.test(value) ? "ANULADA" : value.toUpperCase());

/** Language of the terms in these lines. Portuguese wins when both appear: it is the original format. */
function termLanguage(lines: string[]): QuestionLanguage | null {
  const uses = (patterns: RegExp[]) => lines.some((line) => patterns.some((pattern) => pattern.test(line)));
  if (uses([/^QUEST(?:Ã|A)O\s*[º°#-]*\d/i, baseTextPattern, inlineAnswerPattern, commentMarkerPattern, optionsHeadingPattern, statementHeadingPattern, bareTrueFalsePattern]) ||
      lines.some(isStandaloneAnswerHeading)) return "pt-BR";
  if (uses([explicitQuestionPatterns[1], englishBaseTextPattern, englishSharedTextPattern, englishBaseReferencePattern, englishInlineAnswerPattern, englishCommentMarkerPattern,
    englishOptionsHeadingPattern, englishStatementHeadingPattern, englishTrueFalsePattern]) || lines.some((_, index) => opensEnglishAnswerKey(lines, index))) return "en";
  return null;
}

function markerLine(line: string) {
  return line
    .trim()
    .replace(/^#{1,6}\s*/, "")
    .replace(/^(?:\*\*|__)(.*?)(?:\*\*|__)$/, "$1")
    .trim();
}

function isStandaloneAnswerHeading(line: string) {
  const normalized = markerLine(line);
  if (answerHeadingPattern.test(normalized)) return true;
  if (answerWithTextPattern.test(normalized)) return false;
  const heading = normalized.match(answerHeadingStartPattern);
  return Boolean(heading?.[2] && /(?:^|\s)\d{1,4}\s*[-.:)]?\s*(?:[A-Z]|ANULAD[AO]?|NULA)(?=\s|[,;|]|$)/i.test(heading[2]));
}

/** An English heading opens the answer key of the document only when entries such as "1 B" follow it. */
function opensEnglishAnswerKey(structure: string[], index: number) {
  const heading = structure[index].match(englishAnswerHeadingPattern);
  if (!heading) return false;
  const countEntries = (line: string) => (keyLinePattern.test(line) ? [...line.matchAll(keyEntriesPattern)].length : 0);
  let entries = countEntries(heading[2]);
  if (heading[2] && !entries) return false;
  for (const line of structure.slice(index + 1)) {
    if (optionPattern.test(line) || isTrueFalse(line) || englishCommentMarkerPattern.test(line) || commentMarkerPattern.test(line) || englishAnswerHeadingPattern.test(line)) break;
    entries += countEntries(line);
  }
  // "Answer: 5 A" is one answer with a unit; a key opened by the singular has at least two entries.
  return entries >= (heading[1] ? 1 : 2);
}

/** Options with capital letters, even in a format that is not read, such as "A - Rome" or "A)" alone in the line. */
function hasCapitalOptions(lines: string[]) {
  const first = lines.findIndex((line) => /^\(?A\s*[).:–—-]/.test(line));
  return first >= 0 && lines.slice(first + 1).some((line) => /^\(?B\s*[).:–—-]/.test(line));
}

type LowerOption = { index: number; label: string; content: string };

/**
 * The options of a question written with small letters: the last sequence that starts at "a" and never skips
 * a letter, always with the same marker. Empty when there is none: then those lines are part of the text.
 */
function lowerCaseOptions(lines: string[]): LowerOption[] {
  const byStyle = new Map<string, LowerOption[]>();
  lines.forEach((line, index) => {
    const match = line.match(lowerOptionPattern);
    if (!match) return;
    const style = match[1] ? "()" : match[4] ?? ".";
    byStyle.set(style, [...(byStyle.get(style) ?? []), { index, label: (match[2] ?? match[3]).toUpperCase(), content: match[5].trim() }]);
  });
  const sequences = [...byStyle.values()]
    .map((markers) => markers.slice(Math.max(0, markers.findLastIndex((marker) => marker.label === "A"))))
    .filter((markers) => markers.length >= 2 && markers[0].content && markers[1].content && markers.every((marker, position) => marker.label === String.fromCharCode(65 + position)))
    .sort((left, right) => right[0].index - left[0].index);
  // "a." and "b." inside an option of a list "a)", "b)", "c)" are part of that option.
  return sequences.find((sequence) => !sequences.some((outer) => outer[0].index < sequence[0].index && outer.at(-1)!.index > sequence[0].index)) ?? [];
}

function cleanLines(text: string) {
  return text
    .replace(/^\uFEFF/, "")
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "")
    .replace(/\r\n?/g, "\n")
    .trim();
}

export class ImportFormatError extends Error {}

// Code fences are literal text: their contents must never become delimiters.
function structuralLines(lines: string[]) {
  let fence = "";
  return lines.map((line) => {
    const marker = line.trim().match(/^(`{3,}|~{3,})/);
    if (marker) {
      if (!fence) fence = marker[1];
      else if (marker[1][0] === fence[0] && marker[1].length >= fence.length) fence = "";
      return "";
    }
    return fence ? "" : markerLine(line);
  });
}

function importYear(value: string | null, context: string) {
  const year = parseQuestionYear(value);
  if (year === undefined) throw new ImportFormatError(`${context}: ano inválido. Use quatro dígitos (AAAA), de 1000 a 9999, ou deixe vazio.`);
  return year;
}

// The extractors share the structural parser. Join only apparent visual wraps
// after fields have been separated, so headings and alternatives remain intact.
export function joinWrappedProse(text: string) {
  const structural = /^(?:[-•]\s|\d+[.)]\s|[IVXLCDM]+[.)]\s|[A-Za-z][.)]\s|#{1,6}\s|(?:QUEST(?:Ã|A)O|TEXTO[- ]BASE|GABARITO|COMENT(?:Á|A)RIO|ALTERNATIVAS|ENUNCIADO|QUESTION|BASE[- ]TEXT|PASSAGE|ANSWER KEY|(?:CORRECT )?ANSWER|COMMENT|EXPLANATION|SOLUTION|OPTIONS|STATEMENT)\s*:)/i;
  return text.split(/(\n\s*\n)/).map((paragraph) => {
    if (/^\n\s*\n$/.test(paragraph)) return paragraph;
    const lines = paragraph.split("\n");
    // Short lines with a repeated verse-like shape are ambiguous: retain them.
    if (lines.length >= 4 && lines.every((line) => line.length < 45 && !/[.!?]$/.test(line.trim()))) return paragraph;
    const joined: string[] = [];
    for (const line of lines) {
      const previous = joined.at(-1);
      const current = line.trim();
      if (!previous || !current || structural.test(current) || structural.test(previous) ||
          (!/[.!?\-]$/.test(previous) && /^[A-ZÁÉÍÓÚÀÂÊÔÃÕ]/.test(current))) {
        joined.push(line);
        continue;
      }
      const hyphenated = /[\p{L}]{4,}-$/u.test(previous) && /^(?:tiv[oa]s?|mente|ções?|dad[ea]s?)\b/iu.test(current);
      if (hyphenated) joined[joined.length - 1] = previous.slice(0,-1) + current;
      else if (previous.endsWith("-") && /^\p{Ll}/u.test(current)) joined[joined.length - 1] = previous + current;
      else if (!/[.!?]$/.test(previous) || /^\p{Ll}/u.test(current)) joined[joined.length - 1] = previous + " " + current;
      else joined.push(line);
    }
    return joined.join("\n");
  }).join("");
}

function questionMatch(line: string) {
  const normalized = markerLine(line);
  for (const pattern of questionPatterns) {
    const match = normalized.match(pattern);
    if (match) return { number: match[1], tail: match[2]?.trim() ?? "" };
  }
  return null;
}

function parseAnswerKey(lines: string[]) {
  const answers = new Map<number, string>();
  let inAnswerSection = false;
  for (const originalLine of lines) {
    const line = markerLine(originalLine);
    const heading = line.match(answerHeadingStartPattern) ?? line.match(englishAnswerHeadingPattern);
    let answerLine = line;
    if (heading) {
      inAnswerSection = true;
      answerLine = heading[2] || "";
    }
    const compactMatches = inAnswerSection ? [...answerLine.matchAll(keyEntriesPattern)] : [];
    for (const match of compactMatches) answers.set(Number(match[1]), answerValue(match[2]));
  }
  return answers;
}

function readMetadata(text: string) {
  const read = (label: string, separator: string) => text.match(new RegExp(`^\\s*${label}\\s*${separator}\\s*(.+)$`, "im"))?.[1]?.trim() || null;
  const value = (label: string, english: string) => read(label, "[:.-]") ?? read(english, ":");
  // "Year: 1990 to 2000" may be in a table before the first question: only a valid year is one of the exam.
  const englishYear = read("YEAR", ":");
  const yearRaw = read("ANO", "[:.-]") ?? (parseQuestionYear(englishYear) ? englishYear : null);
  return {
    board: value("BANCA", "EXAM[ -]?BOARD"),
    organization: value("(?:ÓRGÃO|ORGAO)", "INSTITUTION"),
    contest: value("(?:CONCURSO|PROVA)", "EXAM"),
    role: value("CARGO", "ROLE"),
    language: value("IDIOMA", "LANGUAGE"),
    year: importYear(yearRaw, "Cabeçalho"),
  };
}

function rangeNumbers(value: string) {
  const pair = value.match(/QUESTIONS\s*(\d{1,4})\s*AND\s*(\d{1,4})/i);
  if (pair) return [Number(pair[1]), Number(pair[2])];
  const match = value.match(/QUEST(?:ÕES|OES)\s*(\d{1,4})\s*(?:A|ATÉ|ATE|-)\s*(\d{1,4})/i) ?? value.match(/QUESTIONS\s*(\d{1,4})\s*(?:TO|THROUGH|[-–])\s*(\d{1,4})/i);
  if (!match) return [];
  const start = Number(match[1]);
  const end = Number(match[2]);
  if (!start || !end || end < start || end - start > 100) return [];
  return Array.from({ length: end - start + 1 }, (_, index) => start + index);
}

function isBaseBlock(line: string, index: number, firstQuestion: number) {
  const marker = markerLine(line);
  if (![baseTextPattern, englishBaseTextPattern, englishSharedTextPattern].some((pattern) => pattern.test(marker))) return false;
  // A blank TEXTO-BASE: or PASSAGE: inside a question starts inline content, not a new block.
  return !(index > firstQuestion && (/^TEXTO\s*-?\s*BASE\s*:\s*$/i.test(marker) || englishInlineBasePattern.test(marker)));
}

function detectBaseTexts(lines: string[], questionStarts: Array<{ index: number; number: number }>) {
  const headers = structuralLines(lines)
    .map((line, index) => (isBaseBlock(line, index, questionStarts[0]?.index ?? Infinity) ? { line: markerLine(line), index } : null))
    .filter((value): value is { line: string; index: number } => Boolean(value));

  return headers
    .map((header, position): ParsedBaseText | null => {
      const nextQuestion = questionStarts.find((question) => question.index > header.index);
      const nextHeader = headers[position + 1];
      const end = Math.min(nextQuestion?.index ?? lines.length, nextHeader?.index ?? lines.length);
      const body = lines.slice(header.index + 1, end);
      const rangeLine = body.find((line) => /^(?:QUEST(?:ÕES|OES)\s*\d+\s*(?:A|ATÉ|ATE|-)|QUESTIONS\s*\d+\s*(?:TO|THROUGH|AND|[-–]))\s*\d+\s*$/i.test(markerLine(line)));
      let numbers = rangeNumbers(header.line);
      if (!numbers.length && rangeLine) numbers = rangeNumbers(markerLine(rangeLine));
      if (!numbers.length && nextQuestion) numbers = [nextQuestion.number];
      // Only the first nonblank line may name a base text. A later TÍTULO:
      // belongs to the original content, including in legacy files.
      const firstLine = body.findIndex((line) => line.trim());
      const titleMatch = firstLine >= 0 ? body[firstLine].match(/^\s*T[ÍI]TULO\s*:\s*(.*)$/i) : null;
      const content = body.filter((line,index) => index !== (titleMatch ? firstLine : -1) && line !== rangeLine).join("\n").trim();
      if (!content) return null;
      return {
        key: `text-base-${header.line.match(/\d{1,6}/)?.[0] || position + 1}`,
        title: titleMatch?.[1]?.trim() || header.line.replace(/[:.-]+$/, "").trim(),
        content,
        questionRange: rangeLine?.trim() || null,
        questionNumbers: numbers,
      };
    })
    .filter((value): value is ParsedBaseText => Boolean(value));
}

export const classificationRules = [
  {
    discipline: "Língua Portuguesa",
    areas: [
      { topic: "Interpretação textual", keywords: ["interpretação textual", "interpretação", "compreensão", "tipologia textual"] },
      { topic: "Coesão e coerência", keywords: ["coesão", "coerência"] },
      { topic: "Ortografia e pontuação", keywords: ["ortografia", "pontuação"] },
      { topic: "Concordância", keywords: ["concordância verbal", "concordância nominal", "concordância"] },
      { topic: "Regência", keywords: ["regência verbal", "regência nominal", "regência"] },
      { topic: "Morfossintaxe", keywords: ["pronomes", "pronome", "sintaxe"] },
      { topic: "Semântica", keywords: ["semântica"] },
    ],
  },
  {
    discipline: "Matemática",
    areas: [
      { topic: "Conjuntos numéricos", keywords: ["conjuntos numéricos", "conjunto numérico"] },
      { topic: "Razão e proporção", keywords: ["razão", "proporção", "regra de três"] },
      { topic: "Porcentagem e juros", keywords: ["porcentagem", "juros"] },
      { topic: "Funções", keywords: ["funções", "função"] },
      { topic: "Progressões", keywords: ["progressão aritmética", "progressão geométrica", "pa", "pg"] },
      { topic: "Geometria e medidas", keywords: ["geometria", "sistema métrico"] },
      { topic: "Análise combinatória", keywords: ["análise combinatória", "combinação", "arranjo", "permutação"] },
      { topic: "Probabilidade e estatística", keywords: ["probabilidade", "estatística"] },
      { topic: "Raciocínio lógico", keywords: ["lógica", "raciocínio lógico"] },
    ],
  },
  {
    discipline: "Informática",
    areas: [
      { topic: "Hardware e software", keywords: ["hardware", "software"] },
      { topic: "Sistemas operacionais", keywords: ["windows", "sistemas operacionais", "sistema operacional"] },
      { topic: "Redes e Internet", keywords: ["redes", "rede", "internet", "correio eletrônico", "e-mail", "email"] },
      { topic: "Segurança da informação", keywords: ["segurança da informação", "malware", "phishing", "antivírus"] },
      { topic: "Aplicativos de escritório", keywords: ["word", "excel", "powerpoint", "planilha", "apresentação de slides"] },
    ],
  },
  {
    discipline: "Direito Administrativo",
    areas: [
      { topic: "Princípios administrativos", keywords: ["princípios administrativos", "princípio administrativo"] },
      { topic: "Administração Pública", keywords: ["administração pública"] },
      { topic: "Atos administrativos", keywords: ["atos administrativos", "ato administrativo"] },
      { topic: "Poderes administrativos", keywords: ["poderes administrativos", "poder administrativo"] },
      { topic: "Agentes públicos", keywords: ["agentes públicos", "agente público", "servidor público"] },
      { topic: "Responsabilidade civil do Estado", keywords: ["responsabilidade civil do estado"] },
      { topic: "Serviços públicos", keywords: ["serviços públicos", "serviço público"] },
      { topic: "Licitações e contratos", keywords: ["licitações", "licitação", "contratos administrativos", "contrato administrativo"] },
      { topic: "Processo administrativo", keywords: ["processo administrativo"] },
    ],
  },
  {
    discipline: "Legislação Local",
    areas: [
      { topic: "Lei Orgânica de Rio Verde", keywords: ["lei orgânica de rio verde", "lei orgânica"] },
      { topic: "Regimento Interno da Câmara", keywords: ["regimento interno da câmara", "regimento interno"] },
      { topic: "Estatuto dos Servidores", keywords: ["estatuto dos servidores"] },
      { topic: "Plano de Cargos", keywords: ["plano de cargos", "pccr"] },
      { topic: "Estrutura Organizacional", keywords: ["estrutura organizacional"] },
      { topic: "Legislação municipal de Rio Verde", keywords: ["legislação municipal de rio verde", "rio verde"] },
    ],
  },
] as const;

const classificationBoostTopics = new Set([
  "excel", "word", "powerpoint", "windows", "correio eletrônico",
  "lei orgânica de rio verde", "regimento interno da câmara",
  "estatuto dos servidores", "legislação municipal de rio verde",
]);

export type RuleClassification = {
  discipline: string | null;
  topic: string | null;
  subtopic: string | null;
  confidence: "Alta" | "Média" | "Baixa";
  reviewRequired: boolean;
  matchedTerms: string[];
};

function normalizeRuleText(value: string) {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase("pt-BR");
}

function displayTerm(value: string) {
  return value ? `${value.charAt(0).toLocaleUpperCase("pt-BR")}${value.slice(1)}` : value;
}

function includesRuleTerm(content: string, term: string) {
  const escaped = normalizeRuleText(term).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(^|[^a-z0-9])${escaped}([^a-z0-9]|$)`).test(content);
}

export function classifyQuestionText(content: string): RuleClassification {
  const normalized = normalizeRuleText(content);
  const ranked = classificationRules
    .map((rule) => {
      const areas = rule.areas.map((area) => {
        const matches = area.keywords.filter((keyword) => includesRuleTerm(normalized, keyword));
        const boosted = matches.filter((keyword) =>
          classificationBoostTopics.has(keyword),
        ).length;
        return { ...area, matches, score: matches.length * 10 + boosted * 5 };
      });
      const bestArea = [...areas].sort((left, right) => right.score - left.score)[0];
      const matchedTerms = areas.flatMap((area) => area.matches);
      return {
        discipline: rule.discipline,
        bestArea,
        matchedTerms,
        score: areas.reduce((total, area) => total + area.score, 0),
      };
    })
    .sort((a, b) => b.score - a.score);
  const best = ranked[0];
  if (!best || best.score === 0 || !best.bestArea?.matches.length) {
    return {
      discipline: null,
      topic: null,
      subtopic: null,
      confidence: "Baixa",
      reviewRequired: true,
      matchedTerms: [],
    };
  }
  const tied = ranked[1]?.score === best.score;
  const boosted = best.matchedTerms.some((term) => classificationBoostTopics.has(term));
  const confidence: RuleClassification["confidence"] = tied
    ? "Baixa"
    : best.matchedTerms.length >= 2 || boosted
      ? "Alta"
      : "Média";
  const mostSpecificTerm = [...best.bestArea.matches].sort((left, right) => right.length - left.length)[0];
  const subtopic = normalizeRuleText(mostSpecificTerm) === normalizeRuleText(best.bestArea.topic)
    ? null
    : displayTerm(mostSpecificTerm);
  return {
    discipline: best.discipline,
    topic: best.bestArea.topic,
    subtopic,
    confidence,
    reviewRequired: confidence !== "Alta",
    matchedTerms: best.matchedTerms,
  };
}

export function parseImportText(input: string): ParsedImport {
  const normalizedText = cleanLines(input);
  const lines = normalizedText.split("\n");
  const structure = structuralLines(lines);
  const possibleStarts = structure.map((line, index) => {
    const match = questionMatch(line);
    return match ? { index, number: Number(match.number), match } : null;
  }).filter((value): value is { index:number; number:number; match:{number:string;tail:string} } => Boolean(value));
  const allStarts = possibleStarts.filter((start, position) => {
    if (isExplicitQuestion(markerLine(lines[start.index]))) return true;
    const preceding = possibleStarts.slice(0,position).findLast((item)=>isExplicitQuestion(structure[item.index]));
    if (preceding) {
      const explicitOptions = structure.findIndex((line,index)=>index>preceding.index && isOptionsHeading(line) && line.endsWith(":"));
      const nextExplicit = possibleStarts.slice(position+1).find((item)=>isExplicitQuestion(structure[item.index]));
      if (explicitOptions > start.index && explicitOptions < (nextExplicit?.index ?? Infinity)) return false;
    }
    // Keep legacy numbered questions, including mixed files. A numbered list
    // inside a comment is not a question unless it has its own alternatives.
    const end = possibleStarts[position + 1]?.index ?? lines.length;
    const ownOptions = structure.slice(start.index + 1, end).filter((line) => optionPattern.test(line) || isTrueFalse(line));
    return ownOptions.length >= 2 || (position === 0 && possibleStarts.length === 1);
  });
  const lastQuestionStart = allStarts.at(-1)?.index ?? -1;
  const answerHeadingIndex = structure.findIndex((line,index) => index > lastQuestionStart && (isStandaloneAnswerHeading(line) || opensEnglishAnswerKey(structure, index)));
  const scanEnd = answerHeadingIndex >= 0 ? answerHeadingIndex : lines.length;
  const starts = allStarts.filter((start) => start.index < scanEnd);
  if (new Set(starts.map((start) => start.number)).size !== starts.length) throw new ImportFormatError("Há números de questão repetidos no documento. Use um número único por questão.");
  const answers = answerHeadingIndex >= 0 ? parseAnswerKey(lines.slice(answerHeadingIndex)) : new Map<number,string>();
  const baseTexts = detectBaseTexts(lines.slice(0,scanEnd), starts.map(({index,number})=>({index,number})));
  if (new Set(baseTexts.map((base) => base.key)).size !== baseTexts.length) throw new ImportFormatError("Há identificadores de texto-base repetidos. Use um identificador único por texto-base.");
  const baseHeaders = new Set(structure.map((line,index)=>isBaseBlock(line,index,starts[0]?.index ?? Infinity)?index:-1).filter((index)=>index>=0));
  const documentMetadata = readMetadata(structure.slice(0, Math.min(starts[0]?.index ?? 0, ...baseHeaders)).join("\n"));
  const documentLanguage = termLanguage(structure);
  const labels: Record<string,string> = {
    DISCIPLINA:"discipline", ASSUNTO:"topic", SUBASSUNTO:"subtopic", BANCA:"board",
    ORGAO:"organization", CONCURSO:"contest", PROVA:"contest", CARGO:"role", ANO:"year",
    ORIGEM:"sourceType", DIFICULDADE:"difficulty", STATUS:"status", IDIOMA:"language", TEXTOBASE:"baseText",
    ORIGEMDOCOMENTARIO:"commentOrigin", STATUSDOCOMENTARIO:"commentReviewStatus",
  };
  const englishLabels: Record<string,string> = {
    SUBJECT:"discipline", TOPIC:"topic", SUBTOPIC:"subtopic", EXAMBOARD:"board", INSTITUTION:"organization",
    EXAM:"contest", ROLE:"role", YEAR:"year", SOURCE:"sourceType", DIFFICULTY:"difficulty", LANGUAGE:"language",
    COMMENTSOURCE:"commentOrigin", COMMENTSTATUS:"commentReviewStatus",
  };
  // The values that the interface shows, in both languages (enums in lib/i18n/sections/core.ts).
  const originNames: Record<string,string> = {
    oficial:"Oficial", "material externo":"Material externo", manual:"Manual", "gerada por ia":"Gerada por IA",
    official:"Oficial", "external material":"Material externo", "ai generated":"Gerada por IA",
  };
  const statusNames: Record<string,string> = {
    ativa:"Ativa", anulada:"Anulada", desatualizada:"Desatualizada", "sem gabarito":"Sem gabarito", "em revisao":"Em revisão",
    active:"Ativa", annulled:"Anulada", outdated:"Desatualizada", "no answer key":"Sem gabarito", "under review":"Em revisão",
  };
  const commentOriginNames: Record<string,string> = {
    "material original":"Material original",
    chatgpt:"ChatGPT",
    manual:"Manual",
    "nao informada":"Não informada",
    "elaborado pelo professor":"Elaborado pelo professor",
    "original material":"Material original",
    "not provided":"Não informada",
    "written by the instructor":"Elaborado pelo professor",
  };
  const commentStatusNames: Record<string,string> = {
    "nao revisado":"Não revisado",
    revisado:"Revisado",
    "not reviewed":"Não revisado",
    reviewed:"Revisado",
  };

  const candidates = starts.map((start,position): ParsedCandidate => {
    const nextStart = starts[position+1]?.index ?? scanEnd;
    const interveningBase = [...baseHeaders].find((index)=>index>start.index&&index<nextStart);
    const blockLines = lines.slice(start.index, interveningBase ?? nextStart);
    const blockStructure = structure.slice(start.index, interveningBase ?? nextStart);
    const hasOptions = (part: string[]) => part.some((line) => firstOptionPattern.test(line) || isOptionsHeading(line) || isTrueFalse(line));
    // "Solution: 10 g of salt" before the options is part of the statement; the comment comes after them or after the answer.
    // A list of the comment that comes next does not make the options.
    const untilNextPart = (part: string[]) => {
      const end = part.findIndex((line)=>inlineAnswerOf(line)||commentMarkerPattern.test(line)||englishCommentMarkerPattern.test(line));
      return end>=0 ? part.slice(0,end) : part;
    };
    const opensComment = (line: string, before: string[], after: string[]) => hasOptions(before) || before.some(inlineAnswerOf) ||
      (!hasOptions(after) && (lowerCaseOptions(before).length > 0 || !/^SOLUTION\s*:\s*\S/i.test(line) || hasCapitalOptions(after) || !lowerCaseOptions(untilNextPart(after)).length));
    const commentIndex = blockStructure.findIndex((line,index)=>index>0&&(commentMarkerPattern.test(line)||(englishCommentMarkerPattern.test(line)&&
      opensComment(line,blockStructure.slice(1,index),blockStructure.slice(index+1)))));
    const contentEnd = commentIndex>=0?commentIndex:blockLines.length;
    const hasExplicitAlternatives = blockStructure.slice(1,contentEnd).some(isOptionsHeading);
    const legacyOptionStart = blockStructure.findIndex((line,index)=> index>0 && index<contentEnd &&
      /^\s*(?:\(A\)|A[).:-])\s+.+$/.test(markerLine(line)) &&
      blockStructure.slice(index+1,contentEnd).some((next)=>/^\s*(?:\(B\)|B[).:-])\s+.+$/.test(next)));
    // Small letters are options only without capital ones, and before the answer unless it comes first.
    let isSmallOption = (index: number) => lowerOptionPattern.test(blockStructure[index]);
    // "Answer: B) Paris" is the answer only after an option: "Answer: A. Smith wrote it" may be in the statement.
    const isAnswerLine = (index: number) => Boolean(inlineAnswerOf(blockStructure[index])) ||
      ((answerWithTextPattern.test(blockStructure[index]) || trueFalseAnswerPattern.test(blockStructure[index])) &&
        blockStructure.slice(0,index).some((line,previous)=>previous>0&&(firstOptionPattern.test(line)||isTrueFalse(line)||isSmallOption(previous))));
    const content = blockStructure.slice(0,contentEnd).map((line,index)=>index?line:"");
    const firstAnswer = content.findIndex((_,index)=>index>0&&isAnswerLine(index));
    const beforeAnswer = firstAnswer>=0 ? lowerCaseOptions(content.slice(0,firstAnswer)) : [];
    const smallSequence = beforeAnswer.length ? beforeAnswer : lowerCaseOptions(content);
    // Before "TRUE" and "FALSE", the list has the items to judge.
    const isJudged = content.filter((line,index)=>index>(smallSequence[0]?.index??Infinity)&&isTrueFalse(line)).length>=2;
    const smallOptions = new Map((hasExplicitAlternatives||hasCapitalOptions(content)||isJudged ? [] : smallSequence).map((option)=>[option.index,option]));
    isSmallOption = (index) => smallOptions.has(index);
    const labelKey = (label: string) => label.normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/[\s-]/g,"").toUpperCase();
    const isLabelOrBlank = (index: number) => {
      const label = labelKey(blockStructure[index].match(/^([^:]+):/)?.[1] ?? "");
      return !blockLines[index].trim() || Boolean(labels[label] ?? englishLabels[label]);
    };
    /**
     * An English label works where the Portuguese one does, but its words are common in a statement: the subject
     * of an e-mail, the source of a text. It needs the colon and, in the middle of the text, capital letters.
     * With an unknown value, a source is a quotation ("Source: The Economist"), except in capital letters in the
     * header or after the answer; a year is a label only in these two places.
     */
    const englishMetadata = (index: number) => {
      const match = blockStructure[index].match(/^([a-z][a-z -]*?)\s*:\s*(.*)$/i);
      const key = match && englishLabels[labelKey(match[1])];
      if (!match || !key) return null;
      const found = { key, value: match[2].trim() };
      if (["commentOrigin","commentReviewStatus"].includes(key)) return found;
      let above = index-1, below = index+1;
      while (above>0 && isLabelOrBlank(above)) above--;
      while (below<contentEnd && isLabelOrBlank(below)) below++;
      const capitals = !/[a-z]/.test(match[1]);
      const knownSource = key!=="sourceType" || Boolean(originNames[normalizeComparableText(found.value)]);
      if (above===0 ? !start.match.tail && (knownSource || capitals) : isAnswerLine(above)) return found;
      const known = knownSource && (key!=="year" || parseQuestionYear(found.value)!==undefined);
      const next = blockStructure[below];
      const beforeStructure = below>=contentEnd || smallOptions.has(below) || firstOptionPattern.test(next) || isTrueFalse(next) || isOptionsHeading(next) || isAnswerLine(below) ||
        statementHeadingPattern.test(next) || englishStatementHeadingPattern.test(next);
      return known && (beforeStructure || capitals) ? found : null;
    };
    const metadataIndexes = new Set<number>();
    const values = new Map<string,string[]>();
    let literalContent = false;
    let englishTerms = false;
    for (let index = 1; index < blockLines.length; index++) {
      const line = blockStructure[index];
      if (/^(?:ENUNCIADO|ALTERNATIVAS|TEXTO\s*-?\s*BASE|STATEMENT|OPTIONS|BASE\s*-?\s*TEXT|PASSAGE)\s*:\s*$/i.test(line)) literalContent = true;
      if (index < contentEnd ? isAnswerLine(index) : inlineAnswerOf(line)) literalContent = false;
      const inComment = commentIndex >= 0 && index >= commentIndex;
      const reference = line.match(englishBaseReferencePattern);
      if (reference && !literalContent && !inComment) {
        metadataIndexes.add(index);
        values.set("baseText",[...(values.get("baseText")??[]),reference[1]]);
        continue;
      }
      const match = line.match(/^([^:]+)\s*:\s*(.*)$/) ?? line.match(/^([\p{L}\s-]+)\s*[.-]\s*(.*)$/u);
      if (!match) continue;
      const portugueseKey = labels[labelKey(match[1])];
      const english = portugueseKey ? null : englishMetadata(index);
      const key = portugueseKey ?? english?.key;
      if (!key || ((literalContent || inComment) && !["commentOrigin", "commentReviewStatus"].includes(key))) continue;
      const value = english?.value ?? match[2].trim();
      if (english) englishTerms = true;
      metadataIndexes.add(index);
      if (key === "year") importYear(value, `Questão ${start.number}`);
      values.set(key,[...(values.get(key)??[]),value]);
    }
    const metadata: Record<string,string|null> = {};
    const conflicts: Array<{field:string;values:string[]}> = [];
    for (const key of Object.values(labels)) {
      const unique = [...new Map((values.get(key)??[]).map((value)=>[normalizeComparableText(value),value])).values()];
      metadata[key] = unique.length===1 ? unique[0] : null;
      if (unique.length>1) conflicts.push({field:key,values:unique});
    }
    // Next to lettered options, a loose "true" is text, such as the output of a program.
    const hasLetteredOptions = smallOptions.size>0 || blockStructure.slice(1,contentEnd).some((line)=>firstOptionPattern.test(line));
    // "Answer: True" counts when the question has this option. Before the options, it may be the output of a program: another answer wins.
    const isTrueFalseOption = (line: string, word: string) => answerText(isTrueFalse(line) ? line : line.match(optionPattern)?.[3] ?? "")===word;
    const trueFalseAnswerAt = (index: number) => {
      const match = blockStructure[index].match(trueFalseAnswerPattern);
      const word = match && (match[1]??match[2]).toLowerCase();
      if (!word || !content.some((line)=>isTrueFalseOption(line,word))) return null;
      const alone = !answers.has(start.number) && !content.some((_,other)=>other>index&&(isAnswerLine(other)||trueFalseAnswerPattern.test(content[other])));
      return alone || content.slice(1,index).some((line)=>isTrueFalseOption(line,word)) ? word : null;
    };
    const comment = commentIndex>=0 ? (()=>{
      const marker=blockStructure[commentIndex];
      return [(marker.match(commentMarkerPattern)?.[2]??marker.match(englishCommentMarkerPattern)?.[1])?.trim()||"",...blockLines.slice(commentIndex+1).filter((_, index)=>!metadataIndexes.has(commentIndex + 1 + index))].join("\n").trim()||null;
    })() : null;
    const statementLines: string[] = start.match.tail?[start.match.tail]:[];
    const inlineBaseLines: string[] = [];
    const options: ParsedOption[] = [];
    let currentOption: ParsedOption|null=null;
    let inlineAnswer:string|null=null;
    let inlineAnswerText="";
    let trueFalseAnswer:string|null=null;
    let answerLanguage:QuestionLanguage|null=null;
    let mode:"statement"|"base"|"options"="statement";
    for (const [offset, originalLine] of blockLines.slice(1,contentEnd).entries()) {
      const line=blockStructure[offset+1];
      const inlineMatch=inlineAnswerOf(line);
      if(inlineMatch){inlineAnswer=answerValue(inlineMatch[1]);inlineAnswerText="";trueFalseAnswer=null;continue;}
      const textMatch=options.length?line.match(answerWithTextPattern):null;
      const word=textMatch?null:trueFalseAnswerAt(offset+1);
      if(textMatch||word){
        inlineAnswer=textMatch?(textMatch[1]??textMatch[2]).toUpperCase():null;
        inlineAnswerText=textMatch?.[3].trim()??"";
        trueFalseAnswer=word;
        answerLanguage=/^GABARITO/i.test(line)?"pt-BR":"en";
        continue;
      }
      // STATEMENT: opens the statement or ends the inline passage. Anywhere else it is part of the text.
      const opensStatement=englishStatementHeadingPattern.test(line)&&(mode==="base"||(!options.length&&!statementLines.slice(start.match.tail?1:0).some((text)=>text.trim())));
      if(statementHeadingPattern.test(line)||opensStatement){mode="statement";currentOption=null;continue;}
      if(isOptionsHeading(line)){mode="options";currentOption=null;continue;}
      // Without a STATEMENT: after it, nothing says where the inline PASSAGE: ends, so it stays in the statement.
      const opensPassage=englishInlineBasePattern.test(line)&&blockStructure.slice(offset+2,contentEnd).some((next)=>englishStatementHeadingPattern.test(next)||statementHeadingPattern.test(next));
      if(/^TEXTO\s*-?\s*BASE\s*:\s*$/i.test(line)||opensPassage){mode="base";currentOption=null;continue;}
      if(metadataIndexes.has(offset+1)||answerHeadingPattern.test(line)||blankEnglishAnswerPattern.test(line)) continue;
      const smallOption=smallOptions.get(offset+1);
      if(smallOption){
        currentOption={label:smallOption.label,content:smallOption.content,position:options.length};options.push(currentOption);mode="options";continue;
      }
      const optionMatch=smallOptions.size?null:line.match(optionPattern);
      const trueFalse=line.match(bareTrueFalsePattern)??(hasLetteredOptions?null:line.match(englishTrueFalsePattern));
      const recognizedOption = optionMatch && (mode==="options" || (!hasExplicitAlternatives && legacyOptionStart>=0 && offset+1>=legacyOptionStart &&
        /^[A-Z]$/.test(optionMatch[1]||optionMatch[2]) && (optionMatch[1]||optionMatch[2]).toUpperCase()===String.fromCharCode(65+options.length)));
      if(recognizedOption||(trueFalse && (mode==="options" || !hasExplicitAlternatives))){
        const label=optionMatch?(optionMatch[1]||optionMatch[2]).toUpperCase():String.fromCharCode(65+options.length);
        const content=optionMatch?(optionMatch[3]?.trim()??""):trueFalse![1][0].toUpperCase()+trueFalse![1].slice(1).toLowerCase();
        currentOption={label,content,position:options.length};options.push(currentOption);mode="options";continue;
      }
      if(currentOption&&mode==="options") currentOption.content += `\n${originalLine}`;
      else if(mode==="base") inlineBaseLines.push(originalLine);
      else statementLines.push(originalLine);
    }
    let baseText=baseTexts.find((base)=>base.questionNumbers.includes(start.number));
    const reference=metadata.baseText ? `text-base-${metadata.baseText.match(/\d{1,6}/)?.[0]||""}` : null;
    if(reference) baseText=baseTexts.find((base)=>base.key===reference);
    if(inlineBaseLines.length){
      const key=`inline-base-${start.number}`;
      const created={key,title:`${blockStructure.some((line)=>englishInlineBasePattern.test(line))?"Passage":"Texto-base"} ${start.number}`,content:inlineBaseLines.join("\n").trim(),questionRange:null,questionNumbers:[start.number]};
      baseTexts.push(created);baseText=created;
    }
    const statement=statementLines.join("\n").trim();
    for(const option of options) option.content=option.content.trim();
    if(trueFalseAnswer) inlineAnswer=options.find((option)=>answerText(option.content)===trueFalseAnswer)?.label??null;
    const answerKey=inlineAnswer==="ANULADA" || answers.get(start.number)==="ANULADA" || statusNames[normalizeComparableText(metadata.status || "")]==="Anulada"
      ? "ANULADA" : inlineAnswer??answers.get(start.number)??null;
    if(answerKey) answers.set(start.number,answerKey);
    const warnings:string[]=[];let confidence=100;
    if(reference&&!baseText){warnings.push("Texto-base explícito não encontrado — revisão necessária.");confidence-=25;}
    if(!statement){warnings.push("Enunciado não identificado.");confidence-=45;}
    if(options.length<2){warnings.push(`Apenas ${options.length} alternativa(s) detectada(s).`);confidence-=35;}
    if(!answerKey){warnings.push("Gabarito não identificado.");confidence-=15;}
    if(new Set(options.map((option)=>option.label)).size!==options.length) throw new ImportFormatError(`Questão ${start.number}: há rótulos de alternativas repetidos. Use letras únicas de A a Z.`);
    if(answerKey && answerKey !== "ANULADA" && !options.some((option)=>option.label === answerKey)) {warnings.push("O gabarito não corresponde a uma alternativa — revisão necessária.");confidence-=25;}
    else if(answerKey===inlineAnswer && inlineAnswerText && answerText(options.find((option)=>option.label===answerKey)?.content??"")!==answerText(inlineAnswerText)) {warnings.push("O texto da resposta não corresponde à alternativa indicada — revisão necessária.");confidence-=25;}
    if(conflicts.length){warnings.push("CONFLITO DE METADADOS — REVISÃO NECESSÁRIA");confidence-=25;}
    const sourceType=metadata.sourceType ? originNames[normalizeComparableText(metadata.sourceType)] ?? metadata.sourceType : null;
    const explicitStatus=metadata.status ? statusNames[normalizeComparableText(metadata.status)] ?? metadata.status : null;
    // Optional label, in the question or in the document header: without it (or with an unknown value,
    // which the review points out) the terms tell the language, the ones of the question first.
    const languageLabel=metadata.language??documentMetadata.language;
    const labelLanguage=languageLabel ? readQuestionLanguage(languageLabel) : null;
    const language=labelLanguage??termLanguage([blockStructure[0]])??termLanguage(blockStructure)??answerLanguage??(englishTerms?"en":null)??documentLanguage??DEFAULT_QUESTION_LANGUAGE;
    if(languageLabel&&!labelLanguage){warnings.push("Idioma desconhecido — revisão necessária.");confidence-=10;}
    const commentOrigin=metadata.commentOrigin ? commentOriginNames[normalizeComparableText(metadata.commentOrigin)] ?? metadata.commentOrigin : "Não informada";
    const commentReviewStatus=metadata.commentReviewStatus ? commentStatusNames[normalizeComparableText(metadata.commentReviewStatus)] ?? metadata.commentReviewStatus : "Não revisado";
    if(metadata.sourceType&&!originNames[normalizeComparableText(metadata.sourceType)]){warnings.push("Origem desconhecida — revisão necessária.");confidence-=10;}
    if(metadata.status&&!statusNames[normalizeComparableText(metadata.status)]){warnings.push("Status desconhecido — revisão necessária.");confidence-=10;}
    if(metadata.commentOrigin&&!commentOriginNames[normalizeComparableText(metadata.commentOrigin)]){warnings.push("Origem do comentário desconhecida — revisão necessária.");confidence-=10;}
    if(metadata.commentReviewStatus&&!commentStatusNames[normalizeComparableText(metadata.commentReviewStatus)]){warnings.push("Status do comentário desconhecido — revisão necessária.");confidence-=10;}
    const classification=classifyQuestionText(`${baseText?.content||""}\n${statement}\n${options.map((option)=>option.content).join("\n")}`);
    const explicitDiscipline=metadata.discipline;
    const explicitTopic=metadata.topic;
    const explicitSubtopic=metadata.subtopic;
    const hasExplicit=Boolean(explicitDiscipline||explicitTopic||explicitSubtopic);
    return {
      detectedNumber:String(start.number),rawText:blockLines.join("\n").trim(),statement,language,options,answerKey,comment,
      commentOrigin,commentReviewStatus,baseTextKey:baseText?.key??null,
      board:metadata.board??documentMetadata.board,organization:metadata.organization??documentMetadata.organization,
      contest:metadata.contest??documentMetadata.contest,role:metadata.role??documentMetadata.role,
      year:values.has("year") ? importYear(metadata.year, `Questão ${start.number}`) : documentMetadata.year,
      explicitDiscipline,explicitTopic,explicitSubtopic,sourceType,difficulty:metadata.difficulty&&normalizeComparableText(metadata.difficulty)==="medium"?"Média":metadata.difficulty,
      status:answerKey==="ANULADA"?"Anulada":explicitStatus,metadata,conflicts,
      suggestedDiscipline:hasExplicit?explicitDiscipline:classification.discipline,
      suggestedTopic:hasExplicit?explicitTopic:classification.topic,
      suggestedSubtopic:hasExplicit?explicitSubtopic:classification.subtopic,
      classificationMethod:hasExplicit?"Metadado explícito":"Automática",
      classificationConfidence:hasExplicit?"Alta":classification.confidence,
      classificationReviewRequired:conflicts.length>0||(!hasExplicit&&classification.reviewRequired),
      confidence:Math.max(0,confidence),warnings,
    };
  });

  const warnings: string[] = [];
  if (!candidates.length) warnings.push("Nenhuma questão foi detectada no texto.");
  if (!answers.size) warnings.push("Nenhum gabarito foi encontrado no documento.");

  return {
    normalizedText,
    candidates,
    baseTexts,
    answerKeyCount: answers.size,
    warnings,
  };
}

export function parseStandaloneAnswerKey(input: string) {
  const normalized = cleanLines(input);
  const lines = normalized.split("\n");
  const withHeading = lines.some((line) => answerHeadingPattern.test(markerLine(line)) || blankEnglishAnswerPattern.test(markerLine(line)))
    ? lines
    : ["GABARITO", ...lines];
  return parseAnswerKey(withHeading);
}

export function normalizeComparableText(value: string) {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase("pt-BR")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}
