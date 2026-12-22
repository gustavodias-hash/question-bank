// Demo mode content in Brazilian Portuguese: 15 questions, 2 passages, the
// fictional institutions of their exams and the localized names of the subjects.
// Each question mirrors the English one in lib/demo/dataset.ts (201 ↔ 101, 202 ↔ 102...):
// same numbers, same options in the same order and same answer key, written for a
// Brazilian reader. tests/demo-pt-br.test.ts compares both.
// No "@/" alias: Node loads this module directly in the tests.

import type { DemoBaseText, DemoCatalogEntity, DemoQuestionSeed } from "./dataset.ts";

/** Names of the shared subjects, topics, subtopics and difficulties, by id. */
export const DEMO_NAMES_PT_BR: Readonly<Record<number, string>> = {
  1: "Algoritmos e Estruturas de Dados",
  2: "Cálculo",
  3: "Matemática Discreta",
  4: "Física",
  11: "Análise de Algoritmos",
  12: "Algoritmos em Grafos",
  13: "Busca",
  21: "Limites",
  22: "Integrais",
  23: "Aplicações da Derivada",
  31: "Combinatória",
  32: "Teoria dos Números",
  33: "Teoria dos Grafos",
  34: "Lógica Matemática",
  41: "Mecânica Clássica",
  42: "Termodinâmica",
  43: "Eletromagnetismo",
  111: "Recorrências e Teorema Mestre",
  112: "Análise Amortizada",
  121: "Caminhos Mínimos de Origem Única",
  122: "Ordenação Topológica",
  131: "Busca Binária",
  211: "Formas Indeterminadas",
  221: "Teorema Fundamental do Cálculo",
  222: "Integrais Impróprias",
  231: "Otimização",
  311: "Inclusão-Exclusão",
  321: "Aritmética Modular",
  331: "Sequências de Graus",
  341: "Quantificadores e Negação",
  411: "Dinâmica no Plano Inclinado",
  421: "Calor e Energia Interna",
  431: "Circuitos RC",
  2401: "Fácil",
  2402: "Média",
  2403: "Difícil",
};

// Fictional institutions and exams: sample metadata, not real organizations.
export const DEMO_CATALOG_PT_BR: readonly DemoCatalogEntity[] = [
  { id: 2003, kind: "board", name: "Banca Examinadora Ponte do Norte", sortOrder: 2 },
  { id: 2004, kind: "board", name: "Conselho Meridiano de Avaliação em Exatas", sortOrder: 3 },
  { id: 2104, kind: "organization", name: "Instituto Tecnológico Serra Prateada", sortOrder: 3 },
  { id: 2105, kind: "organization", name: "Universidade Lagoa Serena", sortOrder: 4 },
  { id: 2106, kind: "organization", name: "Escola Politécnica Três Faróis", sortOrder: 5 },
  { id: 2204, kind: "contest", name: "Vestibular de Exatas", sortOrder: 3 },
  { id: 2205, kind: "contest", name: "Prova de Nivelamento em Computação", sortOrder: 4 },
  { id: 2206, kind: "contest", name: "Exame de Qualificação do Primeiro Ano", sortOrder: 5 },
  { id: 2304, kind: "role", name: "Candidato a Ciência da Computação", sortOrder: 3 },
  { id: 2305, kind: "role", name: "Candidato a Engenharia", sortOrder: 4 },
  { id: 2306, kind: "role", name: "Candidato a Matemática", sortOrder: 5 },
];

export const DEMO_SIMULATION_TITLE_PT_BR = "Simulado misto de exatas: prova 1";
export const DEMO_SOURCE_NAME_PT_BR = "Questões originais de exemplo (dados de prova fictícios)";

export const DEMO_BASE_TEXTS_PT_BR: readonly DemoBaseText[] = [
  {
    id: 3,
    createdDaysAgo: 30,
    title: "Grafo orientado ponderado G",
    content: `As questões 203 e 204 se referem ao grafo orientado ponderado G = (V, E) da figura, com conjunto de vértices V = {S, A, B, C, T} e vértice de origem S. As arestas e seus pesos são:

    S → A : 2        S → B : 5        B → A : −4
    A → C : 4        C → T : 1        B → T : 9

G não tem ciclo orientado, e B → A é a única aresta de peso negativo. Em todo o texto, dist(v) é a distância real do caminho mínimo de S até v, ou seja, o menor peso total entre todos os caminhos orientados de S a v.`,
  },
  {
    id: 4,
    createdDaysAgo: 24,
    title: "Bloco que desliza em uma rampa com atrito",
    content: `Um bloco de alumínio de 2,0 kg é solto do repouso no alto de uma rampa reta, inclinada de θ = 30° em relação à horizontal. Ele desliza 5,0 m ao longo da rampa até a base (veja a figura). O coeficiente de atrito cinético entre o bloco e a rampa é μ = 0,20, e a rampa permanece fixa.

Use g = 9,8 m/s², sen 30° = 0,500 e cos 30° = 0,866. O calor específico do alumínio é c = 900 J/(kg·K). Despreze a resistência do ar e trate o bloco como partícula na análise do movimento.`,
  },
];

const EASY = 2401, MEDIUM = 2402, HARD = 2403;

export const DEMO_QUESTION_SEEDS_PT_BR: readonly DemoQuestionSeed[] = [
  {
    id: 201, disciplineId: 1, topicId: 11, subtopicId: 111, boardId: 2003, organizationId: 2104, contestId: 2205, roleId: 2304, difficultyId: MEDIUM, year: 2025, originalNumber: "14", createdDaysAgo: 34,
    statement: "Seja T(n) = 2·T(n/2) + n·log₂ n para n > 1, em que n é potência de 2, e T(1) = 1. Qual das alternativas apresenta o limite assintótico mais justo para T(n)?",
    options: [["A", "Θ(n)"], ["B", "Θ(n log n)"], ["C", "Θ(n log log n)"], ["D", "Θ(n log² n)"], ["E", "Θ(n²)"]],
    answerKey: "D",
    comment: `Gabarito: D.

Aqui a = 2 e b = 2, logo n^(log_b a) = n^1 = n, enquanto o termo de custo é f(n) = n·log n = Θ(n^(log_b a) · log^k n), com k = 1.

1. O Caso 1 exige f(n) = O(n^(1−ε)) para algum ε > 0. Não se aplica, porque f(n) cresce mais rápido que n.
2. O Caso 3 exige f(n) = Ω(n^(1+ε)) para algum ε > 0. Também não se aplica: n·log n / n = log n cresce mais devagar que qualquer potência n^ε, então f(n) supera n só por um fator logarítmico, e não polinomial.
3. O Caso 2 estendido trata de f(n) = Θ(n^(log_b a) · log^k n) com k ≥ 0 e fornece T(n) = Θ(n^(log_b a) · log^(k+1) n) = Θ(n log² n).

Conferência pela árvore de recursão: o nível i tem 2^i subproblemas de tamanho n/2^i, com custo total 2^i · (n/2^i) · log₂(n/2^i) = n·(log₂ n − i). Somando os níveis i = 0, …, log₂ n − 1, obtemos n · (log₂ n)(log₂ n + 1)/2 = Θ(n log² n).

Por que as outras alternativas estão erradas:
• A (Θ(n)) aplica o Caso 1, que exigiria f(n) polinomialmente menor que n.
• B (Θ(n log n)) aplica o Caso 3 e conclui T(n) = Θ(f(n)), mas n·log n não é polinomialmente maior que n. A árvore de recursão mostra a diferença: cada um dos primeiros (log₂ n)/2 níveis, sozinho, já custa pelo menos (n·log₂ n)/2.
• C (Θ(n log log n)) é a solução para f(n) = n / log n, caso em que os custos por nível n/(log n − i) formam uma soma harmônica.
• E (Θ(n²)) exigiria a = 4 subproblemas (n^(log₂ 4) = n²); confunde o número de subproblemas com o tamanho deles.`,
  },
  {
    id: 202, disciplineId: 1, topicId: 13, subtopicId: 131, boardId: 2003, organizationId: 2104, contestId: 2205, roleId: 2304, difficultyId: MEDIUM, year: 2024, originalNumber: "9", createdDaysAgo: 33,
    statement: `Considere o procedimento a seguir, em que A[0..n−1] é um vetor de inteiros em ordem não decrescente, n ≥ 0 e x é um inteiro.

    função buscar(A, n, x):
        ini ← 0
        fim ← n
        enquanto ini < fim:
            meio ← ini + ⌊(fim − ini) / 2⌋
            se A[meio] < x:
                ini ← meio + 1
            senão:
                fim ← meio
        retorne ini

Qual afirmação sobre esse procedimento está correta?`,
    options: [
      ["A", "Ele devolve o índice do último elemento de A estritamente menor que x."],
      ["B", "Trocar a condição do laço por ini ≤ fim mantém o procedimento correto para qualquer entrada."],
      ["C", "Ao terminar, ini = fim, e ini é o menor índice i com A[i] ≥ x, ou n se esse índice não existir."],
      ["D", "Trocar fim ← meio por fim ← meio − 1 mantém o procedimento correto e economiza uma iteração."],
      ["E", "O laço pode não terminar quando x não aparece em A."],
    ],
    answerKey: "C",
    comment: `Gabarito: C.

O procedimento mantém o invariante
  (I1) A[i] < x para todo índice i < ini, e
  (I2) A[i] ≥ x para todo índice i ≥ fim (com i < n).
No início, ini = 0 e fim = n, então as duas afirmações valem por vacuidade. Dentro do laço, ini ≤ meio ≤ fim − 1, porque 0 ≤ ⌊(fim − ini)/2⌋ ≤ fim − ini − 1 sempre que fim − ini ≥ 1. Se A[meio] < x, a ordenação garante que todo índice até meio guarda um valor menor que x, e ini ← meio + 1 preserva (I1). Caso contrário, A[meio] ≥ x, todo índice a partir de meio guarda um valor de pelo menos x, e fim ← meio preserva (I2).

Término: a cada iteração, ou ini aumenta (meio + 1 > ini) ou fim diminui (meio < fim), então a quantidade não negativa fim − ini diminui estritamente. Quando o laço para, ini = fim e, por (I1) e (I2), esse é exatamente o primeiro índice cujo valor é pelo menos x, ou n se todos os elementos forem menores que x. É a clássica busca do limite inferior ("lower bound"), que roda em tempo O(log n).

Por que as outras alternativas estão erradas:
• A descreve o índice ini − 1, e não o valor devolvido.
• B: com ini = fim = n, o teste lê A[n], fora dos limites do vetor. Com ini = fim < n e A[ini] ≥ x, a atribuição fim ← meio = ini não altera o intervalo, e o laço nunca termina.
• D: o ramo "senão" só garante que A[meio] ≥ x, então o próprio meio pode ser a resposta. Fazer fim ← meio − 1 descarta esse índice e quebra (I2). Por exemplo, A = [5] com x = 5 devolve 0 por acaso, mas A = [1, 5] com x = 5 devolve 0 em vez de 1.
• E: fim − ini diminui estritamente em cada iteração, com ou sem x em A, então o laço sempre termina.`,
  },
  {
    id: 203, disciplineId: 1, topicId: 12, subtopicId: 121, baseTextId: 3, boardId: 2004, organizationId: 2105, contestId: 2204, roleId: 2304, difficultyId: HARD, year: 2026, originalNumber: "31", createdDaysAgo: 30,
    statement: "O algoritmo de Dijkstra é executado em G a partir de S, na implementação usual, que fecha definitivamente um vértice quando ele sai da fila de prioridade mínima e nunca mais atualiza um vértice fechado. Qual alternativa apresenta a distância que o algoritmo informa para T e o valor real dist(T)?",
    options: [
      ["A", "Informa 6, que está correto, porque G não tem ciclo de peso negativo."],
      ["B", "Informa 14, enquanto dist(T) = 6."],
      ["C", "Informa 7, que está correto, porque a aresta negativa não faz parte de nenhum caminho mínimo."],
      ["D", "Informa 7, enquanto dist(T) = 6."],
      ["E", "O algoritmo nunca termina, por causa da aresta negativa B → A."],
    ],
    answerKey: "D",
    comment: `Gabarito: D.

Execução do algoritmo de Dijkstra a partir de S (cada linha mostra o vértice retirado da fila e as distâncias provisórias que resultam):
1. Sai S (0): A = 2, B = 5.
2. Sai A (2), agora definitivo: C = 2 + 4 = 6.
3. Sai B (5): a aresta B → A daria 5 + (−4) = 1 < 2, mas A já está fechado, então a melhora nunca se propaga. B → T dá T = 5 + 9 = 14.
4. Sai C (6): T = min(14, 6 + 1) = 7.
5. Sai T (7).
Não há empates, então a execução é única. A distância informada é 7.

Distâncias reais: o caminho S → B → A → C → T tem peso 5 − 4 + 4 + 1 = 6. Os outros caminhos até T são S → A → C → T (peso 7) e S → B → T (peso 14), logo dist(T) = 6. Da mesma forma, dist(A) = 1 e dist(C) = 5, enquanto Dijkstra mantém A = 2 e C = 6.

A prova de correção do algoritmo de Dijkstra depende desta propriedade: depois que a menor distância provisória sai da fila, nenhum caminho posterior pode melhorá-la, porque prolongar um caminho nunca diminui o seu peso. Uma aresta negativa quebra essa monotonicidade, mesmo sem nenhum ciclo negativo.

Por que as outras alternativas estão erradas:
• A: não ter ciclo negativo garante que os caminhos mínimos estão bem definidos (Bellman-Ford os encontra), e não que o algoritmo de Dijkstra os encontre.
• B: 14 é só o valor provisório de T depois de processar B; C ainda o reduz para 7.
• C: o único caminho mínimo, S → B → A → C → T, usa justamente a aresta negativa.
• E: cada vértice sai da fila exatamente uma vez, então o algoritmo sempre termina, depois de |V| retiradas; aqui ele erra, mas não fica em laço infinito.`,
  },
  {
    id: 204, disciplineId: 1, topicId: 12, subtopicId: 122, baseTextId: 3, boardId: 2004, organizationId: 2105, contestId: 2204, roleId: 2304, difficultyId: MEDIUM, year: 2026, originalNumber: "32", createdDaysAgo: 30,
    statement: "Como G é acíclico, os caminhos mínimos a partir de S podem ser calculados relaxando as arestas que saem de cada vértice em ordem topológica, o que funciona mesmo com pesos negativos. Qual alternativa apresenta uma ordem topológica válida de G e o valor de dist(T) que ela produz?",
    options: [
      ["A", "S, A, B, C, T; dist(T) = 6"],
      ["B", "S, B, A, C, T; dist(T) = 7"],
      ["C", "S, A, C, B, T; dist(T) = 7"],
      ["D", "Não existe ordem topológica, porque G tem uma aresta de peso negativo."],
      ["E", "S, B, A, C, T; dist(T) = 6"],
    ],
    answerKey: "E",
    comment: `Gabarito: E.

Ordem topológica. As arestas exigem S antes de A e B, B antes de A (aresta B → A), A antes de C, e C e B antes de T. Portanto, B vem antes de A, A antes de C e C antes de T, o que deixa uma única ordem válida: S, B, A, C, T.

Relaxamento nessa ordem (começando com dist(S) = 0 e todas as outras distâncias iguais a ∞):
• S: A = 2, B = 5.
• B: A = min(2, 5 − 4) = 1, T = 5 + 9 = 14.
• A: C = 1 + 4 = 5.
• C: T = min(14, 5 + 1) = 6.
• T: não tem arestas de saída.
Logo, dist(T) = 6. Cada vértice só é processado depois de todos os seus predecessores, então a sua distância já é definitiva quando as suas arestas são relaxadas. O método roda em tempo Θ(|V| + |E|) e aceita pesos negativos, porque o argumento depende de o grafo ser acíclico, e não do sinal das arestas.

Por que as outras alternativas estão erradas:
• A e C põem A antes de B, embora a aresta B → A exija B primeiro. C é também a ordem em que o algoritmo de Dijkstra retira os vértices da fila, que aqui não é uma ordem topológica.
• B usa a ordem certa, mas esquece que processar B reduz A de 2 para 1, então os valores seguintes de C e T saem com uma unidade a mais.
• D confunde peso negativo com ciclo. Existe ordem topológica exatamente quando o grafo orientado é acíclico, quaisquer que sejam os pesos.`,
  },
  {
    id: 205, disciplineId: 2, topicId: 21, subtopicId: 211, boardId: 2003, organizationId: 2106, contestId: 2206, roleId: 2306, difficultyId: EASY, year: 2023, originalNumber: "3", createdDaysAgo: 28,
    statement: "Calcule o limite\n\n    lim (x → 0) de (eˣ − 1 − x) / x².",
    options: [["A", "1"], ["B", "0"], ["C", "1/2"], ["D", "+∞"], ["E", "O limite não existe, porque a expressão assume a forma 0/0 em x = 0."]],
    answerKey: "C",
    comment: `Gabarito: C.

Método 1 (série de Taylor). eˣ = 1 + x + x²/2 + x³/6 + O(x⁴), logo eˣ − 1 − x = x²/2 + x³/6 + O(x⁴). Dividindo por x², obtemos 1/2 + x/6 + O(x²), que tende a 1/2.

Método 2 (regra de L'Hôpital, aplicada duas vezes). O quociente tem a forma 0/0, então é igual a lim (eˣ − 1)/(2x), que também tem a forma 0/0, e portanto é igual a lim eˣ/2 = 1/2. Cada aplicação é válida porque numerador e denominador são deriváveis perto de 0 e tendem a 0.

Por que as outras alternativas estão erradas:
• A (1): derivar o numerador duas vezes e o denominador x² só uma, ou esquecer o fator 2 em d/dx (x²) = 2x, leva a e⁰/1 = 1.
• B (0): truncar em eˣ ≈ 1 + x anula o numerador; o primeiro termo que sobra, x²/2, tem a mesma ordem do denominador e decide o limite.
• D (+∞): tratar o numerador como se fosse da ordem de x, ou seja, eˣ − 1 − x ≈ x, faria o quociente crescer sem limite.
• E: 0/0 é uma forma indeterminada, e não uma prova de que o limite não existe. É exatamente a situação em que se usa a regra de L'Hôpital ou a expansão em série.`,
  },
  {
    id: 206, disciplineId: 2, topicId: 22, subtopicId: 221, boardId: 2004, organizationId: 2105, contestId: 2204, roleId: 2305, difficultyId: MEDIUM, year: 2025, originalNumber: "18", createdDaysAgo: 27,
    statement: "Seja\n\n    F(x) = ∫ de 1 a x² de √(1 + t³) dt.\n\nQual é o valor de F′(2)?",
    options: [["A", "4√65"], ["B", "√65"], ["C", "12"], ["D", "3"], ["E", "4√65 − √2"]],
    answerKey: "A",
    comment: `Gabarito: A.

Seja G(u) = ∫ de 1 a u de √(1 + t³) dt. O integrando é contínuo, então, pelo Teorema Fundamental do Cálculo, G′(u) = √(1 + u³). Como F(x) = G(x²), a regra da cadeia dá
  F′(x) = G′(x²) · (x²)′ = √(1 + (x²)³) · 2x = 2x·√(1 + x⁶).
Em x = 2: F′(2) = 4·√(1 + 64) = 4√65 ≈ 32,25.

Por que as outras alternativas estão erradas:
• B (√65) calcula o integrando no limite superior, mas esquece o fator 2x = 4 da regra da cadeia.
• C (12) e D (3) calculam o integrando em x, e não em x²: √(1 + 2³) = 3, e 2x·3 = 12 quando o fator 2x é mantido.
• E subtrai o integrando no limite inferior, √(1 + 1³) = √2. O limite inferior é a constante 1, então não contribui para a derivada.`,
  },
  {
    id: 207, disciplineId: 2, topicId: 22, subtopicId: 222, boardId: 2003, organizationId: 2106, contestId: 2206, roleId: 2306, difficultyId: EASY, year: 2024, originalNumber: "11", createdDaysAgo: 26,
    statement: "A figura mostra os gráficos de y = 1/x e y = 1/x² para x > 0, com a região sob y = 1/x² para x ≥ 1 sombreada. Para uma constante real p, considere a integral imprópria\n\n    I(p) = ∫ de 1 a ∞ de x^(−p) dx.\n\nQual afirmação está correta?",
    options: [
      ["A", "I(p) converge para todo p > 0, porque x^(−p) → 0 quando x → ∞."],
      ["B", "I(p) converge se e somente se p > 1, e I(2) = 1."],
      ["C", "I(p) converge se e somente se p ≥ 1, e I(2) = 1."],
      ["D", "I(p) converge se e somente se p < 1."],
      ["E", "I(p) converge se e somente se p > 1, e I(2) = 1/3."],
    ],
    answerKey: "B",
    comment: `Gabarito: B.

Para p ≠ 1: ∫ de 1 a R de x^(−p) dx = (R^(1−p) − 1)/(1 − p). Quando R → ∞, R^(1−p) → 0 se p > 1 e R^(1−p) → ∞ se p < 1.
Para p = 1: ∫ de 1 a R de dx/x = ln R → ∞.
Portanto, I(p) converge exatamente quando p > 1, e nesse caso I(p) = 1/(p − 1). Em particular, I(2) = [−1/x] de 1 a ∞ = 0 − (−1) = 1, a área finita da região sombreada, embora a região seja ilimitada.

A figura ilustra a comparação: as duas curvas passam por (1, 1), mas, para x > 1, o gráfico de 1/x² fica abaixo do de 1/x e decai rápido o bastante para delimitar uma área finita, enquanto a área sob 1/x cresce como ln R, sem limite.

Por que as outras alternativas estão erradas:
• A: o integrando tender a zero é necessário, mas não suficiente; 1/x → 0, e mesmo assim a integral diverge.
• C inclui p = 1, o caso limítrofe, em que a integral diverge logaritmicamente.
• D inverte a condição. A convergência para p < 1 vale para ∫ de 0 a 1 de x^(−p) dx, em que a dificuldade está perto de 0, e não perto de ∞.
• E tem a condição certa, mas a primitiva errada: diminui o expoente (x^(−3)/(−3)), que é o que a derivação faz, em vez de aumentá-lo para x^(−1)/(−1).`,
  },
  {
    id: 208, disciplineId: 2, topicId: 23, subtopicId: 231, boardId: 2004, organizationId: 2104, contestId: 2204, roleId: 2305, difficultyId: MEDIUM, year: 2023, originalNumber: "22", createdDaysAgo: 25,
    statement: "Uma caixa sem tampa é feita com uma folha quadrada de papelão de 12 cm de lado: recortam-se quadrados iguais de lado x cm nos quatro cantos e dobram-se as abas para cima. Qual valor de x maximiza o volume da caixa, e qual é o volume máximo?",
    options: [
      ["A", "x = 3 cm; V = 108 cm³"],
      ["B", "x = 6 cm; V = 0 cm³"],
      ["C", "x = 2 cm; V = 200 cm³"],
      ["D", "x = 2 cm; V = 128 cm³"],
      ["E", "Não há máximo, porque o domínio 0 < x < 6 é um intervalo aberto."],
    ],
    answerKey: "D",
    comment: `Gabarito: D.

A base é um quadrado de lado 12 − 2x e a altura é x, logo V(x) = x(12 − 2x)² para 0 < x < 6.
V′(x) = (12 − 2x)² + x · 2(12 − 2x) · (−2) = (12 − 2x)(12 − 2x − 4x) = (12 − 2x)(12 − 6x).
O único ponto crítico dentro do domínio é x = 2 (x = 6 é a extremidade, em que a caixa deixa de existir). V′ > 0 em (0, 2) e V′ < 0 em (2, 6), então V atinge o máximo em x = 2, com V(2) = 2 · 8² = 128 cm³.
Conferência pela segunda derivada: V″(x) = 24x − 96 (a partir de V(x) = 4x³ − 48x² + 144x), e V″(2) = −48 < 0.

Por que as outras alternativas estão erradas:
• A: esquecer o fator (−2) da regra da cadeia ao derivar (12 − 2x)² dá V′ = (12 − 2x)(12 − 4x) e o falso ponto crítico x = 3, em que V(3) = 3 · 6² = 108 cm³.
• B: x = 6 é a outra raiz de V′, mas é a extremidade em que V = 0, o mínimo.
• C toma o lado da base como 12 − x em vez de 12 − 2x (sai um quadrado de cada ponta do lado), o que dá 2 · 10² = 200 cm³.
• E: uma função contínua em um intervalo aberto pode ter máximo no interior; aqui V é positiva dentro do intervalo e tende a 0 nas duas extremidades, então o máximo é atingido.`,
  },
  {
    id: 209, disciplineId: 3, topicId: 31, subtopicId: 311, boardId: 2003, organizationId: 2105, contestId: 2206, roleId: 2306, difficultyId: MEDIUM, year: 2025, originalNumber: "6", createdDaysAgo: 22,
    statement: "Quantos inteiros n, com 1 ≤ n ≤ 1000, não são divisíveis por 2, nem por 3, nem por 5?",
    options: [["A", "734"], ["B", "264"], ["C", "266"], ["D", "267"], ["E", "299"]],
    answerKey: "C",
    comment: `Gabarito: C.

Sejam A₂, A₃ e A₅ os conjuntos dos múltiplos de 2, 3 e 5 em {1, …, 1000}. Como ⌊1000/d⌋ conta os múltiplos de d:
|A₂| = 500, |A₃| = 333, |A₅| = 200,
|A₂ ∩ A₃| = ⌊1000/6⌋ = 166, |A₂ ∩ A₅| = ⌊1000/10⌋ = 100, |A₃ ∩ A₅| = ⌊1000/15⌋ = 66,
|A₂ ∩ A₃ ∩ A₅| = ⌊1000/30⌋ = 33.
Pelo princípio da inclusão-exclusão, |A₂ ∪ A₃ ∪ A₅| = (500 + 333 + 200) − (166 + 100 + 66) + 33 = 1033 − 332 + 33 = 734.
Os inteiros que não são divisíveis por nenhum deles são 1000 − 734 = 266.

Conferência: φ(30) = 8 restos módulo 30 são coprimos com 30, então 1–990 (33 blocos completos de 30) contribui com 33 · 8 = 264 e, em 991–1000, só 991 e 997 são coprimos com 30, o que dá 264 + 2 = 266.

Por que as outras alternativas estão erradas:
• A (734) conta o complemento: os inteiros divisíveis por pelo menos um dos três.
• B (264) conta só os 33 blocos completos de 30 e ignora o bloco parcial 991–1000.
• D (267) arredonda a estimativa por densidade 1000 · (1/2)(2/3)(4/5) = 266,67, mas os arredondamentos para baixo fazem a contagem exata ser diferente da estimativa.
• E (299) deixa de fora a interseção tripla: 1000 − (1033 − 332) = 299.`,
  },
  {
    id: 210, disciplineId: 3, topicId: 32, subtopicId: 321, boardId: 2003, organizationId: 2104, contestId: 2205, roleId: 2304, difficultyId: EASY, year: 2026, originalNumber: "5", createdDaysAgo: 21,
    statement: "Qual é o resto da divisão de 3¹⁰⁰ por 7?",
    options: [["A", "4"], ["B", "1"], ["C", "2"], ["D", "6"], ["E", "3"]],
    answerKey: "A",
    comment: `Gabarito: A.

Como 7 é primo e mdc(3, 7) = 1, o pequeno teorema de Fermat dá 3⁶ ≡ 1 (mod 7). Escrevendo 100 = 6 · 16 + 4, temos
3¹⁰⁰ = (3⁶)¹⁶ · 3⁴ ≡ 1¹⁶ · 81 ≡ 81 − 77 = 4 (mod 7).
Conferência direta do ciclo das potências de 3 módulo 7: 3, 2, 6, 4, 5, 1, que se repete com período 6; a posição 100 ≡ 4 (mod 6) dá 4.
Outro caminho: 3³ = 27 ≡ −1 (mod 7), logo 3¹⁰⁰ = (3³)³³ · 3 ≡ (−1)³³ · 3 = −3 ≡ 4 (mod 7).

Por que as outras alternativas estão erradas:
• B (1) supõe que toda potência grande de um elemento invertível é 1, mas isso só vale quando 6 divide o expoente.
• C (2) reduz o expoente módulo 7 em vez de módulo 6 = 7 − 1: 100 ≡ 2 (mod 7) e 3² = 9 ≡ 2.
• D (6) usa 3³ ≡ −1 e 100 = 3 · 33 + 1, mas esquece o fator 3 que sobra e responde (−1)³³ ≡ 6.
• E (3) aplica a forma a^p ≡ a (mod p) como se ela valesse para qualquer expoente.`,
  },
  {
    id: 211, disciplineId: 3, topicId: 33, subtopicId: 331, boardId: 2004, organizationId: 2106, contestId: 2206, roleId: 2304, difficultyId: HARD, year: 2024, originalNumber: "27", createdDaysAgo: 20,
    status: "Em revisão",
    notes: "Em revisão por pares: um segundo revisor está conferindo se a alternativa C deve citar explicitamente o grafo de um só vértice.",
    statement: "Qual das afirmações a seguir, sobre grafos simples, finitos e não orientados, é verdadeira?",
    options: [
      ["A", "Existe um grafo com 7 vértices em que todos os vértices têm grau 3."],
      ["B", "Toda árvore com n vértices tem exatamente n arestas."],
      ["C", "Todo grafo conexo em que todos os vértices têm grau par é uma árvore."],
      ["D", "O grafo completo K₅ é planar."],
      ["E", "Todo grafo com pelo menos 2 vértices tem dois vértices distintos de mesmo grau."],
    ],
    answerKey: "E",
    comment: `Gabarito: E.

Prova de E (princípio da casa dos pombos). Em um grafo simples com n ≥ 2 vértices, cada grau pertence a {0, 1, …, n − 1}, que tem n valores. Os graus 0 e n − 1 não podem ocorrer juntos: um vértice de grau n − 1 é adjacente a todos os outros, então nenhum vértice é isolado. Portanto, os n graus assumem no máximo n − 1 valores distintos, e dois vértices têm o mesmo grau.

Por que as outras afirmações são falsas:
• A: pelo lema do aperto de mãos, a soma dos graus é 2|E| e, portanto, par, mas 7 · 3 = 21 é ímpar.
• B: uma árvore com n vértices tem exatamente n − 1 arestas (ela é conexa e acíclica; retirar folhas sucessivamente mostra isso por indução).
• C: o triângulo K₃ é conexo e todo vértice tem grau 2, mas ele contém um ciclo. De fato, um grafo conexo com todos os graus pares e pelo menos uma aresta tem um circuito euleriano, então sempre contém um ciclo.
• D: um grafo planar simples com v ≥ 3 vértices tem no máximo 3v − 6 arestas. K₅ tem 10 arestas, enquanto 3 · 5 − 6 = 9, logo K₅ não é planar (o teorema de Kuratowski também o aponta como menor proibido).`,
  },
  {
    id: 212, disciplineId: 3, topicId: 34, subtopicId: 341, boardId: 2003, organizationId: 2105, contestId: 2205, roleId: 2306, difficultyId: MEDIUM, year: 2025, originalNumber: "19", createdDaysAgo: 18,
    statement: "Seja S a proposição\n\n    ∀x (P(x) → ∃y Q(x, y)),\n\nem que x e y percorrem o mesmo domínio não vazio. Qual fórmula é logicamente equivalente a ¬S?",
    options: [
      ["A", "∃x (P(x) → ∀y ¬Q(x, y))"],
      ["B", "∃x (P(x) ∧ ∀y ¬Q(x, y))"],
      ["C", "∀x (¬P(x) → ∀y ¬Q(x, y))"],
      ["D", "∃x (¬P(x) ∧ ∃y Q(x, y))"],
      ["E", "∀y ∃x (P(x) ∧ ¬Q(x, y))"],
    ],
    answerKey: "B",
    comment: `Gabarito: B.

Leve a negação para dentro, um passo de cada vez:
¬∀x (P(x) → ∃y Q(x, y))
≡ ∃x ¬(P(x) → ∃y Q(x, y))      (¬∀ vira ∃¬)
≡ ∃x (P(x) ∧ ¬∃y Q(x, y))      (¬(p → q) ≡ p ∧ ¬q)
≡ ∃x (P(x) ∧ ∀y ¬Q(x, y))      (¬∃ vira ∀¬)
Em palavras: S é falsa exatamente quando algum x satisfaz P, mas não tem nenhum y correspondente.

Por que as outras alternativas estão erradas:
• A mantém a implicação. Como p → q ≡ ¬p ∨ q, a fórmula A já é verdadeira sempre que algum x não satisfaz P, o que não refuta S.
• C nega o antecedente e mantém o quantificador universal; nem chega a ser uma negação de S.
• D descreve um x para o qual a implicação de S vale por vacuidade (P(x) é falsa). Um x assim pode existir com S verdadeira, então D não pode ser equivalente a ¬S.
• E troca a ordem dos quantificadores: permite que a testemunha x dependa de y. Contraexemplo: domínio {1, 2}, P sempre verdadeira, Q(1, 1) e Q(2, 2) verdadeiras, Q(1, 2) e Q(2, 1) falsas. Então S é verdadeira (cada x tem um y correspondente), logo ¬S é falsa, mas E é verdadeira (para y = 1, tome x = 2; para y = 2, tome x = 1).`,
  },
  {
    id: 213, disciplineId: 4, topicId: 41, subtopicId: 411, baseTextId: 4, boardId: 2004, organizationId: 2104, contestId: 2204, roleId: 2305, difficultyId: MEDIUM, year: 2026, originalNumber: "36", createdDaysAgo: 16,
    statement: "Com base no texto, qual é a velocidade do bloco ao chegar à base da rampa?",
    options: [["A", "9,9 m/s"], ["B", "8,7 m/s"], ["C", "7,0 m/s"], ["D", "5,4 m/s"], ["E", "5,7 m/s"]],
    answerKey: "E",
    comment: `Gabarito: E.

Forças ao longo da rampa (sentido positivo para baixo):
• componente do peso: m·g·sen θ;
• atrito cinético, contrário ao movimento: F_at = μ·N = μ·m·g·cos θ, porque a força normal equilibra a componente do peso perpendicular à rampa, N = m·g·cos θ.
A segunda lei de Newton dá a = g(sen θ − μ·cos θ) = 9,8 · (0,500 − 0,20 · 0,866) = 9,8 · 0,3268 ≈ 3,20 m/s². A massa se cancela.
Partindo do repouso e percorrendo d = 5,0 m: v² = 2·a·d = 2 · 3,203 · 5,0 ≈ 32,0 m²/s², logo v ≈ 5,66 m/s, que arredondamos para 5,7 m/s.

Conferência pela energia: o bloco desce h = d·sen θ = 2,5 m e perde m·g·h = 2,0 · 9,8 · 2,5 = 49,0 J de energia potencial. O atrito dissipa μ·m·g·cos θ · d = 0,20 · 2,0 · 9,8 · 0,866 · 5,0 ≈ 16,97 J, e sobram ½·m·v² ≈ 32,0 J de energia cinética, de acordo com v ≈ 5,66 m/s.

Por que as outras alternativas estão erradas:
• A (9,9 m/s) usa os 5,0 m da rampa como se fossem a altura da queda: √(2 · 9,8 · 5,0) ≈ 9,9.
• B (8,7 m/s) troca seno por cosseno: a = 9,8 · (0,866 − 0,20 · 0,500) ≈ 7,51 m/s², o que dá v ≈ 8,66 m/s.
• C (7,0 m/s) ignora o atrito: v = √(2 · g · h) = √49 = 7,0.
• D (5,4 m/s) toma a força normal como m·g em vez de m·g·cos θ: a = 9,8 · (0,500 − 0,20) = 2,94 m/s², o que dá v ≈ 5,42 m/s.`,
  },
  {
    id: 214, disciplineId: 4, topicId: 42, subtopicId: 421, baseTextId: 4, boardId: 2004, organizationId: 2104, contestId: 2204, roleId: 2305, difficultyId: HARD, year: 2026, originalNumber: "37", createdDaysAgo: 16,
    classificationReviewRequired: true,
    statement: "Suponha que todo o trabalho realizado pelo atrito cinético durante a descida se converta em energia interna apenas do bloco, cuja temperatura permanece uniforme. De quanto, aproximadamente, a temperatura do bloco aumenta?",
    options: [["A", "0 K"], ["B", "9,4 × 10⁻³ K"], ["C", "1,1 × 10⁻² K"], ["D", "1,9 × 10⁻² K"], ["E", "2,7 × 10⁻² K"]],
    answerKey: "B",
    comment: `Gabarito: B.

Energia dissipada pelo atrito: W = F_at·d = μ·m·g·cos θ·d = 0,20 · 2,0 · 9,8 · 0,866 · 5,0 ≈ 16,97 J.
Se toda ela aquece o bloco: W = m·c·ΔT, logo ΔT = W / (m·c) = 16,97 / (2,0 · 900) ≈ 9,43 × 10⁻³ K, cerca de 9,4 × 10⁻³ K.
O aumento é minúsculo porque o alumínio tem calor específico alto e só cerca de 17 J são dissipados. O resultado também combina com a mecânica: dos 49,0 J de energia potencial liberados, cerca de 32,0 J viram energia cinética e cerca de 17,0 J são dissipados.

Por que as outras alternativas estão erradas:
• A (0 K) parte de que "a força normal não realiza trabalho", o que é verdade, mas não vem ao caso: o atrito atua na direção do deslocamento e realiza trabalho negativo sobre o bloco.
• C (1,1 × 10⁻² K) usa N = m·g em vez de m·g·cos θ: 0,20 · 2,0 · 9,8 · 5,0 = 19,6 J, e 19,6/1800 ≈ 1,09 × 10⁻² K.
• D (1,9 × 10⁻² K) esquece a massa: 16,97/900 ≈ 1,89 × 10⁻² K.
• E (2,7 × 10⁻² K) supõe que toda a energia potencial vira calor: 49,0/1800 ≈ 2,72 × 10⁻² K. O bloco chega à base com energia cinética, então só o trabalho do atrito é dissipado.`,
  },
  {
    id: 215, disciplineId: 4, topicId: 43, subtopicId: 431, boardId: 2003, organizationId: 2106, contestId: 2204, roleId: 2305, difficultyId: MEDIUM, year: 2024, originalNumber: "40", createdDaysAgo: 14,
    statement: "No circuito da figura, uma bateria ideal de 12 V, um resistor de 2,0 kΩ e um capacitor de 50 μF, inicialmente descarregado, estão ligados em série com uma chave S, que é fechada em t = 0. Qual é a diferença de potencial no capacitor em t = 0,10 s?",
    options: [["A", "4,4 V"], ["B", "6,0 V"], ["C", "7,6 V"], ["D", "12 V"], ["E", "0,012 V"]],
    answerKey: "C",
    comment: `Gabarito: C.

Constante de tempo: τ = R·C = (2,0 × 10³ Ω)(50 × 10⁻⁶ F) = 0,10 s.
Para um capacitor em carga, a lei das malhas de Kirchhoff, ε = R·i + q/C, com i = dq/dt e q(0) = 0, dá
  V_C(t) = ε(1 − e^(−t/τ)).
Em t = 0,10 s = τ: V_C = 12 · (1 − e⁻¹) = 12 · 0,632 ≈ 7,59 V, cerca de 7,6 V.
No mesmo instante, o resistor fica com o restante, ε·e⁻¹ ≈ 4,41 V, e as duas tensões somam 12 V, como exige a lei das malhas de Kirchhoff.

Por que as outras alternativas estão erradas:
• A (4,4 V) é ε·e⁻¹: a tensão no resistor, ou em um capacitor em descarga, depois de uma constante de tempo.
• B (6,0 V) supõe carga linear, como se metade da tensão final fosse atingida depois de uma constante de tempo; a carga é exponencial.
• D (12 V) supõe o capacitor totalmente carregado depois de uma constante de tempo. Ele só se aproxima de 12 V assintoticamente e chega a cerca de 99,3% depois de 5τ.
• E (0,012 V) lê μF como mF, então τ = 2000 · 0,050 = 100 s e V_C = 12 · (1 − e^(−0,001)) ≈ 0,012 V.`,
  },
];
