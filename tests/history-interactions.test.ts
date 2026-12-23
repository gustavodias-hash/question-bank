import assert from "node:assert/strict";
import test,{after,afterEach} from "node:test";
import {act} from "react";
import {historyRows,manyHistoryRows,worstHistoryRows,worstHistoryDisciplines} from "./fixtures/history.ts";
import {historyEnv,historyDocument as d,mountHistory,closeHistory,el,click,button,key,select} from "./helpers/history-dom.ts";
import {focusReturnsTo} from "./helpers/settle.ts";
import { assertBusy } from "./helpers/busy.ts";
process.env.TZ="America/Sao_Paulo";
afterEach(closeHistory);after(()=>historyEnv.cleanup());
const row=(id=601)=>el(`[data-attempt-id="${id}"]`);
const count=()=>d.querySelectorAll(".history-entry").length;
const latest=(requests:Array<{url:string}>)=>new URL(requests[requests.length-1].url,"https://fixture.invalid").searchParams;

test("History: mounting uses only real GETs, without writes or invented metrics",async()=>{
 const api=await mountHistory();assert.deepEqual(api.requests.map(r=>r.url).sort(),["/api/attempts?limit=100&offset=0","/api/meta"]);assert.equal(api.mutations().length,0);assert.equal(count(),3);assert.match(el(".history-count").textContent!,/3 tentativas encontradas/);assert.equal(d.querySelector(".history-pagination"),null);
});
test("History: order and identity belong to the attempt, even with a repeated question",async()=>{
 await mountHistory();assert.deepEqual([...d.querySelectorAll(".history-entry")].map(n=>n.getAttribute("data-attempt-id")),["601","600","599"]);assert.equal(d.querySelectorAll('a[href="/questions/41/edit"]').length,2);
});
test("History: recorded fields are literal, without reclassifying isCorrect",async()=>{
 const rows=worstHistoryRows();await mountHistory({rows,disciplines:worstHistoryDisciplines});assert.deepEqual([...d.querySelectorAll(".history-result")].map(n=>n.textContent),rows.map(r=>r.result));assert.ok([...d.querySelectorAll(".history-result")].some(n=>n.textContent==="SEM GABARITO"));
});
test("History: SQL dates are UTC and shown in the time zone of the browser",async()=>{
 await mountHistory();assert.equal(row().querySelector("time")!.textContent,"16/10/2026, 09:30");assert.equal(row(600).querySelector("time")!.textContent,"15/10/2026, 23:15");assert.equal(row().querySelector("time")!.getAttribute("datetime"),historyRows[0].answeredAt);
 process.env.TZ="America/New_York";await mountHistory();process.env.TZ="America/Sao_Paulo";
 // Daylight time is on in October: UTC-4.
 assert.equal(row().querySelector("time")!.textContent,"16/10/2026, 08:30");assert.equal(row(600).querySelector("time")!.textContent,"15/10/2026, 22:15");
});
test("History: an ISO date with an offset keeps the instant and the day change",async()=>{
 await mountHistory({rows:[{...historyRows[0],answeredAt:"2025-12-31T23:30:00-08:00"}]});assert.equal(row().querySelector("time")!.textContent,"01/01/2026, 04:30");
});
test("History: a missing option and topic is neither a zero answer nor new data",async()=>{
 await mountHistory();assert.equal(row(599).querySelector(".history-outcome dd")!.textContent,"—");assert.match(row(599).querySelector(".history-classification")!.textContent!,/Assunto não informado/);assert.equal(d.querySelector("img"),null);
});
test("History: the classification is identified as current; the source uses only the real DTO",async()=>{
 const rows=worstHistoryRows();await mountHistory({rows,disciplines:worstHistoryDisciplines});assert.match(el(".history-classification").textContent!,/Classificação atual da questão/);assert.match(row(9899).querySelector(".history-origin")!.textContent!,/Simulado.*18/);assert.match(row(9897).querySelector(".history-origin")!.textContent!,/Revisão recomendada/);
});
test("History: the full statement preserves spaces, formulas and literal HTML/Markdown",async()=>{
 const rows=worstHistoryRows();const api=await mountHistory({rows,disciplines:worstHistoryDisciplines});const details=el<HTMLDetailsElement>(".history-statement");await click(details.querySelector("summary")!);assert.equal(details.open,true);assert.equal(details.querySelector("p")!.textContent,rows[0].statement);assert.equal(details.querySelector("b,script"),null);assert.equal(api.mutations().length,0);
});
test("History: navigation is a native anchor to the existing editor",async()=>{
 await mountHistory();for(const entry of d.querySelectorAll(".history-entry")){const id=Number(entry.getAttribute("data-attempt-id")),source=historyRows.find(r=>r.id===id)!;assert.equal(entry.querySelector("a")!.getAttribute("href"),`/questions/${source.questionId}/edit`);}assert.equal(el('a[href="/questions/41/edit"]').getAttribute("role"),null);
});
test("History: the subject filter keeps the limit, offset and absence of POST",async()=>{
 const api=await mountHistory();await select("#history-discipline","Língua Portuguesa");assert.equal(latest(api.requests).get("disciplineId"),"1");assert.equal(latest(api.requests).get("limit"),"100");assert.equal(latest(api.requests).get("offset"),"0");assert.equal(count(),2);assert.equal(api.mutations().length,0);
});
test("History: results and combined filters keep exact values",async()=>{
 const api=await mountHistory();await select("#history-result","ERRO");await select("#history-discipline","Direito Administrativo");const p=latest(api.requests);assert.equal(p.get("result"),"ERRO");assert.equal(p.get("disciplineId"),"2");assert.equal(count(),1);
});
test("History: all seven legacy filter values remain available",async()=>{
 await mountHistory();await key(el("#history-result"),"ArrowDown");assert.deepEqual([...d.querySelectorAll("[role=option]")].map(n=>n.textContent),["Todos os resultados","ACERTO","ACERTO SEGURO","ACERTO COM DÚVIDA","ACERTO POR CHUTE","ERRO","BRANCO","SEM GABARITO"]);
});
test("History: clearing filters in the initial state does not trigger a new query",async()=>{
 const api=await mountHistory();const before=api.requests.length;await button("Limpar filtros");assert.equal(api.requests.length,before);
});
test("History: changing a filter and clearing reset the selection and page",async()=>{
 const api=await mountHistory({rows:manyHistoryRows()});await click(el("#history-select-10000"));await button("Próxima");await select("#history-result","ERRO");assert.equal(latest(api.requests).get("offset"),"0");assert.equal(d.querySelector(".history-selection-count"),null);await button("Limpar filtros");assert.equal(latest(api.requests).get("result"),null);assert.equal(latest(api.requests).get("offset"),"0");
});
test("History: pagination uses the global total of the scope and 100 received records",async()=>{
 const api=await mountHistory({rows:manyHistoryRows()});assert.equal(count(),100);assert.match(el(".history-count").textContent!,/205 tentativas/);assert.match(el(".history-page-selection").textContent!,/100 registros recebidos/);assert.match(el(".history-pagination").textContent!,/Página 1 de 3/);await button("Próxima");assert.equal(latest(api.requests).get("offset"),"100");await button("Anterior");assert.equal(latest(api.requests).get("offset"),"0");
});
test("History: page size + 1 keeps the record on the second page",async()=>{
 await mountHistory({rows:manyHistoryRows(101)});assert.equal(count(),100);await button("Próxima");assert.equal(count(),1);assert.match(el(".history-page-selection").textContent!,/1 registro recebido/);assert.match(el(".history-pagination").textContent!,/Página 2 de 2/);
});
test("History: the selection crosses pages without selecting invisible records",async()=>{
 await mountHistory({rows:manyHistoryRows()});await click(el("#history-select-10000"));await button("Próxima");assert.equal(el("#history-select-page").getAttribute("data-state"),"unchecked");await click(el("#history-select-9900"));assert.match(el(".history-selection-count").textContent!,/2 selecionada/);await button("Anterior");assert.equal(el("#history-select-10000").getAttribute("data-state"),"checked");assert.equal(el("#history-select-page").getAttribute("data-state"),"indeterminate");
});
test("History: selecting a page deduplicates, and clearing keeps the other page",async()=>{
 await mountHistory({rows:manyHistoryRows()});await click(el("#history-select-10000"));await button("Próxima");await click(el("#history-select-page"));assert.match(el(".history-selection-count").textContent!,/101 selecionada/);await click(el("#history-select-page"));assert.match(el(".history-selection-count").textContent!,/1 selecionada/);await button("Desmarcar todas");assert.equal(d.querySelector(".history-selection-count"),null);
});
test("History: single deletion requires confirmation and keeps the described impact",async()=>{
 const api=await mountHistory();await button("Excluir",row());assert.equal(api.mutations().length,0);assert.match(el('[role="alertdialog"]').textContent!,/Caderno de erros[\s\S]*estatísticas[\s\S]*Resultados salvos nos próprios simulados permanecem/);assert.equal(d.activeElement,el('[role="alertdialog"] button'));await button("Cancelar");assert.equal(api.mutations().length,0);assert.equal(d.querySelector('[role="alertdialog"]'),null);assert.equal(count(),3);
});
test("History: a single DELETE keeps the payload and repeats the query only after the response",async()=>{
 const api=await mountHistory();await button("Excluir",row());await button("Excluir 1");assert.deepEqual(api.mutations()[0].body,{mode:"selected",ids:[601],disciplineId:null,result:null,expectedCount:1});assert.equal(count(),2);assert.equal(d.querySelector('[data-attempt-id="601"]'),null);assert.match(api.notices[0].text,/1 tentativa/);
});
test("History: DELETE selected keeps only the chosen IDs",async()=>{
 const api=await mountHistory();await click(el("#history-select-601"));await click(el("#history-select-599"));await button("Excluir selecionadas");await button("Excluir 2");assert.deepEqual(api.mutations()[0].body,{mode:"selected",ids:[601,599],disciplineId:null,result:null,expectedCount:2});assert.equal(count(),1);assert.ok(row(600));
});
test("History: filtered deletion sends the filters and expectedCount of the whole scope",async()=>{
 const api=await mountHistory();await select("#history-discipline","Língua Portuguesa");await button("Limpar 2 resultado(s) filtrado(s)");await button("Excluir 2");assert.deepEqual(api.mutations()[0].body,{mode:"filtered",disciplineId:1,result:null,expectedCount:2});assert.equal(count(),0);assert.equal(api.rows().length,1);assert.match(el(".history-empty").textContent!,/com estes filtros/);
});
test("History: clear all pre-checks the global total despite the active filter",async()=>{
 const api=await mountHistory();await select("#history-result","ERRO");await button("Limpar todo o histórico");assert.equal(api.requests.at(-1)!.url,"/api/attempts?limit=1");assert.equal(api.mutations().length,0);assert.match(el('[role="alertdialog"]').textContent!,/Excluir 3 tentativa/);await button("Excluir 3");assert.deepEqual(api.mutations()[0].body,{mode:"all",disciplineId:null,result:"ERRO",expectedCount:3});assert.equal(api.rows().length,0);
});
test("History: a pre-check with an error or zero does not open the confirmation",async()=>{
 for(const options of [{preflightError:true},{preflightTotal:0}]){const api=await mountHistory(options);await button("Limpar todo o histórico");assert.equal(d.querySelector('[role="alertdialog"]'),null);assert.equal(api.mutations().length,0);assert.equal(api.notices.length,1);}
});
test("History: clear all without a connection shows the notice and keeps the focus on the button",async()=>{
 const api=await mountHistory({preflightOffline:true}),clear=el<HTMLButtonElement>(".history-delete-all");clear.focus();await click(clear);assert.deepEqual(api.notices.map(n=>n.text),["Não foi possível conferir o Histórico."]);assert.equal(d.activeElement,clear);assert.equal(d.querySelector('[role="alertdialog"]'),null);assert.equal(api.mutations().length,0);
});
test("History: a pending DELETE does not remove optimistically and blocks confirm/cancel",async()=>{
 const api=await mountHistory({holdDelete:true});await button("Excluir",row());await button("Excluir 1");assert.equal(count(),3);const [cancel,confirm]=d.querySelectorAll<HTMLButtonElement>('[role="alertdialog"] button');assert.ok(cancel.disabled);assertBusy(confirm);assert.equal(api.requests.filter((r)=>r.method==="DELETE").length,1);assert.equal(api.notices.length,0);await api.release("delete");assert.equal(count(),2);assert.equal(d.querySelector('[role="alertdialog"]'),null);
});
test("History: a DELETE failure keeps the selection/confirmation and shows the original cause",async()=>{
 const api=await mountHistory({deleteError:"O Histórico mudou: 2 tentativa(s) correspondem agora à seleção."});await click(el("#history-select-601"));await button("Excluir selecionadas");await button("Excluir 1");assert.equal(count(),3);assert.ok(d.querySelector('[role="alertdialog"]'));assert.equal(el("#history-select-601").getAttribute("data-state"),"checked");assert.match(api.notices[0].text,/O Histórico mudou/);assert.equal(api.loads(),2);
});
test("History: success emits the existing event and clears the selection without another POST",async()=>{
 let events=0;const listener=()=>events++;historyEnv.window.addEventListener("bank-study-changed",listener);try{const api=await mountHistory();await click(el("#history-select-601"));await button("Excluir selecionadas");await button("Excluir 1");assert.equal(events,1);assert.equal(d.querySelector(".history-selection-count"),null);assert.equal(api.mutations().length,1);}finally{historyEnv.window.removeEventListener("bank-study-changed",listener);}
});
test("History: deleting the last page returns to the last valid page",async()=>{
 const api=await mountHistory({rows:manyHistoryRows()});await button("Próxima");await button("Próxima");assert.equal(count(),5);await click(el("#history-select-page"));await button("Excluir selecionadas");await button("Excluir 5");assert.equal(count(),100);assert.equal(latest(api.requests).get("offset"),"100");assert.match(el(".history-pagination").textContent!,/Página 2 de 2/);
});
test("History: the initial load does not show zero as a queried count",async()=>{
 const api=await mountHistory({holdLoad:true});assert.match(el('[role="status"]').textContent!,/Carregando tentativas/);assert.equal(d.querySelector(".history-count,.history-empty,.history-management"),null);assert.equal(api.mutations().length,0);await api.release("load");assert.equal(count(),3);
});
test("History: a query failure shows neither a false empty state nor a valid count",async()=>{
 const api=await mountHistory({loadError:"Falha local do Histórico — causa preservada"});assert.match(el('[role="alert"]').textContent!,/causa preservada/);assert.equal(d.querySelector(".history-count,.history-empty,.history-pagination"),null);assert.equal(api.mutations().length,0);
});
test("History: empty without a filter keeps the real CTA and shows no new deletion",async()=>{
 const api=await mountHistory({rows:[]});assert.match(el(".history-empty").textContent!,/Resolva questões/);assert.equal(el('.history-empty a').getAttribute("href"),"/practice");assert.equal(d.querySelector(".history-management"),null);assert.equal(api.mutations().length,0);
});
test("History: empty after a filter suggests clearing without inventing a new filter",async()=>{
 await mountHistory();await select("#history-result","SEM GABARITO");assert.match(el(".history-empty").textContent!,/Altere ou limpe os filtros/);assert.equal(d.querySelectorAll('[role="combobox"]').length,2);assert.equal(el('.history-empty a').getAttribute("href"),"/practice");
});
test("History: one record uses the received count, and the total is semantically distinct",async()=>{
 await mountHistory({rows:[historyRows[0]]});assert.match(el(".history-count").textContent!,/1 tentativa encontrada/);assert.match(el(".history-page-selection").textContent!,/1 registro recebido/);assert.equal(count(),1);
});
test("History: labels, focus and Escape on the Select work in the simulated DOM",async()=>{
 const api=await mountHistory();for(const label of d.querySelectorAll<HTMLLabelElement>('[data-history] label[for]'))assert.ok(d.getElementById(label.htmlFor));const trigger=el("#history-discipline");trigger.focus();await key(trigger,"ArrowDown");await key(el('[role="listbox"]'),"Escape");assert.equal(d.querySelector('[role="listbox"]'),null);await focusReturnsTo(trigger);assert.ok(d.activeElement===trigger);assert.equal(api.mutations().length,0);
});
test("History: Escape in the dialog cancels without DELETE and removes the overlay",async()=>{
 const api=await mountHistory();await button("Excluir",row());await key(el('[role="alertdialog"]'),"Escape");assert.equal(d.querySelector('[role="alertdialog"]'),null);assert.equal(d.querySelector('[data-slot="alert-dialog-overlay"]'),null);assert.notEqual(d.body.style.pointerEvents,"none");assert.equal(api.mutations().length,0);
});
test("History: tapping the label selects the identified Radix square without deleting",async()=>{
 const api=await mountHistory();await click(el('label[for="history-select-601"]'));assert.equal(el("#history-select-601").getAttribute("data-state"),"checked");assert.equal(el("#history-select-601").getAttribute("role"),"checkbox");assert.equal(api.mutations().length,0);
});
test("History: sidebar, themes and widths preserve records, filters and selection",async()=>{
 const api=await mountHistory({shell:true});await select("#history-discipline","Língua Portuguesa");await click(el("#history-select-601"));const node=el("#history-select-601");await click(el('[data-slot="sidebar-trigger"]'));await click(el(".shell-theme-toggle"));for(const width of [1440,1024,768,390,320,1440])await act(async()=>{historyEnv.resize(width);});assert.ok(node===el("#history-select-601"));assert.equal(node.getAttribute("data-state"),"checked");assert.match(el("#history-discipline").textContent!,/Língua Portuguesa/);assert.equal(api.mutations().length,0);
});
