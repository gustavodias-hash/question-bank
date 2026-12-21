import assert from "node:assert/strict";
import test from "node:test";
import {
  classifyQuestionText,
  classificationRules,
  parseImportText,
  joinWrappedProse,
} from "../lib/import-parser.ts";
import { parseQuestionYear } from "../lib/year.ts";

const fourOptions = `
A) Alternativa A
B) Alternativa B
C) Alternativa C
D) Alternativa D`;

test("TXT preserves Unicode, paragraphs, Markdown, HTML, code and formulas literally", () => {
  const statement = 'Art. 1º — “Ação” 👩‍💻 α ≤ β.\n\nI - Inciso\na) alínea\n\n**ênfase** <b>literal</b>\n| A | B |\n| 1 | 2 |\n\\frac{1}{2} e x²\n```js\n  const __valor = 1;\n# QUESTÃO 999\n# TEXTO-BASE 999\nANO: inválido no código\n```';
  const parsed = parseImportText(`# QUESTÃO 1\nANO: 2035\nENUNCIADO:\n${statement}\nALTERNATIVAS:\nA) Primeira linha\n  continuação sem ponto\n\nparágrafo dois\nB) Outra\nGABARITO: A\nCOMENTÁRIO:\nLinha sem ponto\nsegunda linha\n\nBANCA: conteúdo literal`);
  assert.equal(parsed.candidates.length,1);
  const c = parsed.candidates[0];
  assert.equal(c.statement,statement);
  assert.equal(c.options[0].content,'Primeira linha\n  continuação sem ponto\n\nparágrafo dois');
  assert.equal(c.comment,'Linha sem ponto\nsegunda linha\n\nBANCA: conteúdo literal');
  assert.equal(c.board,null);
  assert.equal(c.year,2035);
  assert.equal(parsed.baseTexts.length,0);
});

test("the year validates the same marker the parser consumes and does not interpret content", () => {
  for (const marker of ['ANO: 20x6','**ANO: 20x6**','# ANO: 20x6','ANO - 20x6']) {
    assert.throws(()=>parseImportText(`# QUESTÃO 1\n${marker}\nEnunciado${fourOptions}`),/ano inválido/);
  }
  const parsed = parseImportText(`ANO: 2026\n# QUESTÃO 1\nANO:\nENUNCIADO:\nANO: nome de uma variável${fourOptions}`);
  assert.equal(parsed.candidates[0].year,null);
  assert.match(parsed.candidates[0].statement,/ANO: nome/);
  for (const value of [null,undefined,'','   ']) assert.equal(parseQuestionYear(value),null);
  for (const value of [[2026],{},true,'0000','0202','2026.0','2e03','20260']) assert.equal(parseQuestionYear(value),undefined);
  assert.equal(parseQuestionYear(' 2035 '),2035);
});

test("multiple passages neither leak nor propagate metadata from their content",()=>{
  const result=parseImportText(`# TEXTO-BASE 1\nBANCA: trecho de legislação\nUma referência às questões 1 e 2 permanece.\n# QUESTÃO 1\nTEXTO-BASE: 1\nPrimeira${fourOptions}\nGABARITO: A\n# TEXTO-BASE 2\nTexto dois.\n# QUESTÃO 2\nTEXTO-BASE: 2\nSegunda${fourOptions}\nGABARITO: B\n# QUESTÃO 3\nTEXTO-BASE: 1\nTerceira${fourOptions}\nGABARITO: C`);
  assert.deepEqual(result.candidates.map((c)=>c.baseTextKey),['text-base-1','text-base-2','text-base-1']);
  assert.ok(result.candidates.every((c)=>c.board===null));
  assert.match(result.baseTexts[0].content,/referência às questões 1 e 2/);
  assert.equal(result.candidates[0].options.at(-1)?.content,'Alternativa D');
});

test("the optional initial title preserves Unicode and does not capture TÍTULO: from the content",()=>{
  const title="UniRV • Assistente Administrativo • 2024 • Texto 01 — (A/B) º ª";
  const result=parseImportText(`# TEXTO-BASE 1\n\nTÍTULO:   ${title}   \n\nPrimeiro parágrafo.\n\nTÍTULO: este trecho é conteúdo\n# QUESTÃO 1\nTEXTO-BASE: TEXTO-BASE 1\nQuestão A${fourOptions}\n# QUESTÃO 2\nTEXTO-BASE: TEXTO-BASE 1\nQuestão B${fourOptions}\n# TEXTO-BASE 2\nTÍTULO:  \n\nConteúdo B.\n# QUESTÃO 3\nTEXTO-BASE: TEXTO-BASE 2\nQuestão C${fourOptions}`);
  assert.equal(result.baseTexts.length,2);
  assert.equal(result.baseTexts[0].title,title);
  assert.equal(result.baseTexts[0].content,"Primeiro parágrafo.\n\nTÍTULO: este trecho é conteúdo");
  assert.equal(result.baseTexts[1].title,"TEXTO-BASE 2");
  assert.equal(result.baseTexts[1].content,"Conteúdo B.");
  assert.deepEqual(result.candidates.map((c)=>c.baseTextKey),["text-base-1","text-base-1","text-base-2"]);
  const old=parseImportText(`# TEXTO-BASE 1\nConteúdo antigo.\n# QUESTÃO 1\nTEXTO-BASE: TEXTO-BASE 1\nQuestão antiga${fourOptions}`);
  assert.equal(old.baseTexts[0].title,"TEXTO-BASE 1");
  assert.equal(old.baseTexts[0].content,"Conteúdo antigo.");
  const separate=parseImportText(`# TEXTO-BASE 1\nTÍTULO: Outra importação\nTexto separado.\n# QUESTÃO 1\nTEXTO-BASE: TEXTO-BASE 1\nQuestão separada${fourOptions}`);
  assert.equal(separate.baseTexts[0].title,"Outra importação");
  assert.equal(separate.baseTexts[0].key,"text-base-1");
});

test("duplicate numbering and labels give a clear error before staging",()=>{
  assert.throws(()=>parseImportText(`# QUESTÃO 1\nUm${fourOptions}\n# QUESTÃO 1\nDois${fourOptions}`),/números de questão repetidos/);
  assert.throws(()=>parseImportText(`# TEXTO-BASE 1\nUm\n# QUESTÃO 1\nUm${fourOptions}\n# TEXTO-BASE 1\nDois\n# QUESTÃO 2\nDois${fourOptions}`),/texto-base repetidos/);
  assert.throws(()=>parseImportText('# QUESTÃO 1\nENUNCIADO:\nUm\nALTERNATIVAS:\nA) Um\nA) Dois'),/rótulos.*repetidos/);
});

test("an explicit hierarchy does not receive a topic inferred from another subject",()=>{
  const c=parseImportText(`# QUESTÃO 1\nDISCIPLINA: Legislação Local\nENUNCIADO:\nUma lei trata de porcentagem e juros.${fourOptions}`).candidates[0];
  assert.equal(c.suggestedDiscipline,'Legislação Local');
  assert.equal(c.suggestedTopic,null);assert.equal(c.suggestedSubtopic,null);
});

test("lists and Certo/Errado inside an explicit statement become neither questions nor options",()=>{
  const statement='Considere:\n1. Primeiro comando\na) alínea um\nb) alínea dois\n2. Segundo comando\nCERTO\nERRADO';
  const parsed=parseImportText(`# QUESTÃO 1\nENUNCIADO:\n${statement}\nALTERNATIVAS:\nA) Um\nB) Dois\nGABARITO: A`);
  assert.equal(parsed.candidates.length,1);assert.equal(parsed.candidates[0].statement,statement);assert.equal(parsed.candidates[0].options.length,2);
});

test("annulled prevails among status, inline answer key and general answer key",()=>{
  for(const extra of ['STATUS: Anulada\n','']) {
    const parsed=parseImportText(`# QUESTÃO 1\n${extra}Enunciado${fourOptions}\nGABARITO: A\nGABARITO\n1 ANULADA`);
    assert.equal(parsed.candidates[0].answerKey,'ANULADA');assert.equal(parsed.candidates[0].status,'Anulada');
  }
  assert.equal(parseImportText(`# QUESTÃO 1\nSTATUS: Anulada\nEnunciado${fourOptions}\nGABARITO: A`).candidates[0].answerKey,'ANULADA');
});

test("imports a question without a comment without inventing content", () => {
  const parsed = parseImportText(`# QUESTÃO 1\nEnunciado${fourOptions}\n**Gabarito: C**`);
  assert.equal(parsed.candidates.length, 1);
  assert.equal(parsed.candidates[0].comment, null);
  assert.equal(parsed.candidates[0].answerKey, "C");
});

test("Roman-numeral propositions stay in the statement and an A-D comment stays a comment", () => {
  const parsed = parseImportText(`# QUESTÃO 1
DISCIPLINA: Língua Portuguesa
ASSUNTO: Interpretação textual
SUBASSUNTO: Inferência
ORIGEM DO COMENTÁRIO: Elaborado pelo professor
STATUS DO COMENTÁRIO: Revisado
ENUNCIADO:
Considere as proposições:
I. A primeira proposição.
II. A segunda proposição.
III. A terceira proposição.
IV. A quarta proposição.
ALTERNATIVAS:
A) Somente I
B) Somente II
C) Somente III
D) I e IV
GABARITO: D
COMENTÁRIO:
A) Incorreta.
B) Incorreta.
C) Incorreta.
D) Correta.`);
  assert.equal(parsed.candidates.length, 1);
  const question = parsed.candidates[0];
  assert.equal(question.options.length, 4);
  assert.match(question.statement, /IV\. A quarta proposição/);
  assert.equal(question.answerKey, "D");
  assert.equal(question.explicitDiscipline, "Língua Portuguesa");
  assert.equal(question.explicitSubtopic, "Inferência");
  assert.equal(question.commentOrigin, "Elaborado pelo professor");
  assert.equal(question.commentReviewStatus, "Revisado");
  assert.match(question.comment || "", /D\) Correta/);
});

test("the legacy format keeps internal numbering that comes before the options", () => {
  const parsed = parseImportText(`# QUESTÃO 1
Julgue:
I. Primeiro item.
II. Segundo item.
A) Uma opção
B) Outra opção
GABARITO: B`);
  assert.equal(parsed.candidates[0].options.length, 2);
  assert.match(parsed.candidates[0].statement, /I\. Primeiro item/);
  assert.match(parsed.candidates[0].statement, /II\. Segundo item/);
});

test("conservative joining of visual line breaks keeps legitimate structures and hyphens", () => {
  assert.equal(joinWrappedProse("A literatura exerce papel\nimportante na formação do\nindivíduo."),
    "A literatura exerce papel importante na formação do indivíduo.");
  assert.equal(joinWrappedProse("Primeiro parágrafo.\n\nSegundo parágrafo."), "Primeiro parágrafo.\n\nSegundo parágrafo.");
  assert.equal(joinWrappedProse("Considere:\nI. Primeiro\nII. Segundo"), "Considere:\nI. Primeiro\nII. Segundo");
  assert.equal(joinWrappedProse("guarda-\nchuva"), "guarda-chuva");
  assert.equal(joinWrappedProse("administra-\ntivo"), "administrativo");
  assert.equal(joinWrappedProse("Vento na noite\nLua sobre a serra\nSilêncio no campo\nVozes na água"),
    "Vento na noite\nLua sobre a serra\nSilêncio no campo\nVozes na água");
});

test("recognizes the comment and every marker variation", () => {
  const markers = [
    "COMENTÁRIO:",
    "comentário da questão:",
    "RESOLUÇÃO:",
    "resolução comentada:",
    "EXPLICAÇÃO:",
    "justificativa:",
  ];
  for (const marker of markers) {
    const parsed = parseImportText(`QUESTÃO 1\nEnunciado${fourOptions}\nGABARITO: B\n${marker}\nComentário detectado.`);
    assert.equal(parsed.candidates[0].comment, "Comentário detectado.", marker);
  }
});

test("preserves a multi-line comment", () => {
  const parsed = parseImportText(`QUESTÃO 1\nEnunciado${fourOptions}\nGABARITO: A\nCOMENTÁRIO:\nPrimeira linha.\nSegunda linha.\nTerceira linha.`);
  assert.equal(parsed.candidates[0].comment, "Primeira linha.\nSegunda linha.\nTerceira linha.");
});

test("separates two consecutive questions with comments", () => {
  const parsed = parseImportText(`QUESTÃO 1\nPrimeira${fourOptions}\nGABARITO: A\nCOMENTÁRIO:\nComentário um.\n\nQUESTÃO 2\nSegunda${fourOptions}\nGABARITO: D\nCOMENTÁRIO:\nComentário dois.`);
  assert.equal(parsed.candidates.length, 2);
  assert.equal(parsed.candidates[0].comment, "Comentário um.");
  assert.equal(parsed.candidates[1].comment, "Comentário dois.");
});

test("keeps the passage separate from the comment", () => {
  const parsed = parseImportText(`TEXTO-BASE\nTexto necessário para responder.\n\nQUESTÃO 1\nConsidere o texto.${fourOptions}\nGABARITO: B\nCOMENTÁRIO:\nExplicação posterior.`);
  assert.equal(parsed.baseTexts.length, 1);
  assert.equal(parsed.baseTexts[0].content, "Texto necessário para responder.");
  assert.equal(parsed.candidates[0].baseTextKey, parsed.baseTexts[0].key);
  assert.equal(parsed.candidates[0].comment, "Explicação posterior.");
  assert.doesNotMatch(parsed.baseTexts[0].content, /Explicação posterior/);
});

test("accepts four or five options with a comment", () => {
  const four = parseImportText(`QUESTÃO 1\nEnunciado${fourOptions}\nGABARITO: C\nCOMENTÁRIO:\nQuatro alternativas.`);
  const five = parseImportText(`QUESTÃO 1\nEnunciado${fourOptions}\nE) Alternativa E\nGABARITO: E\nCOMENTÁRIO:\nCinco alternativas.`);
  assert.equal(four.candidates[0].options.length, 4);
  assert.equal(five.candidates[0].options.length, 5);
  assert.equal(five.candidates[0].answerKey, "E");
});

test("recognizes the answer key before the comment in the Markdown pattern", () => {
  const parsed = parseImportText(`# QUESTÃO 1\nEnunciado${fourOptions}\n\n**Gabarito: C**\n\n**Comentário:**\nResposta comentada.`);
  assert.equal(parsed.candidates[0].answerKey, "C");
  assert.equal(parsed.candidates[0].comment, "Resposta comentada.");
});

test("preserves the compact general answer key", () => {
  const parsed = parseImportText(`QUESTÃO 1\nPrimeira${fourOptions}\n\nQUESTÃO 2\nSegunda${fourOptions}\n\nGABARITO: 1 A, 2 D`);
  assert.equal(parsed.candidates.length, 2);
  assert.equal(parsed.candidates[0].answerKey, "A");
  assert.equal(parsed.candidates[1].answerKey, "D");
});

test("does not turn A), B), C), D) in the comment into options", () => {
  const parsed = parseImportText(`QUESTÃO 1\nEnunciado${fourOptions}\nGABARITO: B\nCOMENTÁRIO:\nA) está incorreta.\nB) está correta.\nC) está incorreta.\nD) está incorreta.`);
  assert.equal(parsed.candidates[0].options.length, 4);
  assert.match(parsed.candidates[0].comment || "", /A\) está incorreta/);
  assert.match(parsed.candidates[0].comment || "", /D\) está incorreta/);
});

test("does not split on the word Questão in the middle of the comment", () => {
  const parsed = parseImportText(`QUESTÃO 1\nEnunciado${fourOptions}\nGABARITO: B\nCOMENTÁRIO:\nNesta questão, a concordância determina a resposta. A palavra Questão aparece novamente no meio do texto.`);
  assert.equal(parsed.candidates.length, 1);
  assert.match(parsed.candidates[0].comment || "", /palavra Questão aparece/);
});

test("limits automatic classification to the five initial configurable subjects", () => {
  assert.deepEqual(
    classificationRules.map((rule) => rule.discipline),
    ["Língua Portuguesa", "Matemática", "Informática", "Direito Administrativo", "Legislação Local"],
  );
  const parsed = parseImportText(`QUESTÃO 1\nSobre licenciamento de veículo, assinale.${fourOptions}\nGABARITO: A`);
  assert.equal(parsed.candidates[0].suggestedDiscipline, null);
  const excel = parseImportText(`QUESTÃO 1\nNo Excel, qual função soma valores?${fourOptions}\nGABARITO: A`);
  assert.equal(excel.candidates[0].suggestedDiscipline, "Informática");
});

test("does not confuse the acronym PA with common words of Direito Administrativo", () => {
  const result = classifyQuestionText(
    "Em Direito Administrativo, assinale a alternativa sobre ato administrativo e contratos entre particulares.",
  );
  assert.equal(result.discipline, "Direito Administrativo");
  assert.equal(result.topic, "Atos administrativos");
});

test("consumes delimiters and metadata without leaking into the content", () => {
  const parsed = parseImportText(`\uFEFF# TEXTO BASE 17\r\nTexto\u00a0compartilhado — com “aspas”.\r\n\r\n# QUESTAO 130\r\nDISCIPLINA: Língua Portuguesa\r\nASSUNTO: Interpretação textual\r\nSUBASSUNTO: Inferência\r\nBANCA: Cebraspe\r\nÓRGÃO: Órgão QA\r\nCONCURSO: Concurso QA\r\nCARGO: Cargo QA\r\nANO: 2025\r\nORIGEM: Oficial\r\nDIFICULDADE: Média\r\nSTATUS: Ativa\r\nTEXTO-BASE: TEXTO-BASE 17\r\nENUNCIADO:\r\nAssinale a opção correta.\r\nALTERNATIVAS:\r\nA) Primeira\r\nB) Segunda\r\n**Gabarito: B**\r\n**Comentário:**\r\nComentário final.`);
  const candidate = parsed.candidates[0];
  assert.equal(parsed.candidates.length, 1);
  assert.equal(parsed.baseTexts.length, 1);
  assert.equal(candidate.baseTextKey, "text-base-17");
  assert.equal(candidate.statement, "Assinale a opção correta.");
  assert.equal(candidate.options.length, 2);
  assert.equal(candidate.answerKey, "B");
  assert.equal(candidate.comment, "Comentário final.");
  assert.equal(candidate.explicitDiscipline, "Língua Portuguesa");
  assert.equal(candidate.explicitTopic, "Interpretação textual");
  assert.equal(candidate.explicitSubtopic, "Inferência");
  assert.equal(candidate.board, "Cebraspe");
  assert.equal(candidate.organization, "Órgão QA");
  assert.equal(candidate.contest, "Concurso QA");
  assert.equal(candidate.role, "Cargo QA");
  assert.equal(candidate.year, 2025);
  assert.equal(candidate.sourceType, "Oficial");
  assert.equal(candidate.difficulty, "Média");
  assert.equal(candidate.status, "Ativa");
  assert.equal(parsed.baseTexts[0].content, `Texto\u00a0compartilhado — com “aspas”.`);
  for (const value of [candidate.statement, candidate.comment, ...candidate.options.map((option) => option.content), parsed.baseTexts[0].content]) {
    assert.doesNotMatch(value || "", /#\s*(?:QUEST|TEXTO)|DISCIPLINA:|ENUNCIADO:|ALTERNATIVAS:/i);
  }
});

test("accepts 2, 4, 5 and more than 5 options without an A-E limit", () => {
  for (const count of [2, 4, 5, 7]) {
    const options = Array.from({ length: count }, (_, index) => `${String.fromCharCode(65 + index)}) Opção ${index + 1}`).join("\n");
    const answer = String.fromCharCode(64 + count);
    const parsed = parseImportText(`# QUESTÃO ${count}\nEnunciado\n${options}\nGABARITO: ${answer}`);
    assert.equal(parsed.candidates[0].options.length, count);
    assert.equal(parsed.candidates[0].answerKey, answer);
  }
});

test("converts Certo and Errado without labels into generic options", () => {
  const parsed = parseImportText(`# QUESTÃO 1\nJulgue o item.\nCERTO\nERRADO\nGABARITO: A`);
  assert.deepEqual(parsed.candidates[0].options.map(({ label, content }) => ({ label, content })), [
    { label: "A", content: "Certo" },
    { label: "B", content: "Errado" },
  ]);
});

test("an annulled answer key prevails over an explicit STATUS", () => {
  const parsed = parseImportText(`# QUESTÃO 1\nSTATUS: Ativa\nEnunciado${fourOptions}\nGABARITO: NULA`);
  assert.equal(parsed.candidates[0].answerKey, "ANULADA");
  assert.equal(parsed.candidates[0].status, "Anulada");
});

test("conflicting explicit metadata are preserved for review", () => {
  const parsed = parseImportText(`# QUESTÃO 1\nANO: 2024\nANO: 2025\nORIGEM: Oficial\nORIGEM: Gerada por IA\nEnunciado${fourOptions}\nGABARITO: A`);
  const candidate = parsed.candidates[0];
  assert.equal(candidate.conflicts.length, 2);
  assert.equal(candidate.classificationReviewRequired, true);
  assert.ok(candidate.warnings.includes("CONFLITO DE METADADOS — REVISÃO NECESSÁRIA"));
});

test("several questions can reference the same identified passage", () => {
  const parsed = parseImportText(`# TEXTO-BASE 9\nTexto compartilhado.\n# QUESTÃO 1\nTEXTO-BASE: TEXTO-BASE 9\nPrimeira${fourOptions}\nGABARITO: A\n# QUESTÃO 2\nTEXTO-BASE: TEXTO-BASE 9\nSegunda${fourOptions}\nGABARITO: B`);
  assert.equal(parsed.baseTexts.length, 1);
  assert.equal(parsed.candidates[0].baseTextKey, "text-base-9");
  assert.equal(parsed.candidates[1].baseTextKey, "text-base-9");
});

test("unknown source and status require review without inventing values", () => {
  const parsed = parseImportText(`# QUESTÃO 1\nORIGEM: Fonte misteriosa\nSTATUS: Talvez\nEnunciado${fourOptions}\nGABARITO: A`);
  assert.equal(parsed.candidates[0].sourceType, "Fonte misteriosa");
  assert.equal(parsed.candidates[0].status, "Talvez");
  assert.match(parsed.candidates[0].warnings.join(" "), /Origem desconhecida/);
  assert.match(parsed.candidates[0].warnings.join(" "), /Status desconhecido/);
});

test("separates question metadata from comment metadata", () => {
  const parsed = parseImportText(`# QUESTÃO 1
ORIGEM: Oficial
STATUS: Ativa
ENUNCIADO:
Sobre o texto, assinale a opção correta.
A) Primeira
B) Segunda
GABARITO: B
ORIGEM DO COMENTÁRIO: Elaborado pelo professor
STATUS DO COMENTÁRIO: Revisado
COMENTÁRIO:
A alternativa B está correta.`);
  const candidate = parsed.candidates[0];
  assert.equal(candidate.sourceType, "Oficial");
  assert.equal(candidate.status, "Ativa");
  assert.equal(candidate.commentOrigin, "Elaborado pelo professor");
  assert.equal(candidate.commentReviewStatus, "Revisado");
  assert.equal(candidate.comment, "A alternativa B está correta.");
  assert.doesNotMatch(candidate.comment || "", /ORIGEM DO COMENTÁRIO|STATUS DO COMENTÁRIO/i);
});

test("keeps the comment defaults in old files", () => {
  const parsed = parseImportText(`# QUESTÃO 1
Enunciado
A) Primeira
B) Segunda
GABARITO: A
COMENTÁRIO:
Comentário sem metadados específicos.`);
  const candidate = parsed.candidates[0];
  assert.equal(candidate.commentOrigin, "Não informada");
  assert.equal(candidate.commentReviewStatus, "Não revisado");
});

test("consumes comment metadata even after the comment text", () => {
  const parsed = parseImportText(`# QUESTÃO 1
Enunciado
A) Primeira
B) Segunda
GABARITO: A
COMENTÁRIO:
Explicação preservada.
origem do comentário: Manual
Status do comentário: Revisado`);
  const candidate = parsed.candidates[0];
  assert.equal(candidate.comment, "Explicação preservada.");
  assert.equal(candidate.commentOrigin, "Manual");
  assert.equal(candidate.commentReviewStatus, "Revisado");
});

test("an inline passage does not truncate the question", () => {
  const result = parseImportText(`# QUESTÃO 1\nTEXTO-BASE:\nTexto de apoio.\nENUNCIADO:\nQual opção?\nA) Primeira\nB) Segunda\nGABARITO: B\nCOMENTÁRIO:\nExplicação.`);
  assert.equal(result.candidates[0].statement, "Qual opção?");
  assert.equal(result.candidates[0].options.length, 2);
  assert.equal(result.baseTexts[0].content, "Texto de apoio.");
});

test("numbered lists in the comment do not create phantom questions", () => {
  const result = parseImportText(`# QUESTÃO 1\nEnunciado${fourOptions}\nGABARITO: B\nCOMENTÁRIO:\n1. Primeiro motivo.\n2. Segundo motivo.\n# QUESTÃO 2\nOutro enunciado${fourOptions}\nGABARITO: A`);
  assert.equal(result.candidates.length, 2);
  assert.equal(result.candidates[0].comment, "1. Primeiro motivo.\n2. Segundo motivo.");
});

test("metadata of one question are not inherited by the next ones", () => {
  const result = parseImportText(`# QUESTÃO 1\nBANCA: Banca exclusiva\nANO: 2025\nEnunciado${fourOptions}\nGABARITO: A\n# QUESTÃO 2\nOutro enunciado${fourOptions}\nGABARITO: B`);
  assert.equal(result.candidates[0].board, "Banca exclusiva");
  assert.equal(result.candidates[1].board, null);
  assert.equal(result.candidates[1].year, null);
});

test("a nonexistent explicit reference does not link another passage", () => {
  const result = parseImportText(`# TEXTO-BASE 1\nTexto um.\n# QUESTÃO 1\nTEXTO-BASE: TEXTO-BASE 99\nEnunciado${fourOptions}\nGABARITO: A`);
  assert.equal(result.candidates[0].baseTextKey, null);
  assert.match(result.candidates[0].warnings.join(" "), /Texto-base.*não encontrado/);
});

test("preserves the old numbered format and files with mixed delimiters", () => {
  for(const first of ["1. Primeira", "# QUESTÃO 1\nPrimeira"]) {
    const result=parseImportText(`${first}${fourOptions}\nGABARITO: A\nCOMENTÁRIO:\n1. Motivo um.\n2. Motivo dois.\n2. Segunda questão${fourOptions}\nGABARITO: B`);
    assert.equal(result.candidates.length,2);
    assert.equal(result.candidates[0].comment,"1. Motivo um.\n2. Motivo dois.");
    assert.equal(result.candidates[1].statement,"Segunda questão");
  }
});
