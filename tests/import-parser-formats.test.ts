import assert from "node:assert/strict";
import test from "node:test";
import { parseImportText, type ParsedCandidate } from "../lib/import-parser.ts";

const only = (text: string): ParsedCandidate => {
  const parsed = parseImportText(text);
  assert.equal(parsed.candidates.length, 1, text);
  return parsed.candidates[0];
};
const optionsOf = (question: ParsedCandidate) => question.options.map(({ label, content }) => `${label}=${content}`);
const MISMATCH = "O texto da resposta não corresponde à alternativa indicada — revisão necessária.";

// ------------------------------------------------ 1. options in lower case

const languages = [
  { header: "# QUESTION 1", statement: "What is the capital of France?", answer: "ANSWER: B", comment: "COMMENT:", names: ["Rome", "Paris", "Berlin"], language: "en" },
  { header: "# QUESTÃO 1", statement: "Qual é a capital da França?", answer: "GABARITO: B", comment: "COMENTÁRIO:", names: ["Roma", "Paris", "Berlim"], language: "pt-BR" },
];
const styles = { "a)": (letter: string) => `${letter})`, "(a)": (letter: string) => `(${letter})`, "a.": (letter: string) => `${letter}.` };

for (const { header, statement, answer, comment, names, language } of languages) {
  for (const [style, marker] of Object.entries(styles)) {
    test(`Import, lower case: ${style} opens the options (${language})`, () => {
      const list = names.map((name, index) => `${marker("abc"[index])} ${name}`).join("\n");
      for (const start of [`${header}\n${statement}`, `1. ${statement}`]) {
        const question = only(`${start}\n${list}\n${answer}\n${comment}\na) not an option\nb) not an option`);
        assert.equal(question.statement, statement);
        assert.deepEqual(optionsOf(question), names.map((name, index) => `${"ABC"[index]}=${name}`));
        assert.equal(question.answerKey, "B");
        assert.equal(question.comment, "a) not an option\nb) not an option");
        assert.equal(question.language, language);
        assert.deepEqual(question.warnings, []);
      }
    });
  }
}

test("Import, lower case: a list in the statement is text when the options have capital letters", () => {
  for (const list of ["a) it is odd;\nb) it is prime.", "(a) it is odd;\n(b) it is prime.", "a. it is odd;\nb. it is prime."]) {
    const question = only(`# QUESTION 1\nConsider the number 7:\n${list}\nWhich items are right?\nA) Only a\nB) Both\nANSWER: B`);
    assert.equal(question.statement, `Consider the number 7:\n${list}\nWhich items are right?`);
    assert.deepEqual(optionsOf(question), ["A=Only a", "B=Both"]);
  }
});

test("Import, lower case: a list in the statement is text even when the capital letters are not read", () => {
  for (const list of ["A - Only a\nB - Both", "A)\nOnly a\nB)\nBoth"]) {
    const question = only(`# QUESTION 1\nConsider the number 7:\na) it is odd;\nb) it is prime.\n${list}\nANSWER: B`);
    assert.deepEqual(question.options, []);
    assert.equal(question.statement, `Consider the number 7:\na) it is odd;\nb) it is prime.\n${list}`);
  }
});

test("Import, lower case: a list in the statement is text when the question is right or wrong", () => {
  const question = only("# QUESTÃO 1\nSobre o número 7:\na) é ímpar;\nb) é primo.\nCERTO\nERRADO\nGABARITO: A");
  assert.equal(question.statement, "Sobre o número 7:\na) é ímpar;\nb) é primo.");
  assert.deepEqual(optionsOf(question), ["A=Certo", "B=Errado"]);
  assert.deepEqual(optionsOf(only("# QUESTION 1\nItems:\na) one\nb) two\nAnswer: A. Smith wrote them.\nTRUE\nFALSE\nANSWER: A")), ["A=True", "B=False"]);
});

test("Import, lower case: the sequence starts at a and never skips a letter", () => {
  for (const list of ["b) Rome\nc) Paris", "a) Rome\nc) Paris", "a) Rome\nb) Paris\nd) Berlin", "a) Rome", "a) Rome\n(b) Paris"]) {
    const question = only(`# QUESTION 1\nWhat is the capital of France?\n${list}\nANSWER: B`);
    assert.deepEqual(question.options, [], list);
    assert.equal(question.statement, `What is the capital of France?\n${list}`);
  }
});

test("Import, lower case: the last sequence before the answer holds the options", () => {
  const question = only("# QUESTION 1\nRead the items:\na) 7 is odd;\nb) 7 is prime.\nWhich are right?\na) Only the first\nb) Only the second\nc) Both\ni. e. all of them\nANSWER: C");
  assert.equal(question.statement, "Read the items:\na) 7 is odd;\nb) 7 is prime.\nWhich are right?");
  assert.deepEqual(optionsOf(question), ["A=Only the first", "B=Only the second", "C=Both\ni. e. all of them"]);
});

test("Import, lower case: several questions with a separate answer key", () => {
  const parsed = parseImportText("1. Capital of France?\na) Rome\nb) Paris\n\n2. Capital of Italy?\na) Rome\nb) Paris\n\nANSWER KEY\n1 B\n2 A");
  assert.deepEqual(parsed.candidates.map((question) => [question.statement, optionsOf(question), question.answerKey]), [
    ["Capital of France?", ["A=Rome", "B=Paris"], "B"], ["Capital of Italy?", ["A=Rome", "B=Paris"], "A"],
  ]);
});

test("Import, lower case: Solution: with a value is part of the statement, as with capital letters", () => {
  const question = only("# QUESTION 1\nSolution: 10 g of salt in 90 g of water.\nWhat is the concentration?\na) 10%\nb) 20%\nANSWER: A");
  assert.equal(question.statement, "Solution: 10 g of salt in 90 g of water.\nWhat is the concentration?");
  assert.deepEqual(optionsOf(question), ["A=10%", "B=20%"]);
  assert.equal(question.comment, null);
  // Without options, the list of the next comment is not theirs.
  assert.deepEqual(only("# QUESTION 1\nHow much?\nSolution: 10 g of salt.\nCOMMENT:\na) wrong\nb) right").options, []);
});

// ------------------------------------------------ 2. answer with the text of the option

const cities = "A) Rome\nB) Paris\nC) Berlin";
const answerLabels = ["Answer", "ANSWER KEY", "Correct answer", "GABARITO", "Gabarito"];

test("Import, answer: the letter counts when the text of the option comes with it", () => {
  for (const label of answerLabels) {
    for (const answer of ["B) Paris", "B. Paris", "(B)", "(B) Paris", "b) paris", "B) Paris.", "B)", "B."]) {
      const question = only(`# QUESTION 1\nWhat is the capital of France?\n${cities}\n${label}: ${answer}`);
      assert.equal(question.answerKey, "B", `${label}: ${answer}`);
      assert.deepEqual(optionsOf(question), ["A=Rome", "B=Paris", "C=Berlin"]);
      assert.deepEqual(question.warnings, [], `${label}: ${answer}`);
    }
  }
});

test("Import, answer: a text that is not the one of the option enters with a warning", () => {
  for (const label of answerLabels) {
    const question = only(`# QUESTION 1\nWhat is the capital of France?\n${cities}\n${label}: B) Berlin`);
    assert.equal(question.answerKey, "B");
    assert.deepEqual(question.warnings, [MISMATCH]);
    assert.ok(question.confidence < 100);
  }
  // Signs and symbols are part of the text of an option.
  for (const [option, answer, warnings] of [["−5", "5", [MISMATCH]], ["α", "β", [MISMATCH]], ["x²", "x²", []], ["10 m", "10 m", []]] as const) {
    assert.deepEqual(only(`# QUESTION 1\nChoose.\nA) 1\nB) ${option}\nAnswer: B) ${answer}`).warnings, warnings, `${option} / ${answer}`);
  }
  assert.deepEqual(only(`# QUESTION 1\nChoose.\n${cities}\nAnswer: D) Madrid`).warnings, ["O gabarito não corresponde a uma alternativa — revisão necessária."]);
});

test("Import, answer: a text with numbers in the last question does not open a separate answer key", () => {
  const parsed = parseImportText("# QUESTÃO 1\nQual é a altura?\nA) 5 a 7 m\nB) 8 a 9 m\nGABARITO: A) 5 a 7 m\nCOMENTÁRIO:\nMedida direta.");
  assert.equal(parsed.answerKeyCount, 1);
  assert.equal(parsed.candidates[0].answerKey, "A");
  assert.equal(parsed.candidates[0].comment, "Medida direta.");
  assert.deepEqual(parsed.candidates[0].warnings, []);
});

test("Import, answer: a sentence of the statement stays in the statement", () => {
  const question = only(`# QUESTION 1\nAnswer: A. Smith wrote the book.\nWho wrote it?\n${cities}\nAnswer: B`);
  assert.equal(question.statement, "Answer: A. Smith wrote the book.\nWho wrote it?");
  assert.equal(question.answerKey, "B");
  // It does not end the statement either: the label after it is still text.
  const literal = only("# QUESTION 1\nSTATEMENT:\nItems:\na) one\nb) two\nAnswer: A. Smith wrote them.\nANO: x\nOPTIONS:\nA) Yes\nB) No\nANSWER: A");
  assert.equal(literal.statement, "Items:\na) one\nb) two\nAnswer: A. Smith wrote them.\nANO: x");
});

// ------------------------------------------------ 3. Ans:

test("Import, answer: Ans is a name of the answer", () => {
  for (const answer of ["Ans: B", "Ans. B", "ANS: B", "ans: b", "Ans.: B", "Ans: B) Paris", "Ans. (B)", "**Ans: B**"]) {
    const question = only(`# QUESTION 1\nWhat is the capital of France?\n${cities}\n${answer}\nEXPLANATION:\nIt is Paris.`);
    assert.equal(question.answerKey, "B", answer);
    assert.deepEqual(optionsOf(question), ["A=Rome", "B=Paris", "C=Berlin"], answer);
    assert.equal(question.comment, "It is Paris.");
    assert.deepEqual(question.warnings, [], answer);
  }
  assert.equal(only(`1. What is the capital of France?\n${cities}\nAns: B`).language, "en");
  assert.equal(only(`# QUESTION 1\nChoose.\n${cities}\nAns: ANNULLED`).answerKey, "ANULADA");
  assert.match(only(`# QUESTION 1\nAns. Before the text\nAnswers: B are common.\n${cities}`).statement, /^Ans\. Before the text\nAnswers: B are common\.$/);
});

// ------------------------------------------------ 4. true or false

test("Import, answer: true or false counts when the question has these options", () => {
  const cases = [
    ["TRUE\nFALSE", "Answer: True", "A"], ["TRUE\nFALSE", "Answer: False", "B"], ["A) True\nB) False", "ANSWER KEY: FALSE", "B"],
    ["A) False\nB) True", "Answer: True", "B"], ["a) True\nb) False", "Ans: False", "B"],
    ["CERTO\nERRADO", "GABARITO: CERTO", "A"], ["CERTO\nERRADO", "GABARITO: ERRADO", "B"], ["A) Certo\nB) Errado", "Gabarito: Errado", "B"],
  ];
  for (const [options, answer, letter] of cases) {
    const question = only(`# QUESTION 1\nThe number 7 is prime.\n${options}\n${answer}`);
    assert.equal(question.answerKey, letter, `${options} / ${answer}`);
    assert.equal(question.statement, "The number 7 is prime.");
    assert.equal(question.options.length, 2);
    assert.deepEqual(question.warnings, [], `${options} / ${answer}`);
  }
  assert.equal(only("# QUESTION 1\nThe number 7 is prime.\nAnswer: False\nTRUE\nFALSE").answerKey, "B");
});

test("Import, answer: true or false is text when the question does not have these options", () => {
  const question = only(`# QUESTION 1\nThe program prints:\nAnswer: True\nWhat is the capital of France?\n${cities}\nANSWER: B`);
  assert.equal(question.statement, "The program prints:\nAnswer: True\nWhat is the capital of France?");
  assert.equal(question.answerKey, "B");
  assert.equal(only(`# QUESTÃO 1\nEscolha.\n${cities}\nGABARITO: CERTO`).answerKey, null);
});

// ------------------------------------------------ 5. metadata in English

const labels = `SUBJECT: History
TOPIC: Ancient Rome
SUBTOPIC: The Republic
EXAM BOARD: Sample Board
INSTITUTION: Sample University
EXAM: Entrance 2024
ROLE: Analyst
YEAR: 2024
DIFFICULTY: Medium
LANGUAGE: Portuguese
SOURCE: AI-generated
STATUS: Outdated
COMMENT SOURCE: Written by the instructor
COMMENT STATUS: Reviewed`;

function assertLabels(question: ParsedCandidate, message: string) {
  assert.deepEqual([question.explicitDiscipline, question.explicitTopic, question.explicitSubtopic, question.board, question.organization, question.contest, question.role, question.year],
    ["History", "Ancient Rome", "The Republic", "Sample Board", "Sample University", "Entrance 2024", "Analyst", 2024], message);
  assert.deepEqual([question.difficulty, question.language, question.sourceType, question.status, question.commentOrigin, question.commentReviewStatus],
    ["Média", "pt-BR", "Gerada por IA", "Desatualizada", "Elaborado pelo professor", "Revisado"], message);
  assert.equal(question.statement, "Who ruled Rome?", message);
  assert.deepEqual(optionsOf(question), ["A=The Senate", "B=The Pope"], message);
  assert.equal(question.answerKey, "A", message);
  assert.deepEqual(question.warnings, [], message);
}

test("Import, metadata: the English labels work where the Portuguese ones do", () => {
  const options = "A) The Senate\nB) The Pope";
  const lower = labels.replace(/^[^:]+/gm, (label) => label[0] + label.slice(1).toLowerCase());
  for (const written of [labels, lower]) {
    assertLabels(only(`# QUESTION 1\n${written}\nSTATEMENT:\nWho ruled Rome?\nOPTIONS:\n${options}\nANSWER: A`), "before the statement");
    assertLabels(only(`# QUESTION 1\n${written}\n\nWho ruled Rome?\n${options}\nANSWER: A`), "without STATEMENT:");
    assertLabels(only(`1. Who ruled Rome?\n${written}\n${options}\nANSWER: A`), "between the statement and the options");
    assertLabels(only(`1. Who ruled Rome?\n${options}\nANSWER: A\n${written}`), "after the answer");
    assertLabels(only(`1. Who ruled Rome?\n${options}\n${written}\nANSWER: A`), "before the answer");
  }
});

test("Import, metadata: every value of the English interface has the stored value", () => {
  const read = (label: string, value: string) => only(`# QUESTION 1\n${label}: ${value}\nWho ruled Rome?\nA) The Senate\nB) The Pope\nANSWER: A`);
  for (const [label, field, values] of [
    ["SOURCE", "sourceType", { Official: "Oficial", "External material": "Material externo", Manual: "Manual", "AI-generated": "Gerada por IA" }],
    ["STATUS", "status", { Active: "Ativa", Annulled: "Anulada", Outdated: "Desatualizada", "No Answer Key": "Sem gabarito", "Under Review": "Em revisão" }],
    ["COMMENT SOURCE", "commentOrigin", { "Original material": "Material original", "Written by the instructor": "Elaborado pelo professor", ChatGPT: "ChatGPT", Manual: "Manual", "Not provided": "Não informada" }],
    ["COMMENT STATUS", "commentReviewStatus", { Reviewed: "Revisado", "Not reviewed": "Não revisado" }],
    ["LANGUAGE", "language", { English: "en", Portuguese: "pt-BR" }],
    ["DIFFICULTY", "difficulty", { Medium: "Média", Hard: "Hard" }],
  ] as const) {
    for (const [value, stored] of Object.entries(values)) {
      const question = read(label, value);
      assert.equal(question[field], stored, `${label}: ${value}`);
      assert.deepEqual(question.warnings, [], `${label}: ${value}`);
    }
  }
  assert.equal(read("STATUS", "Annulled").answerKey, "ANULADA");
  assert.deepEqual(read("SOURCE", "Internet").warnings, ["Origem desconhecida — revisão necessária."]);
  assert.throws(() => read("YEAR", "20"), /ano inválido/);
});

test("Import, metadata: the English labels work in the header of the document", () => {
  const question = only("EXAM BOARD: Sample Board\nINSTITUTION: Sample University\nEXAM: Entrance\nROLE: Analyst\nYEAR: 2024\nLANGUAGE: Portuguese\n\n# QUESTION 1\nWho ruled Rome?\nA) The Senate\nB) The Pope\nANSWER: A");
  assert.deepEqual([question.board, question.organization, question.contest, question.role, question.year, question.language],
    ["Sample Board", "Sample University", "Entrance", "Analyst", 2024, "pt-BR"]);
  assert.equal(only("Year: 1990 to 2000\n\n# QUESTION 1\nWho ruled Rome?\nA) The Senate\nB) The Pope\nANSWER: A").year, null);
});

test("Import, metadata: the same words inside the statement, the options or the comment are text", () => {
  const email = "Read the message.\nFrom: Ana\nSubject: Meeting\nYear: 1990 to 2000\nRole: a manager\nDear all,\nthe meeting is on Friday.\nSource: The Daily News, 2020.";
  const written = `# QUESTION 1\n${email}\nA) Yes\nTopic - a word\nB) No\nANSWER: A\nCOMMENT:\nSUBJECT: a word of the message`;
  const question = only(written);
  assert.equal(question.statement, email);
  assert.deepEqual(optionsOf(question), ["A=Yes\nTopic - a word", "B=No"]);
  assert.equal(question.comment, "SUBJECT: a word of the message");
  assert.deepEqual([question.explicitDiscipline, question.year, question.role, question.sourceType], [null, null, null, null]);
  assert.equal(only("# QUESTION 1\nSource: The Economist, 2020.\nWhat is it about?\nA) Yes\nB) No\nANSWER: A").statement, "Source: The Economist, 2020.\nWhat is it about?");
  const literal = only("# QUESTION 1\nSTATEMENT:\nSUBJECT: Meeting\nWhat is it?\nOPTIONS:\nA) Yes\nB) No\nANSWER: A");
  assert.equal(literal.statement, "SUBJECT: Meeting\nWhat is it?");
});

test("Import, metadata: two labels of the same field with different values are a conflict", () => {
  const question = only("# QUESTION 1\nDISCIPLINA: História\nSUBJECT: Geography\nWho ruled Rome?\nA) The Senate\nB) The Pope\nANSWER: A");
  assert.deepEqual(question.conflicts, [{ field: "discipline", values: ["História", "Geography"] }]);
});
