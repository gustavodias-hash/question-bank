import assert from "node:assert/strict";
import test, { after, afterEach } from "node:test";
import { act } from "react";
import { solverQuestion, longSolverQuestion, literalBase, literalStatement, literalComment, rolesCatalog } from "./fixtures/solver.ts";
import { solverEnv, solverDocument as d, solverElement as el, mountSolver, closeSolver, checkLabel, clickText, answerOption, certainty, clickElement, keyElement, selectValue, setInput, readingPreferencesStore } from "./helpers/solver-dom.ts";
import { assertBusy } from "./helpers/busy.ts";

afterEach(closeSolver); after(()=>solverEnv.cleanup());
const text=()=>d.querySelector("#test-root")!.textContent??"";
const field=(legend:string)=>[...d.querySelectorAll("fieldset")].find(x=>x.querySelector("legend")?.textContent===legend)!;
const query=(url:string)=>new URL(url,"https://fixture.test").searchParams;

test("Practice: the counter uses the API total, and zero/invalid values disable the start",async()=>{
  await mountSolver({count:321}); assert.match(text(),/321 questões disponíveis/);
  await setInput('[aria-label="Quantidade de questões"]',"101");assert.equal(el<HTMLButtonElement>(".solver-start-bar > button").disabled,true);
  await mountSolver({count:0,query:"review=1"});assert.match(text(),/0 questões disponíveis/);assert.equal(el<HTMLButtonElement>(".solver-start-bar > button").disabled,true);
});

test("Practice: hierarchical multi-selection removes incompatible children when subjects and topics change",async()=>{
  const h=await mountSolver();
  await clickElement(el('input[name="study-disciplines"]:not(:checked)'));
  await checkLabel("Língua Portuguesa");await checkLabel("Direito Constitucional");
  await checkLabel("Língua Portuguesa · Concordância verbal");await checkLabel("Língua Portuguesa · Regência");await checkLabel("Direito Constitucional · Direitos fundamentais");
  await checkLabel("Sujeito composto");await checkLabel("Verbos transitivos");await checkLabel("Garantias individuais");
  let p=query(h.counts().at(-1)!.url);assert.equal(p.get("disciplineIds"),"1,2");assert.equal(p.get("topicIds"),"11,12,21");assert.equal(p.get("subtopicIds"),"111,121,211");
  await checkLabel("Língua Portuguesa");p=query(h.counts().at(-1)!.url);assert.equal(p.get("topicIds"),"21");assert.equal(p.get("subtopicIds"),"211");
  assert.equal(field("Assuntos (opcional)").querySelectorAll('[role="checkbox"]').length,1);
  await checkLabel("Direito Constitucional · Direitos fundamentais");p=query(h.counts().at(-1)!.url);assert.equal(p.has("subtopicIds"),false);
  assert.match(field("Subassuntos (opcional)").textContent??"",/Selecione um assunto/);
});

test("Practice: boards/institutions/exams/years keep independent multi-selection and catalog years",async()=>{
  const h=await mountSolver(); el<HTMLDetailsElement>(".solver-optional").open=true;
  for(const name of ["Banca de referência","Banca municipal","Prefeitura Municipal","Concurso de referência","2026","2023"])await checkLabel(name);
  let p=query(h.counts().at(-1)!.url);assert.equal(p.get("boardIds"),"3,4");assert.equal(p.get("organizationIds"),"5");assert.equal(p.get("contestIds"),"7");assert.equal(p.get("years"),"2026,2023");
  await checkLabel("Prefeitura Municipal");p=query(h.counts().at(-1)!.url);assert.equal(p.get("contestIds"),"7");
  assert.match(d.querySelector(".solver-optional > summary")?.textContent??"",/Com filtros selecionados/);
  assert.equal(d.querySelector('.solver-optional input[value="2025"]'),null);
});

test("Practice: comment, official, review and quantity go to the queue without new criteria",async()=>{
  const h=await mountSolver();el<HTMLDetailsElement>(".solver-optional").open=true;
  await selectValue("Comentário","Com comentário");
  const restrictions=[...d.querySelectorAll<HTMLElement>('.solver-restriction [role="checkbox"]')];
  await clickElement(restrictions[0]);await clickElement(restrictions[1]);
  const p=query(h.counts().at(-1)!.url);assert.equal(p.get("review"),"1");assert.equal(p.get("sourceType"),"Oficial");assert.equal(p.get("comment"),"with");
  await clickText("Iniciar questões");const session=query(h.requests.find(r=>r.url.includes("session=1"))!.url);
  assert.equal(session.get("quantity"),"1");assert.equal(session.get("random"),"1");assert.equal(session.get("comment"),"with");assert.equal(session.get("sourceType"),"Oficial");
});

test("Practice: attempt history goes to the count and session, and returns to Todas without a parameter",async()=>{
  const h=await mountSolver();el<HTMLDetailsElement>(".solver-optional").open=true;
  assert.equal(query(h.counts().at(-1)!.url).get("history"),null);
  await selectValue("Histórico","Não respondidas");assert.equal(query(h.counts().at(-1)!.url).get("history"),"unanswered");
  await selectValue("Histórico","Já respondidas");assert.equal(query(h.counts().at(-1)!.url).get("history"),"answered");
  await clickText("Iniciar questões");assert.equal(query(h.requests.find(r=>r.url.includes("session=1"))!.url).get("history"),"answered");
});
test("Practice: Todas in the history sends no parameter",async()=>{
  const h=await mountSolver();el<HTMLDetailsElement>(".solver-optional").open=true;
  await selectValue("Histórico","Não respondidas");await selectValue("Histórico","Todas");
  assert.equal(query(h.counts().at(-1)!.url).get("history"),null);
});

test("Practice: a selected option does not anticipate the answer key, comment or POST",async()=>{
  const h=await mountSolver();await clickText("Iniciar questões");await answerOption("A");
  assert.equal(d.querySelectorAll('[data-answer-state="selected"]').length,1);assert.equal(d.querySelectorAll('[data-answer-state="correct"], [data-answer-state="incorrect"], .solver-correction').length,0);
  assert.equal(text().includes(literalComment),false);assert.equal(text().includes("Gabarito:"),false);assert.equal(h.requests.filter(r=>r.url==="/api/attempts").length,0);
  assert.equal(d.querySelectorAll('.answer-option [role="radio"][disabled]').length,0);
});

for(const [label,conf,result,tone] of [["B","Seguro","ACERTO","tone-success"],["B","Dúvida","ACERTO COM DÚVIDA","tone-warning"],["B","Chute","ACERTO POR CHUTE","tone-warning"],["A","Seguro","ERRO","tone-error"]]){
  test(`Practice: confirming ${result} preserves the payload and reveals the correction only afterwards`,async()=>{
    const h=await mountSolver({holdAnswer:true});await clickText("Iniciar questões");await answerOption(label);await certainty(conf);await clickText("Confirmar resposta");
    assert.equal(d.querySelector(".solver-correction"),null);assertBusy(el<HTMLButtonElement>('.solver-question-actions button:last-child'));
    const post=h.requests.find(r=>r.url==="/api/attempts")!;assert.deepEqual(JSON.parse(String(post.init?.body)),{questionId:401,selectedOption:label,confidence:conf,sessionType:"Estudo"});
    await h.releaseAnswer();assert.match(el(".solver-correction").textContent??"",new RegExp(`Resultado: ${result}`));assert.ok(el(".solver-correction").querySelector(`.${tone}`));
    assert.equal(d.querySelectorAll('.answer-option [role="radio"][disabled]').length,3);assert.equal(d.querySelector('[data-answer-state="correct"] .answer-marker')?.textContent,"B)");
    assert.equal(text().includes(literalComment),false);await clickText("Ver comentário");assert.equal(el('.study-comment .study-prose').textContent,literalComment);assert.equal(d.querySelector("script"),null);
  });
}

test("Practice: blank sends a null option and Branco confidence; finishing preserves the score and restart",async()=>{
  const h=await mountSolver();await clickText("Iniciar questões");await clickText("Deixar em branco");
  assert.deepEqual(JSON.parse(String(h.requests.find(r=>r.url==="/api/attempts")!.init?.body)),{questionId:401,selectedOption:null,confidence:"Branco",sessionType:"Estudo"});
  assert.match(el(".solver-correction .tone-neutral").textContent??"",/BRANCO/);
  await clickText("Próxima questão");assert.match(text(),/Sessão concluída/);assert.match(text(),/0%/);
  assert.equal(d.querySelector('a[href="/history"]')?.textContent?.includes("Ver histórico"),true);
  await clickText("Nova sessão");assert.ok(d.querySelector(".solver-setup"));
});

test("Practice: literal text, passage and media preserve order and reference",async()=>{
  await mountSolver();await clickText("Iniciar questões");
  assert.equal(el('.study-base .study-prose').textContent,literalBase);assert.equal(el('.solver-question-content > .study-prose').textContent,literalStatement);
  assert.equal(el('.study-base h2').textContent,solverQuestion.baseTextTitle);
  assert.deepEqual([...d.querySelectorAll('.solver-question img')].map(i=>i.getAttribute("src")),["/api/media/902","/api/media/901"]);
  // The media route answers with an attachment, so a click enlarges the image on the page instead of opening it.
  assert.equal(d.querySelector('.solver-question a[href^="/api/media/"]'),null);
  await clickElement(el('.solver-question button:has(img[src="/api/media/902"])'));
  assert.equal(el('[data-media-dialog] img').getAttribute("src"),"/api/media/902");
  assert.equal(el('[data-media-dialog] h2').textContent,el('.solver-question img[src="/api/media/902"]').getAttribute("alt"));
});

test("Practice: 20px/Serif/Wide stay in the reading wrapper and survive collapsing",async()=>{
  const h=await mountSolver({shell:true});await clickText("Iniciar questões");await answerOption("A");
  await act(async()=>{readingPreferencesStore.update({size:3,font:"serif",spacing:"wide"});});
  const session=el("[data-solver-session]"), question=el(".solver-question");
  await clickElement(el('[data-slot="sidebar-trigger"]'));
  for(const width of [1024,768,390,320,1440])await act(async()=>{solverEnv.resize(width);});
  assert.equal(el("[data-solver-session]"),session);assert.equal(el(".solver-question"),question);assert.equal(d.querySelectorAll('[data-answer-state="selected"]').length,1);
  assert.equal(session.style.getPropertyValue("--question-font-size"),"20px");assert.equal(session.style.getPropertyValue("--question-line-height"),"1.8");
  assert.equal(session.style.getPropertyValue("--question-font-family"),"var(--font-editorial)");
  assert.equal(el('[data-slot="sidebar-trigger"]').style.getPropertyValue("--question-font-size"),"");
  assert.equal(h.requests.filter(r=>r.url.includes("session=1")).length,1);
  assert.match(solverEnv.window.localStorage.getItem("banco-questoes:reading:v1")??"",/serif/);
});

test("Practice: a large font uses the real reading controls and restores the defaults",async()=>{
  await mountSolver();await clickText("Iniciar questões");await clickElement(el('[aria-label="Ajustes de leitura"]'));
  await clickElement(el('[aria-label="Aumentar tamanho do texto"]'));await clickElement(el('[aria-label="Aumentar tamanho do texto"]'));
  await clickText("Serifada");await clickText("Amplo");assert.equal(el("[data-solver-session]").style.getPropertyValue("--question-font-size"),"20px");
  await clickText("Restaurar padrão");assert.equal(el("[data-solver-session]").style.getPropertyValue("--question-font-size"),"16px");
});

test("Practice: many and multi-line options keep literal content and no initial correction state",async()=>{
  await mountSolver({question:longSolverQuestion});await clickText("Iniciar questões");
  assert.equal(d.querySelectorAll(".answer-option").length,8);assert.equal(d.querySelectorAll('[data-answer-state="normal"]').length,8);
  assert.deepEqual([...d.querySelectorAll(".answer-content")].map(x=>x.textContent),longSolverQuestion.options!.map(x=>x.content));
  for(const name of [longSolverQuestion.board,longSolverQuestion.role,longSolverQuestion.contest])assert.ok(text().includes(name!));
});

test("Practice: count/load/save failures do not invent a question or result",async()=>{
  await mountSolver({countError:true});assert.match(text(),/Falha de contagem local/);assert.equal(el<HTMLButtonElement>(".solver-start-bar > button").disabled,true);
  await mountSolver({loadError:true});await clickText("Iniciar questões");assert.match(text(),/Falha ao carregar questão local/);assert.equal(d.querySelector(".solver-question"),null);
  const h=await mountSolver({answerError:true});await clickText("Iniciar questões");await answerOption("B");await clickText("Confirmar resposta");assert.ok(h.notices.includes("Falha de gravação local"));assert.equal(d.querySelector(".solver-correction"),null);
});

test("Practice: loading and an empty queue stay independent states",async()=>{
  const h=await mountSolver({holdQuestion:true});await clickText("Iniciar questões");assert.match(el(".solver-loading").textContent??"",/Carregando questões/);assert.equal(d.querySelector(".solver-question"),null);await h.releaseQuestion();assert.ok(d.querySelector(".solver-question"));
  await mountSolver({empty:true});await clickText("Iniciar questões");assert.match(text(),/Sessão concluída/);assert.equal(d.querySelector(".solver-question"),null);
});

test("Practice: the continuous list keeps the batch, independent answers and duplicate blocking",async()=>{
  const h=await mountSolver({query:"quantity=2",holdAnswer:true});await selectValue("Visualização","Lista contínua");await clickText("Iniciar questões");
  const batch=query(h.requests.find(r=>r.url.includes("batch=1"))!.url);assert.equal(batch.get("ids"),"401,402");
  const cards=[...d.querySelectorAll<HTMLElement>(".solver-question")];assert.equal(cards.length,2);
  await answerOption("A",cards[0]);await certainty("Chute",cards[0]);const confirm=[...cards[0].querySelectorAll<HTMLButtonElement>("button")].find(b=>b.textContent==="Confirmar resposta")!;
  await act(async()=>{confirm.click();confirm.click();});
  assert.equal(h.requests.filter(r=>r.url==="/api/attempts").length,1);assert.equal(cards[0].querySelector(".solver-correction"),null);await h.releaseAnswer();
  assert.ok(cards[0].querySelector('[data-answer-state="correct"]'));assert.equal(cards[1].querySelector(".solver-correction"),null);
  assert.equal(h.requests.filter(r=>r.url==="/api/attempts").length,1);
  await answerOption("B",cards[1]);await clickElement([...cards[1].querySelectorAll<HTMLButtonElement>("button")].find(b=>b.textContent==="Confirmar resposta")!);
  await h.releaseAnswer();assert.equal(h.requests.filter(r=>r.url==="/api/attempts").length,2);await clickText("Encerrar estudo");assert.match(text(),/Sessão concluída/);
});

 test("Practice: Notebook/Review queues by URL preserve IDs, order and session type",async()=>{
  for(const mode of ["Caderno","Revisão recomendada"]){
    const h=await mountSolver({query:`ids=401,402&mode=${encodeURIComponent(mode)}&autostart=1`});
    assert.ok(d.querySelector(".solver-question"));assert.equal(h.requests.some(r=>r.url.includes("session=1")),false);
    await answerOption("B");await clickText("Confirmar resposta");
    const post=h.requests.find(r=>r.url==="/api/attempts")!;assert.equal(JSON.parse(String(post.init?.body)).sessionType,mode);
    await clickText("Próxima questão");const load=h.requests.filter(r=>r.url.includes("/api/questions?")&&!r.url.includes("count=1")).at(-1)!;
    assert.equal(query(load.url).get("ids"),"401,402");assert.equal(query(load.url).get("exclude"),"401");
  }
});

test("Practice: a missing answer key or annulment appears only after confirmation",async()=>{
  await mountSolver({question:{...solverQuestion,answerKey:"ANULADA"}});await clickText("Iniciar questões");
  assert.equal(text().includes("ANULADA"),false);await answerOption("B");await clickText("Confirmar resposta");
  assert.match(el(".solver-correction .tone-neutral").textContent??"",/SEM GABARITO/);assert.match(el(".solver-correction").textContent??"",/ANULADA/);
});

test("Practice: the keyboard operates the options without revealing the answer key",async()=>{
  await mountSolver();await clickText("Iniciar questões");
  const radio=el('[aria-label="Alternativas"] [role="radio"][value="A"]');
  await act(async()=>{radio.focus();});await keyElement(radio,"ArrowRight");
  assert.equal(d.activeElement?.getAttribute("value"),"B");
  assert.equal(d.querySelectorAll('[data-answer-state="correct"]').length,0);
  assert.equal(text().includes("Gabarito:"),false);
});

const progressText=()=>el(".solver-session-toolbar").textContent??"";
const deletions=(h:Awaited<ReturnType<typeof mountSolver>>)=>h.requests.filter(r=>r.init?.method==="DELETE").map(r=>r.url);
test("Practice: Edit leads to the edit page and Delete uses the shared dialog, advancing the queue",async()=>{
  const h=await mountSolver({query:"quantity=2"});await clickText("Iniciar questões");
  assert.equal(el<HTMLAnchorElement>('[aria-label="Editar questão 401"]').getAttribute("href"),"/questions/401/edit");assert.match(progressText(),/Questão 1 de 2/);
  await clickElement(el('[aria-label="Excluir questão 401"]'));assert.ok(h.requests.some(r=>r.url==="/api/questions/401?impact=1"));
  const dialog=el("[data-question-deletion]");assert.match(dialog.textContent??"",/Excluir questão #401\?/);assert.match(dialog.textContent??"",/A exclusão é permanente/);
  await clickText("Cancelar");assert.equal(d.querySelector("[role=alertdialog]"),null);assert.deepEqual(deletions(h),[]);assert.ok(el('[aria-label="Excluir questão 401"]'));
  await clickElement(el('[aria-label="Excluir questão 401"]'));await clickText("Excluir permanentemente");
  assert.deepEqual(deletions(h),["/api/questions/401"]);assert.equal(d.querySelector("[role=alertdialog]"),null);assert.match(h.notices.join(),/Questão excluída/);
  assert.ok(el('[aria-label="Excluir questão 402"]'),"a fila avançou para a próxima questão");assert.match(progressText(),/Questão 1 de 1/);
});
test("Practice: deleting an answered question undoes the score and ends when there are no more questions",async()=>{
  const h=await mountSolver({query:"quantity=2"});await clickText("Iniciar questões");await answerOption("B");await clickText("Confirmar resposta");
  assert.match(progressText(),/1 acertos · 0 erros/);
  await clickElement(el('[aria-label="Excluir questão 401"]'));await clickText("Excluir permanentemente");assert.deepEqual(deletions(h),["/api/questions/401"]);
  assert.match(progressText(),/0 acertos · 0 erros/);assert.match(progressText(),/de 1/);assert.ok(el('[aria-label="Excluir questão 402"]'));
  await clickElement(el('[aria-label="Excluir questão 402"]'));await clickText("Excluir permanentemente");assert.match(text(),/Sessão concluída/);
});
test("Practice: a deletion failure keeps the question, dialog and score",async()=>{
  const h=await mountSolver({query:"quantity=2",deleteError:true});await clickText("Iniciar questões");await clickElement(el('[aria-label="Excluir questão 401"]'));await clickText("Excluir permanentemente");
  assert.match(h.notices.join(),/Falha local ao excluir questão/);assert.equal(h.notices.some(n=>/Questão excluída/.test(n)),false);assert.ok(d.querySelector("[role=alertdialog]"));
  await clickText("Cancelar");assert.ok(el('[aria-label="Excluir questão 401"]'));assert.match(progressText(),/Questão 1 de 2/);
});
test("Practice: in the continuous list, deleting removes only the card and adjusts the total",async()=>{
  const h=await mountSolver({query:"quantity=2"});await selectValue("Visualização","Lista contínua");await clickText("Iniciar questões");
  assert.equal(d.querySelectorAll(".solver-question").length,2);assert.match(progressText(),/0 de 2 respondidas/);
  await clickElement(el('[aria-label="Excluir questão 402"]'));await clickText("Excluir permanentemente");assert.deepEqual(deletions(h),["/api/questions/402"]);
  assert.equal(d.querySelectorAll(".solver-question").length,1);assert.ok(el('[aria-label="Excluir questão 401"]'));assert.match(progressText(),/0 de 1 respondidas/);
});

const waitCount=()=>act(async()=>{await new Promise(resolve=>setTimeout(resolve,360));});
const choiceLabels=(root:Element)=>[...root.querySelectorAll("label")].map(x=>x.textContent?.trim());
const questionLoads=(h:{requests:Array<{url:string}>})=>h.requests.filter(r=>r.url.startsWith("/api/questions?")&&!r.url.includes("count=1")&&!r.url.includes("session=1"));

test("Practice: question search by statement, passage or #ID applies to the count and the session",async()=>{
  const h=await mountSolver({query:"quantity=1"});
  await setInput("#solver-question-search","  CONCORDANCIA  correta ");await waitCount();
  assert.equal(query(h.counts().at(-1)!.url).get("q"),"CONCORDANCIA  correta");assert.match(text(),/2 questões disponíveis para a busca/);
  await setInput("#solver-question-search","demonstracao #402");await waitCount();
  assert.equal(query(h.counts().at(-1)!.url).get("q"),"demonstracao #402");assert.match(text(),/1 questão disponível para a busca/);
  await clickText("Iniciar questões");
  const session=h.requests.find(r=>r.url.includes("session=1"))!;assert.equal(query(session.url).get("q"),"demonstracao #402");
  const load=questionLoads(h).at(-1)!;assert.equal(query(load.url).get("q"),"demonstracao #402");assert.equal(query(load.url).get("ids"),"402");
  assert.ok(el('[aria-label="Editar questão 402"]'));
});

test("Practice: the count waits for a typing pause, and a search without results blocks the start until cleared",async()=>{
  const h=await mountSolver();await waitCount();const before=h.counts().length;
  await setInput("#solver-question-search","o");await setInput("#solver-question-search","ou");await setInput("#solver-question-search","inexistente");
  assert.equal(h.counts().length,before,"nenhuma contagem a cada tecla");assert.match(text(),/Escolha os filtros para consultar a disponibilidade/);
  await waitCount();const searched=h.counts().slice(before);assert.equal(searched.length,1);assert.equal(query(searched[0].url).get("q"),"inexistente");
  assert.match(text(),/0 questões disponíveis para a busca/);assert.equal(el<HTMLButtonElement>(".solver-start-bar > button").disabled,true);
  await keyElement(el("#solver-question-search"),"Escape");assert.equal(el<HTMLInputElement>("#solver-question-search").value,"");
  await waitCount();assert.equal(query(h.counts().at(-1)!.url).has("q"),false);assert.match(text(),/20 questões disponíveis/);
  await setInput("#solver-question-search","#401");await clickElement(el('[aria-label="Limpar busca de questões por enunciado, texto-base ou ID"]'));assert.equal(el<HTMLInputElement>("#solver-question-search").value,"");
});

test("Practice: the continuous list loads the batch with the question search",async()=>{
  const h=await mountSolver({query:"quantity=1"});await selectValue("Visualização","Lista contínua");
  await setInput("#solver-question-search","#401");await waitCount();assert.match(text(),/1 questão disponível para a busca/);
  await clickText("Iniciar questões");
  const batch=questionLoads(h).find(r=>r.url.includes("batch=1"))!;assert.equal(query(batch.url).get("q"),"#401");
  assert.ok(el('[aria-label="Editar questão 401"]'));assert.equal(d.querySelector('[aria-label="Editar questão 402"]'),null);
});

test("Practice: subject, topic, subtopic and catalog filters search without accents and keep the checked ones",async()=>{
  const h=await mountSolver();
  await clickElement(el('input[name="study-disciplines"]:not(:checked)'));
  await setInput('[aria-label="Buscar disciplinas"]',"LINGUA");assert.deepEqual(choiceLabels(el(".solver-discipline-list")),["Língua Portuguesa"]);
  await checkLabel("Língua Portuguesa");
  await setInput('[aria-label="Buscar disciplinas"]',"constitucional");assert.deepEqual(choiceLabels(el(".solver-discipline-list")),["Língua Portuguesa","Direito Constitucional"]);
  await setInput('[aria-label="Buscar disciplinas"]',"xyz");assert.match(field("Disciplinas").textContent??"",/Nenhum resultado para “xyz”/);
  await keyElement(el('[aria-label="Buscar disciplinas"]'),"Escape");assert.equal(el<HTMLInputElement>('[aria-label="Buscar disciplinas"]').value,"");
  await setInput('[aria-label="Buscar assuntos"]',"REGENCIA");assert.deepEqual(choiceLabels(field("Assuntos (opcional)")),["Língua Portuguesa · Regência"]);
  await setInput('[aria-label="Buscar assuntos"]',"portugues");assert.equal(choiceLabels(field("Assuntos (opcional)")).length,2,"assuntos também são encontrados pela disciplina");
  await checkLabel("Língua Portuguesa · Regência");
  await setInput('[aria-label="Buscar subassuntos"]',"transitivos");assert.deepEqual(choiceLabels(field("Subassuntos (opcional)")),["Verbos transitivos"]);
  await checkLabel("Verbos transitivos");
  await setInput('[data-catalog-filter="Órgãos"] input[type="search"]',"MINISTERIO publico");assert.deepEqual(choiceLabels(el('[data-catalog-filter="Órgãos"]')),["Ministério Público"]);
  await checkLabel("Ministério Público");
  await setInput('[data-catalog-filter="Órgãos"] input[type="search"]',"prefeitura");assert.deepEqual(choiceLabels(el('[data-catalog-filter="Órgãos"]')),["Ministério Público","Prefeitura Municipal"]);
  const p=query(h.counts().at(-1)!.url);assert.equal(p.get("disciplineIds"),"1");assert.equal(p.get("topicIds"),"12");assert.equal(p.get("subtopicIds"),"121");assert.equal(p.get("organizationIds"),"6");
});

test("Practice: Roles and Difficulties search without accents and go to the count, session, single question and continuous list",async()=>{
  const h=await mountSolver({query:"quantity=1",catalog:rolesCatalog});
  assert.match(el(".solver-optional summary").textContent??"",/cargos, dificuldades/);
  await setInput('[data-catalog-filter="Cargos"] input[type="search"]',"TECNICO");assert.deepEqual(choiceLabels(el('[data-catalog-filter="Cargos"]')),["Técnico administrativo"]);
  await checkLabel("Técnico administrativo");
  await setInput('[data-catalog-filter="Dificuldades"] input[type="search"]',"dificil");assert.deepEqual(choiceLabels(el('[data-catalog-filter="Dificuldades"]')),["Difícil"]);
  await checkLabel("Difícil");
  let p=query(h.counts().at(-1)!.url);assert.equal(p.get("roleIds"),"9");assert.equal(p.get("difficultyIds"),"13");
  assert.match(el(".solver-optional summary").textContent??"",/Com filtros selecionados/);
  await clickText("Iniciar questões");
  assert.equal(query(h.requests.find(r=>r.url.includes("session=1"))!.url).get("roleIds"),"9");
  const single=questionLoads(h).at(-1)!;assert.equal(query(single.url).get("roleIds"),"9");assert.equal(query(single.url).get("difficultyIds"),"13");
  const c=await mountSolver({query:"quantity=1",catalog:rolesCatalog});await selectValue("Visualização","Lista contínua");
  await checkLabel("Analista Judiciário");await checkLabel("Média");await clickText("Limpar dificuldades");
  p=query(c.counts().at(-1)!.url);assert.equal(p.get("roleIds"),"14");assert.equal(p.has("difficultyIds"),false);
  await clickText("Iniciar questões");const batch=questionLoads(c).find(r=>r.url.includes("batch=1"))!;assert.equal(query(batch.url).get("roleIds"),"14");assert.equal(query(batch.url).has("difficultyIds"),false);
});

test("Practice: after confirming, focus goes to the correction instead of falling on the body",async()=>{
  await mountSolver();await clickText("Iniciar questões");await answerOption("B");
  (d.activeElement as HTMLElement|null)?.blur();
  await clickText("Confirmar resposta");
  const panel=el<HTMLElement>(".solver-correction");
  assert.equal(panel.getAttribute("tabindex"),"-1");
  assert.equal(d.activeElement,panel);
});
