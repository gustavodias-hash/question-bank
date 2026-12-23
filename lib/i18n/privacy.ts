import type { Locale } from "./config.ts";
import type { Widen } from "./widen.ts";

// Text of the public page /privacy (site/privacy.ts). The full record is in docs/privacy.md:
// update both, and the date below, in the same commit.
export const PRIVACY_CONTACT = "gustavoabreudias86@gmail.com";
export const PRIVACY_UPDATED = "2026-12-23";

const en = {
  title: "Privacy",
  intro: "This is a personal study app. Only its owner has an account; visitors use the demo. There is no advertising, no analytics and no tracking.",
  sections: [
    { title: "If you use the demo", items: [
      "No name, e-mail or password is asked for.",
      "The questions you answer, create or import, and the images you add, are saved only in your browser. They are never sent to the server. “Reset demo” or clearing the site data erases them.",
      "Your IP address is used for a moment to limit repeated requests. The app does not store it.",
    ] },
    { title: "If you sign in with Google", items: [
      "Only the owner's account is accepted. The app receives the e-mail address from Google and keeps it in the signed session cookie. Any other account is refused and nothing about it is stored.",
      "Each sign-in of the owner records the date, the country and the browser name, for security. Records older than 12 months are deleted.",
      "The time zone of the browser is sent with some requests, only to count the days of study. The app does not store it. In the demo it is not used outside your browser.",
    ] },
    { title: "Cookies", items: [
      "Session: 30 days for the owner, 2 hours for the demo. A 10-minute cookie protects the Google sign-in.",
      "Language and theme: 1 year, only to remember your choice.",
      "All of them are strictly necessary for what you asked the site to do, so there is no cookie banner.",
    ] },
    { title: "Who processes the data", items: [
      "Cloudflare hosts the app, the database and the files, and keeps technical logs without IP or e-mail for up to 7 days. Google confirms the owner's identity.",
      "Both may process data outside Brazil.",
    ] },
    { title: "Your rights", items: [
      "Under the Brazilian data protection law (LGPD, art. 18), you can ask whether there is data about you, and ask to see, correct or delete it. Write to the address below; the answer comes within 15 days.",
    ] },
  ],
  controller: "Responsible: Gustavo Abreu Dias.",
  contact: "Contact:",
  updated: "Last updated:",
  back: "Back to the app",
  switchLanguage: "Português",
  switchLanguageLabel: "Ver esta página em português",
};

const ptBR: Widen<typeof en> = {
  title: "Privacidade",
  intro: "Este é um aplicativo pessoal de estudo. Só o dono tem conta; os visitantes usam a demo. Não há publicidade, análise de uso nem rastreamento.",
  sections: [
    { title: "Se você usa a demo", items: [
      "Nenhum nome, e-mail ou senha é pedido.",
      "As questões que você responde, cria ou importa e as imagens que adiciona ficam salvas só no seu navegador. Elas nunca são enviadas ao servidor. “Restaurar demo” ou limpar os dados do site apaga tudo.",
      "Seu endereço IP é usado por um instante para limitar pedidos repetidos. O aplicativo não o guarda.",
    ] },
    { title: "Se você entra com o Google", items: [
      "Só a conta do dono é aceita. O aplicativo recebe do Google o endereço de e-mail e o mantém no cookie de sessão assinado. Qualquer outra conta é recusada, e nada sobre ela é guardado.",
      "Cada login do dono registra a data, o país e o nome do navegador, por segurança. Registros com mais de 12 meses são apagados.",
      "O fuso horário do navegador vai junto com alguns pedidos, só para contar os dias de estudo. O aplicativo não o guarda. Na demo, ele não é usado fora do seu navegador.",
    ] },
    { title: "Cookies", items: [
      "Sessão: 30 dias para o dono, 2 horas para a demo. Um cookie de 10 minutos protege o login com o Google.",
      "Idioma e tema: 1 ano, só para lembrar a sua escolha.",
      "Todos são estritamente necessários para o que você pediu ao site, por isso não há banner de cookies.",
    ] },
    { title: "Quem processa os dados", items: [
      "A Cloudflare hospeda o aplicativo, o banco e os arquivos, e guarda registros técnicos sem IP nem e-mail por até 7 dias. O Google confirma a identidade do dono.",
      "As duas podem processar dados fora do Brasil.",
    ] },
    { title: "Seus direitos", items: [
      "Pela LGPD (art. 18), você pode perguntar se há dados sobre você e pedir para ver, corrigir ou apagar. Escreva para o endereço abaixo; a resposta vem em até 15 dias.",
    ] },
  ],
  controller: "Responsável: Gustavo Abreu Dias.",
  contact: "Contato:",
  updated: "Última atualização:",
  back: "Voltar ao aplicativo",
  switchLanguage: "English",
  switchLanguageLabel: "View this page in English",
};

export const privacyMessages: Record<Locale, Widen<typeof en>> = { en, "pt-BR": ptBR };
