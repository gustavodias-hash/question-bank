import assert from 'node:assert/strict';
import test,{after,afterEach} from 'node:test';
import {act} from 'react';
import {simulationFixture,finalSimulation,longSimulation} from './fixtures/simulations.ts';
import {literalBase,literalStatement,literalComment} from './fixtures/solver.ts';
import {simEnv,simDocument as d,el,mountSimulation,closeSimulation,click,button,key,select,input,check,answer,advance,readingPreferencesStore} from './helpers/simulation-dom.ts';
import {focusReturnsTo,settle} from './helpers/settle.ts';
afterEach(closeSimulation);after(()=>simEnv.cleanup());
const text=()=>d.querySelector('#test-root')!.textContent??'';
const actions=(h:Awaited<ReturnType<typeof mountSimulation>>,action:string)=>h.requests.filter(r=>r.body?.action===action);
const posts=(h:Awaited<ReturnType<typeof mountSimulation>>)=>h.requests.filter(r=>r.init?.method==='POST');

test('Mock exams: creation preserves defaults, payload, limits and the native redirect',async()=>{
 const h=await mountSimulation({view:'builder'});assert.ok(d.querySelector('a[href="/mock-exams/history"]'));
 await input('[aria-label="Quantidade total de questões"]','101');assert.equal(el<HTMLButtonElement>('.sim-create-button').disabled,true);
 await input('[aria-label="Quantidade total de questões"]','0');assert.equal(el<HTMLButtonElement>('.sim-create-button').disabled,true);
 await input('[aria-label="Quantidade total de questões"]','10');await button('Criar simulado');
 assert.deepEqual(posts(h)[0].body,{title:'',mode:'automatic',disciplineIds:[],quantity:10,filters:{sourceMode:'official-external',boardIds:[],organizationIds:[],contestIds:[],roleIds:[],difficultyIds:[],years:[],neverAnswered:false,answeredOnly:false,previouslyWrong:false,markedReview:false,withComment:false,classifiedOnly:false,excludeAnnulled:true},timerMode:'Sem cronômetro',timeLimitSeconds:null,allowPartial:false});
 assert.deepEqual(h.redirects,['/mock-exams/71']);assert.equal(posts(h).length,1);
});
test('Mock exams: independent catalogs, explicit selection and time go to creation',async()=>{
 const h=await mountSimulation({view:'builder'});await check('Escolher disciplinas');assert.equal(el<HTMLButtonElement>('.sim-create-button').disabled,true);await check('Língua Portuguesa');
 for(const label of ['Banca de referência','Prefeitura Municipal','Concurso de referência','2026'])await check(label);
 await select('Histórico','Não respondidas');
 await check('Prefeitura Municipal');await select('Cronômetro','Tempo limite');await input('[aria-label="Horas"]','0');await input('[aria-label="Minutos"]','25');await input('[aria-label="Nome do simulado"]','Revisão local');await button('Criar simulado');
 const body=posts(h)[0].body!;assert.deepEqual(body.disciplineIds,[1]);assert.equal(body.timeLimitSeconds,1500);assert.equal(body.title,'Revisão local');assert.deepEqual(body.filters,{sourceMode:'official-external',boardIds:[3],organizationIds:[],contestIds:[7],roleIds:[],difficultyIds:[],years:[2026],neverAnswered:true,answeredOnly:false,previouslyWrong:false,markedReview:false,withComment:false,classifiedOnly:false,excludeAnnulled:true});
});
test('Mock exams: blocks preserve the hierarchy and clear incompatible children',async()=>{
 const h=await mountSimulation({view:'builder'});await check('Personalizada por blocos');
 await select('Disciplina do simulado','Língua Portuguesa');await select('Assunto do simulado','Concordância verbal');await select('Subassunto do simulado','Sujeito composto');
 await select('Assunto do simulado','Regência');assert.match(el('[aria-label="Subassunto do simulado"]').textContent??'',/Todos os subassuntos/);
 await select('Disciplina do simulado','Direito Constitucional');assert.match(el('[aria-label="Assunto do simulado"]').textContent??'',/Todos os assuntos/);
 await button('Criar simulado');assert.deepEqual(posts(h)[0].body?.allocations,[{disciplineId:2,topicId:null,subtopicId:null,quantity:10}]);assert.equal(posts(h)[0].body?.quantity,undefined);
});
test('Mock exams: collapsed filters keep the main action, and 409 allows reducing without a new endpoint',async()=>{
 const h=await mountSimulation({view:'builder',insufficient:true});el<HTMLDetailsElement>('.sim-filter-panel').open=false;assert.equal(el('.sim-create-button').closest('details'),null);
 await button('Criar simulado');assert.match(text(),/Quantidade insuficiente/);assert.equal(h.redirects.length,0);await button('Reduzir para 3');await button('Criar simulado');assert.equal(posts(h)[1].body?.quantity,3);assert.equal(h.requests.some(r=>r.url.startsWith('/api/questions')),false);
});
test('Mock exams: the include-answered retry changes only the intended filter',async()=>{
 const h=await mountSimulation({view:'builder',insufficient:true});await select('Histórico','Não respondidas');await button('Criar simulado');await button('Incluir já respondidas');assert.equal((posts(h)[0].body?.filters as Record<string,unknown>).neverAnswered,true);assert.equal((posts(h)[1].body?.filters as Record<string,unknown>).neverAnswered,false);assert.equal(posts(h)[1].body?.allowPartial,false);
});
test('Mock exams: the Já respondidas history sends answeredOnly without neverAnswered',async()=>{
 const h=await mountSimulation({view:'builder'});await select('Histórico','Já respondidas');await button('Criar simulado');
 const filters=posts(h)[0].body?.filters as Record<string,unknown>;assert.equal(filters.answeredOnly,true);assert.equal(filters.neverAnswered,false);
});
test('Mock exams: a pending creation blocks duplication, and a failure does not redirect',async()=>{
 const h=await mountSimulation({view:'builder',holdCreate:true,createError:true});await button('Criar simulado');await click(el('.sim-create-button'));assert.equal(posts(h).length,1);await h.release('create');assert.match(h.notices.join(),/Falha local ao criar/);assert.equal(h.redirects.length,0);assert.equal(el<HTMLButtonElement>('.sim-create-button').disabled,false);
});
test('Mock exams: recent ones distinguish an unavailable count from zero',async()=>{
 await mountSimulation({view:'builder',history:[{...simulationFixture,answeredCount:undefined},{...simulationFixture,id:72,answeredCount:0}]});const links=[...d.querySelectorAll('.sim-recent-link')];assert.match(links[0].textContent??'',/— respondidas/);assert.match(links[1].textContent??'',/0 respondidas/);assert.deepEqual(links.map(x=>x.getAttribute('href')),['/mock-exams/71','/mock-exams/72']);
});
test('Mock exams: restores position and selection without revealing the answer key even if it comes in the active payload',async()=>{
 const s=structuredClone(finalSimulation);s.status='Em andamento';s.currentPosition=1;s.questions[1].selectedOption='A';s.questions[1].confidence='Chute';await mountSimulation({simulation:s});
 assert.match(text(),/Questão 2 de 2/);assert.equal(el('[aria-label="Alternativas do simulado"] [value="A"]').getAttribute('aria-checked'),'true');assert.equal(d.querySelector('.sim-correction, [data-answer-state=correct], [data-answer-state=incorrect], .sim-final-summary'),null);assert.equal(text().includes(literalComment),false);
});
test('Mock exams: changing the option saves the original IDs, confidence and position without revealing the correction',async()=>{
 const h=await mountSimulation();await answer('A');await answer('B');await click(el('[aria-label="Grau de certeza"] [value="Dúvida"]'));assert.equal(actions(h,'answer').length,0);await button('Salvar resposta');assert.deepEqual(actions(h,'answer')[0].body,{action:'answer',simulationQuestionId:801,selectedOption:'B',confidence:'Dúvida',position:0});assert.equal(d.querySelector('.sim-correction'),null);assert.equal(el('.sim-map-item').title,'Questão 1: atual; respondida');
});
test('Mock exams: navigation saves the change before the position and restores answers on return',async()=>{
 const h=await mountSimulation();await answer('A');await button('Próxima');assert.deepEqual(h.requests.filter(r=>r.body).map(r=>r.body?.action),['answer','position']);assert.equal(h.store().currentPosition,1);await button('Anterior');assert.equal(el('[aria-label="Alternativas do simulado"] [value="A"]').getAttribute('aria-checked'),'true');assert.equal(actions(h,'answer').length,1);
});
test('Mock exams: an explicit blank differs from unanswered and does not advance by itself',async()=>{
 const h=await mountSimulation();await button('Salvar em branco');assert.deepEqual(actions(h,'answer')[0].body,{action:'answer',simulationQuestionId:801,selectedOption:null,confidence:'Branco',position:0});assert.match(el('.sim-map-item').title,/salva em branco/);assert.match(el('.sim-map-item:nth-child(2)').title,/não respondida/);assert.match(text(),/1 respondidas · 1 sem resposta/);assert.equal(actions(h,'position').length,0);
});
test('Mock exams: a save failure preserves the selection and prevents navigation',async()=>{
 const h=await mountSimulation({answerError:true});await answer('A');await button('Próxima');assert.equal(actions(h,'position').length,0);assert.match(text(),/Questão 1 de 2/);assert.match(h.notices.join(),/Falha local ao salvar/);assert.equal(el('[value="A"][role=radio]').getAttribute('aria-checked'),'true');
});
test('Mock exams: a pending save blocks duplicate answers and finishing',async()=>{
 const h=await mountSimulation({holdAnswer:true});await answer('B');await button('Salvar resposta');await button('Salvar resposta');await button('Finalizar simulado');assert.equal(actions(h,'answer').length,1);assert.equal(d.querySelector('[role=alertdialog]'),null);await h.release('answer');assert.match(text(),/1 respondidas/);
});
test('Mock exams: the absolute clock does not restart on save or navigation and keeps one interval',async()=>{
 const h=await mountSimulation();assert.equal(el('[role=timer]').textContent?.endsWith('00:58:00'),true);await advance(10);await answer('A');await button('Salvar resposta');assert.equal(h.intervals(),1);await button('Próxima');await advance(5);assert.equal(el('[role=timer]').textContent?.endsWith('00:57:45'),true);assert.equal(h.store().startedAt,simulationFixture.startedAt);
});
test('Mock exams: count-up mode and recovery use startedAt; without a timer no interval is created',async()=>{
 const h=await mountSimulation({simulation:{...simulationFixture,timerMode:'Crescente'},now:'2026-10-16T10:15:00Z'});assert.equal(el('[role=timer]').getAttribute('aria-label'),'Tempo decorrido');assert.equal(el('[role=timer]').textContent?.endsWith('00:15:00'),true);assert.equal(h.intervals(),1);
 const no=await mountSimulation({simulation:{...simulationFixture,timerMode:'Sem cronômetro'}});assert.equal(no.intervals(),0);assert.equal(d.querySelector('[role=timer]'),null);await advance(4000);assert.equal(actions(no,'finish').length,0);
});
test('Mock exams: expiry triggers one finish and releases the result only after server confirmation',async()=>{
 const h=await mountSimulation({simulation:{...simulationFixture,timeLimitSeconds:125},holdFinish:true});assert.ok(el('[role=timer]').classList.contains('sim-clock-warning'));await advance(5);assert.equal(actions(h,'finish').length,1);assert.equal(d.querySelector('.sim-final-summary'),null);await advance(10);assert.equal(actions(h,'finish').length,1);await h.release('finish');assert.ok(d.querySelector('.sim-final-summary'));assert.equal(h.intervals(),0);
});
test('Mock exams: expiry during a save waits for it, without a parallel engine',async()=>{
 const h=await mountSimulation({simulation:{...simulationFixture,timeLimitSeconds:125},holdAnswer:true});await answer('A');await button('Salvar resposta');await advance(5);assert.equal(actions(h,'finish').length,0);await h.release('answer');assert.equal(actions(h,'finish').length,1);assert.deepEqual(h.requests.filter(r=>r.body).map(r=>r.body?.action),['answer','finish']);
});
test('Mock exams: the confirmation keeps cancel, Escape and focus return',async()=>{
 const h=await mountSimulation();const trigger=el<HTMLButtonElement>('.sim-run-toolbar > button:last-child');trigger.focus();await click(trigger);assert.ok(d.querySelector('[role=alertdialog]'));await button('Continuar respondendo');assert.equal(actions(h,'finish').length,0);await focusReturnsTo(trigger);assert.ok(d.activeElement===trigger);await click(trigger);await key(el('[role=alertdialog]'),'Escape');assert.equal(d.querySelector('[role=alertdialog]'),null);assert.equal(d.querySelector('[data-slot=alert-dialog-overlay]'),null);await focusReturnsTo(trigger);assert.ok(d.activeElement===trigger);
});
test('Mock exams: a manual finish saves the selection before finishing, without early success',async()=>{
 const h=await mountSimulation({holdFinish:true});await answer('B');await button('Finalizar simulado');assert.match(el('[role=alertdialog]').textContent??'',/A resposta atual será salva/);await button('Finalizar e corrigir');assert.deepEqual(h.requests.filter(r=>r.body).map(r=>r.body?.action),['answer','finish']);assert.equal(d.querySelector('.sim-correction'),null);assert.equal(h.notices.some(s=>s.includes('correção completa')),false);await h.release('finish');assert.match(text(),/Resultado e correção/);assert.match(h.notices.join(),/correção completa/);
});
test('Mock exams: a finish error keeps the run, selection and manual retry',async()=>{
 const h=await mountSimulation({finishError:true});await answer('A');await button('Finalizar simulado');await button('Finalizar e corrigir');assert.equal(d.querySelector('.sim-final-summary'),null);assert.match(h.notices.join(),/Falha local ao finalizar/);assert.equal(el('[value="A"][role=radio]').getAttribute('aria-checked'),'true');await button('Finalizar simulado');await button('Finalizar e corrigir');assert.equal(actions(h,'finish').length,2);assert.equal(actions(h,'answer').length,1);
});
test('Mock exams: results preserve exact percentages, correction and review without PATCH',async()=>{
 const h=await mountSimulation({simulation:finalSimulation});assert.match(el('.sim-final-summary').textContent??'',/37.125%/);assert.match(el('.sim-discipline-results').textContent??'',/Língua Portuguesa: 1\/2/);assert.equal(el('.study-comment .study-prose').textContent,literalComment);assert.ok(d.querySelector('.sim-correction .tone-warning'));assert.equal(d.querySelectorAll('.answer-option [role=radio][disabled]').length,3);assert.equal(el('[data-answer-state=correct] .answer-marker').textContent,'B)');await button('Próxima');assert.equal(h.requests.filter(r=>r.init?.method==='PATCH').length,0);assert.ok(d.querySelector('.sim-correction .tone-neutral'));assert.match(text(),/Em branco/);assert.ok(d.querySelector('a[href="/mock-exams/history"]'));
});
test('Mock exams: a missing comment and no answer key have explicit information',async()=>{
 const s=structuredClone(finalSimulation);s.questions[0]={...s.questions[0],answerKey:null,comment:null,result:'SEM GABARITO',isCorrect:null};await mountSimulation({simulation:s});assert.match(el('.sim-correction').textContent??'',/Não identificado/);assert.ok(d.querySelector('.sim-correction .tone-neutral'));assert.equal(d.querySelector('[data-answer-state=correct]'),null);
});
test('Mock exams: sidebar, theme, map, reading and responsiveness preserve the DOM, answer and clock',async()=>{
 const h=await mountSimulation({shell:true});await answer('A');const runner=el('[data-simulation-runner]'),question=el('.sim-question');await click(el('[data-slot=sidebar-trigger]'));
 await act(async()=>{readingPreferencesStore.update({size:3,font:'serif',spacing:'wide'});for(const width of [1024,768,390,320,1440])simEnv.resize(width);});
 await click(el('[aria-label="Ajustes de leitura"]'));await key(el('[data-slot=popover-content]'),'Escape');el<HTMLDetailsElement>('.sim-question-map').open=false;await advance(10);
 await click(el('[aria-label="Usar tema escuro"]'));assert.ok(d.documentElement.classList.contains('dark'));assert.ok(el('[data-simulation-runner]')===runner);assert.ok(el('.sim-question')===question);assert.equal(el('[value="A"][role=radio]').getAttribute('aria-checked'),'true');assert.equal(runner.style.getPropertyValue('--question-font-size'),'20px');assert.equal(runner.style.getPropertyValue('--question-line-height'),'1.8');assert.match(simEnv.window.localStorage.getItem('banco-questoes:reading:v1')??'',/serif/);assert.equal(h.requests.filter(r=>r.url==='/api/simulations/71').length,1);assert.equal(h.intervals(),1);assert.equal(el('[role=timer]').textContent?.endsWith('00:57:50'),true);
});
test('Mock exams: reading settings restore the default without changing the answer or writing to the API',async()=>{
 const h=await mountSimulation();await answer('B');await click(el('[aria-label="Ajustes de leitura"]'));await click(el('[aria-label="Aumentar tamanho do texto"]'));await button('Serifada');await button('Amplo');assert.equal(el('[data-simulation-runner]').style.getPropertyValue('--question-font-size'),'18px');await button('Restaurar padrão');assert.equal(el('[data-simulation-runner]').style.getPropertyValue('--question-font-size'),'16px');assert.equal(el('[value="B"][role=radio]').getAttribute('aria-checked'),'true');assert.equal(h.requests.filter(r=>r.init?.method).length,0);
});
test('Mock exams: literal content and images keep order, references and long reading',async()=>{
 await mountSimulation();assert.equal(el('.study-base .study-prose').textContent,literalBase);assert.equal(el('.sim-question-content > .study-prose').textContent,literalStatement);assert.deepEqual([...d.querySelectorAll('.sim-question img')].map(i=>i.getAttribute('src')),['/api/media/902','/api/media/901']);assert.deepEqual([...d.querySelectorAll('.sim-question button[aria-label] > img')].map(i=>i.getAttribute('src')),['/api/media/902','/api/media/901']);assert.equal(d.querySelector('script'),null);
 await mountSimulation({simulation:longSimulation});assert.equal(el('.study-base .study-prose').textContent,longSimulation.questions[0].baseTextContent);assert.equal(d.querySelectorAll('.answer-option').length,8);assert.equal(el('.sim-run-heading h1').textContent,longSimulation.title);
});
test('Mock exams: loading and unavailable are real states without correction',async()=>{
 const h=await mountSimulation({holdLoad:true});assert.match(el('[role=status]').textContent??'',/Carregando simulado/);await h.release('load');assert.ok(d.querySelector('.sim-question'));
 await mountSimulation({loadError:true});assert.match(text(),/Simulado indisponível/);assert.equal(d.querySelector('.sim-correction'),null);
 await mountSimulation({simulation:{...simulationFixture,questions:[],totalQuestions:0}});assert.match(text(),/Nenhuma questão foi salva/);
});
test('Mock exams: history preserves every field, link and the 20-record pagination',async()=>{
 const h=await mountSimulation({view:'history'});assert.equal(d.querySelectorAll('tbody tr').length,20);assert.equal(d.querySelectorAll('thead th').length,9);assert.equal(el('tbody tr td:nth-child(7)').textContent,'37,125%');assert.equal(el('tbody tr:nth-child(2) td:nth-child(6)').textContent,'—');assert.equal(el('tbody tr:nth-child(2) td:nth-child(5)').textContent,'Em curso');assert.ok(d.querySelector('a[href="/mock-exams/71"]'));await button('Próxima');assert.match(text(),/Página 2/);assert.equal(d.querySelectorAll('tbody tr').length,3);assert.ok(h.requests.some(r=>r.url==='/api/simulations?limit=21&offset=20'));await button('Anterior');assert.match(text(),/Página 1/);
});
test('Mock exams: deleting history requires impact and confirmation, and canceling does not remove',async()=>{
 const h=await mountSimulation({view:'history'});await click(el('tbody tr [aria-label^="Excluir simulado"]'));assert.ok(h.requests.some(r=>r.url==='/api/simulations/71?impact=1'));assert.match(el('[role=alertdialog]').textContent??'',/questões originais continuarão/);await button('Cancelar');assert.equal(h.requests.some(r=>r.init?.method==='DELETE'),false);await click(el('tbody tr [aria-label^="Excluir simulado"]'));await button('Excluir permanentemente');assert.equal(h.requests.filter(r=>r.init?.method==='DELETE').length,1);assert.equal(h.requests.find(r=>r.init?.method==='DELETE')!.url,'/api/simulations/71?permanent=1');assert.equal(d.querySelector('a[href="/mock-exams/71"]'),null);assert.equal(d.querySelector('[role=alertdialog]'),null);assert.match(h.notices.join(),/questões originais foram preservadas/);
});
test('Mock exams: empty history, failure and loading do not invent metrics',async()=>{
 await mountSimulation({view:'history',empty:true});assert.match(text(),/Nenhum simulado salvo/);assert.ok(d.querySelector('a[href="/mock-exams"]'));assert.equal(d.querySelector('table'),null);
 await mountSimulation({view:'history',loadError:true});assert.match(el('[role=alert]').textContent??'',/Histórico local indisponível/);assert.equal(d.querySelector('table'),null);
 const h=await mountSimulation({view:'history',holdLoad:true});assert.match(el('[role=status]').textContent??'',/Carregando histórico/);await h.release('load');assert.ok(d.querySelector('table'));
});

test('Mock exams: the Radix keyboard keeps the selection, and the map offers named targets without global shortcuts',async()=>{
 const h=await mountSimulation();const first=el('[aria-label="Alternativas do simulado"] [value="A"]');await act(async()=>{first.focus();});await key(first,'ArrowDown');await settle(()=>el('[value="B"][role=radio]').getAttribute('aria-checked')==='true');assert.equal(el('[value="B"][role=radio]').getAttribute('aria-checked'),'true');assert.equal(actions(h,'answer').length,0);
 const next=el('.sim-map-item:nth-child(2)');next.focus();assert.ok(d.activeElement===next);assert.equal(next.getAttribute('aria-label'),'Ir para questão 2, não respondida');await click(next);assert.equal(next.getAttribute('aria-current'),'step');assert.match(text(),/Questão 2 de 2/);
});
test('Mock exams: an insufficient block uses the existing reduction without losing taxonomy',async()=>{
 const h=await mountSimulation({view:'builder',insufficient:true});await check('Personalizada por blocos');await select('Disciplina do simulado','Língua Portuguesa');await button('Criar simulado');await button('Reduzir blocos para disponíveis');assert.equal(el<HTMLInputElement>('[aria-label="Quantidade"]').value,'3');await button('Criar simulado');assert.deepEqual(posts(h)[1].body?.allocations,[{disciplineId:1,topicId:null,subtopicId:null,quantity:3}]);
});
test('Mock exams: a map with one hundred questions preserves sequence and IDs',async()=>{
 const s={...simulationFixture,totalQuestions:100,questions:Array.from({length:100},(_,i)=>({...simulationFixture.questions[i%2],position:i,simulationQuestionId:800+i}))};const h=await mountSimulation({simulation:s});assert.equal(d.querySelectorAll('.sim-map-item').length,100);await click(el('.sim-map-item:last-child'));assert.match(text(),/Questão 100 de 100/);await answer('A');await button('Salvar resposta');assert.equal(actions(h,'answer')[0].body?.simulationQuestionId,899);assert.equal(actions(h,'answer')[0].body?.position,99);
});
test('Mock exams: empty configuration and catalog failure keep the existing state and message',async()=>{
 const h=await mountSimulation({view:'builder',empty:true,metaError:true});assert.match(text(),/Nenhum simulado criado/);assert.match(h.notices.join(),/Não foi possível carregar a configuração/);assert.equal(posts(h).length,0);
});
