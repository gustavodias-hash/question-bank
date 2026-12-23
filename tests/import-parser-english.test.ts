import assert from "node:assert/strict";
import test from "node:test";
import { en, ptBR } from "../lib/i18n/sections/importer.ts";
import { joinWrappedProse, parseImportText, parseStandaloneAnswerKey } from "../lib/import-parser.ts";

const options = "A) First\nB) Second\nC) Third";
const only = (text: string) => {
  const parsed = parseImportText(text);
  assert.equal(parsed.candidates.length, 1, text);
  return parsed.candidates[0];
};

test("Import terms: the model shown on the screen is accepted in both languages", () => {
  const expected = [
    { model: en.importer.pastePlaceholder, language: "en", statement: "Question text...", option: "Option...", comment: "Full explanation..." },
    { model: ptBR.importer.pastePlaceholder, language: "pt-BR", statement: "Enunciado...", option: "Alternativa...", comment: "Explicação completa..." },
  ];
  for (const { model, language, statement, option, comment } of expected) {
    const parsed = parseImportText(model);
    assert.deepEqual(parsed.warnings, [], language);
    assert.equal(parsed.candidates.length, 1, language);
    const [question] = parsed.candidates;
    assert.equal(question.detectedNumber, "1");
    assert.equal(question.statement, statement);
    assert.deepEqual(question.options, [{ label: "A", content: option, position: 0 }, { label: "B", content: option, position: 1 }]);
    assert.equal(question.answerKey, "B");
    assert.equal(question.comment, comment);
    assert.equal(question.language, language);
    assert.deepEqual(question.warnings, []);
  }
});

test("Import terms: the separate answer key shown on the screen is accepted in both languages", () => {
  for (const { importer } of [en, ptBR]) {
    assert.deepEqual([...parseStandaloneAnswerKey(importer.separateKeyPlaceholder)], [[1, "C"], [2, "D"], [3, "ANULADA"]]);
  }
});

test("Import terms: a file with 3 questions in English", () => {
  const parsed = parseImportText(`# PASSAGE 1
The library received 40 books. Half of them went to the reading room.

# QUESTION 1
PASSAGE: PASSAGE 1
How many books went to the reading room?
A) 10
B) 20
C) 40
ANSWER KEY: B
EXPLANATION:
Half of 40 is 20.

A) Wrong: this is a quarter.

# QUESTION 2
The passage is about a library.
OPTIONS:
TRUE
FALSE
Answer: A
Comment: It says so in the first sentence.

# QUESTION 3
Which number is prime?
OPTIONS:
A) 4
B) 6
CORRECT ANSWER: ANNULLED
SOLUTION:
None of the options is prime.`);
  assert.deepEqual(parsed.warnings, []);
  assert.deepEqual(parsed.baseTexts.map(({ title, content }) => ({ title, content })), [{ title: "PASSAGE 1", content: "The library received 40 books. Half of them went to the reading room." }]);
  assert.deepEqual(parsed.candidates.map((question) => [question.detectedNumber, question.statement, question.options.map((option) => option.content), question.answerKey, question.language]), [
    ["1", "How many books went to the reading room?", ["10", "20", "40"], "B", "en"],
    ["2", "The passage is about a library.", ["True", "False"], "A", "en"],
    ["3", "Which number is prime?", ["4", "6"], "ANULADA", "en"],
  ]);
  assert.deepEqual(parsed.candidates.map((question) => question.comment), ["Half of 40 is 20.\n\nA) Wrong: this is a quarter.", "It says so in the first sentence.", "None of the options is prime."]);
  assert.equal(parsed.candidates[0].baseTextKey, parsed.baseTexts[0].key);
  assert.equal(parsed.candidates[2].status, "Anulada");
});

test("Import terms: a file with both languages gives each question its own", () => {
  const parsed = parseImportText(`# QUESTÃO 1
Quanto é 1 + 1?
A) 2
B) 3
GABARITO: A
COMENTÁRIO:
Soma simples.

# QUESTION 2
What is 2 + 2?
A) 3
B) 4
ANSWER KEY: B
COMMENT:
Simple sum.

# QUESTION 3
IDIOMA: Português
Quanto é 3 + 3?
A) 6
B) 7
ANSWER: A`);
  assert.deepEqual(parsed.candidates.map((question) => [question.language, question.answerKey, question.comment, question.options.length]), [
    ["pt-BR", "A", "Soma simples.", 2],
    ["en", "B", "Simple sum.", 2],
    ["pt-BR", "A", null, 2],
  ]);
});

test("Import terms: numbered questions without a header take the language of the terms of the document", () => {
  const languages = (text: string) => parseImportText(text).candidates.map((question) => question.language);
  assert.deepEqual(languages(`1. What is 1 + 1?\n${options}\n2. What is 2 + 2?\n${options}\n\nANSWER KEY\n1 A\n2 B`), ["en", "en"]);
  assert.deepEqual(languages(`1. Quanto é 1 + 1?\n${options}\n2. Quanto é 2 + 2?\n${options}\n\nGABARITO\n1 A\n2 B`), ["pt-BR", "pt-BR"]);
  assert.deepEqual(languages(`1. Quanto é 1 + 1?\n${options}\n2. Quanto é 2 + 2?\n${options}`), ["pt-BR", "pt-BR"]);
});

test("Import terms: every answer and comment term in English", () => {
  for (const term of ["ANSWER KEY", "Answer key", "ANSWER", "answer", "CORRECT ANSWER", "Correct answer"]) {
    assert.equal(only(`QUESTION 1\nText\n${options}\n${term}: C`).answerKey, "C", term);
    assert.equal(only(`QUESTION 1\nText\n${options}\n**${term}: annulled**`).answerKey, "ANULADA", term);
  }
  for (const term of ["COMMENT", "Comment", "EXPLANATION", "Solution"]) {
    const question = only(`Question 1:\nText\n${options}\nANSWER: C\n${term}:\nFirst line.\nSecond line.`);
    assert.equal(question.comment, "First line.\nSecond line.", term);
    assert.equal(question.options[2].content, "Third", term);
  }
});

test("Import terms: the separate answer key in English, in the document and pasted alone", () => {
  const questions = `QUESTION 1\nFirst\n${options}\n\nQUESTION 2\nSecond\n${options}\nCOMMENT:\nKept.\n\nQUESTION 3\nThird\n${options}\n\n`;
  for (const key of ["ANSWER KEY\n1 A\n2 C\n3 ANNULLED", "Answer key:\n\n1. A\n2. C\n3. Annulled", "ANSWERS: 1 A, 2 C, 3 ANNULLED", "ANSWER: 1-A; 2-C; 3-ANNULLED"]) {
    const parsed = parseImportText(questions + key);
    assert.deepEqual(parsed.candidates.map((question) => question.answerKey), ["A", "C", "ANULADA"], key);
    assert.equal(parsed.candidates[1].comment, "Kept.", key);
    assert.equal(parsed.candidates[2].options[2].content, "Third", key);
    assert.deepEqual([...parseStandaloneAnswerKey(key)], [[1, "A"], [2, "C"], [3, "ANULADA"]], key);
  }
});

test("Import terms: a passage in English for one question or for several", () => {
  const passageOf = (heading: string) => {
    const parsed = parseImportText(`${heading}\nShared content.\n\n${[1, 2, 3, 4].map((number) => `QUESTION ${number}\nText ${number}\n${options}\nANSWER: A`).join("\n\n")}`);
    assert.equal(parsed.baseTexts.length, 1, heading);
    assert.equal(parsed.baseTexts[0].content, "Shared content.", heading);
    return parsed.candidates.filter((question) => question.baseTextKey === parsed.baseTexts[0].key).map((question) => Number(question.detectedNumber));
  };
  for (const heading of ["PASSAGE", "Passage 7:", "# BASE TEXT 7", "BASE-TEXT:"]) assert.deepEqual(passageOf(heading), [1], heading);
  for (const heading of ["TEXT FOR QUESTIONS 1 TO 3", "Passage for questions 1-3:", "Base text for questions 1 through 3", "Text for the questions 1 – 3", "PASSAGE 7\nQUESTIONS 1 TO 3"]) assert.deepEqual(passageOf(heading), [1, 2, 3], heading);
  assert.deepEqual(passageOf("TEXT FOR QUESTIONS 2 AND 4"), [2, 4]);
});

test("Import terms: a passage inside the question needs STATEMENT to end it, and loses nothing without it", () => {
  const inline = parseImportText(`# QUESTION 1\nPASSAGE:\nSome support.\nSTATEMENT:\nWhich option?\n${options}\nANSWER: B`);
  assert.equal(inline.candidates[0].statement, "Which option?");
  assert.equal(inline.baseTexts[0].content, "Some support.");
  assert.equal(inline.baseTexts[0].title, "Passage 1");
  assert.equal(inline.candidates[0].baseTextKey, inline.baseTexts[0].key);
  const open = parseImportText(`# QUESTION 1\nPassage:\nSome support.\nWhich option?\n${options}\nANSWER: B`);
  assert.equal(open.baseTexts.length, 0);
  assert.equal(open.candidates[0].statement, "Passage:\nSome support.\nWhich option?");
});

test("Import terms: a sentence that starts with a term is content", () => {
  const sentences = [
    "Answer the following item about sets.",
    "Answer key terms in the glossary first",
    "Answers may vary between readers.",
    "Correct answer choices are marked later.",
    "Comment on the role of the author.",
    "Comment - in one line - on the result.",
    "Explanation of the method. Then choose.",
    "Solution A is stronger than solution B.",
    "Question the premise of the author.",
    "Question marks are not allowed here.",
    "Questions 4 and 5 use the same data.",
    "Question 4 depends on this value.",
    "Passage of time is measured in seconds.",
    "Text for questions of this kind is short.",
    "Options are listed at the end.",
    "True or false statements appear below.",
  ];
  const statement = sentences.join("\n");
  const parsed = parseImportText(`# QUESTION 1\n${statement}\n${options}\nANSWER KEY: B\nCOMMENT:\nQuestion 2 is similar.\nAnswer it later.`);
  assert.equal(parsed.candidates.length, 1);
  assert.equal(parsed.baseTexts.length, 0);
  const [question] = parsed.candidates;
  assert.equal(question.statement, statement);
  assert.deepEqual(question.options.map((option) => option.content), ["First", "Second", "Third"]);
  assert.equal(question.answerKey, "B");
  assert.equal(question.comment, "Question 2 is similar.\nAnswer it later.");
  // Each sentence alone, as the whole input: no marker is found in it.
  for (const sentence of sentences) {
    const alone = parseImportText(sentence);
    assert.deepEqual([alone.candidates.length, alone.baseTexts.length, alone.answerKeyCount], [0, 0, 0], sentence);
  }
});

test("Import terms: English words that only look like a term do not cut the question", () => {
  const solution = only(`# QUESTION 1\nConsider the mixture.\nSolution: 10 g of salt in water.\n${options}\nANSWER: B\nSOLUTION:\nDilution.`);
  assert.equal(solution.statement, "Consider the mixture.\nSolution: 10 g of salt in water.");
  assert.equal(solution.comment, "Dilution.");
  const code = only("# QUESTION 1\nWhat does it print?\nA) It prints\ntrue\nB) It prints\nfalse\nANSWER: A");
  assert.deepEqual(code.options.map((option) => option.content), ["It prints\ntrue", "It prints\nfalse"]);
  const current = only(`# QUESTION 1\nFind the current.\n${options}\nAnswer: 5 A\nCOMMENT:\nOhm's law.`);
  assert.equal(current.comment, "Ohm's law.");
  assert.equal(current.answerKey, null);
  const heading = only("# QUESTION 1\nPick one.\nAnswers:\nA) First\nB) Second\n\nANSWER KEY\n1 B");
  assert.equal(heading.options.length, 2);
  assert.equal(heading.answerKey, "B");
  const empty = only(`# QUESTION 1\nText\n${options}\nANSWER:\nCOMMENT:\nStill here.`);
  assert.equal(empty.comment, "Still here.");
  assert.equal(empty.options[2].content, "Third");
});

test("Import terms: numbered lists before OPTIONS stay in the statement", () => {
  const question = only(`# QUESTION 1\nConsider:\n1. First command\na) one\nb) two\n2. Second command\nOPTIONS:\n${options}\nANSWER: A`);
  assert.equal(question.statement, "Consider:\n1. First command\na) one\nb) two\n2. Second command");
  assert.equal(question.options.length, 3);
});

test("Import terms: joining wrapped lines keeps the English blocks apart", () => {
  for (const term of ["Question", "Base text", "Passage", "Answer key", "Answer", "Correct answer", "Comment", "Explanation", "Solution", "Options", "Statement"]) {
    const text = `a line without a full stop,\n${term.toLowerCase()}: value`;
    assert.equal(joinWrappedProse(text), text, term);
  }
  assert.equal(joinWrappedProse("The line goes on and the\nanswer is on the next one."), "The line goes on and the answer is on the next one.");
});
