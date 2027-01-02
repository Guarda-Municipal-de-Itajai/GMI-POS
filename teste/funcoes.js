/* GMI – Central › Gestão › "Funções do sistema" (só o Adm). Interruptores para ligar e desligar cada aba da Central
   e cada botão do app da viatura, sem apagar código nem dados (ver FUNCOES.md). Grava em config/funcoes:
   { desligadas: ["c:he", "a:psi", ...], por, em, hist: [ { em, por, desligou, ligou } ] (últimas 30 mudanças) }.
   Quem não é Adm deixa de ver o que está desligado; o Adm continua vendo, marcado como "desligada", para conferir. */
(function () {
  "use strict";
  const $ = s => document.querySelector(s), esc = GMI.esc;
  /* abas que não podem ser desligadas: sem elas a Central não funciona ou o Adm não consegue religar */
  const FIXAS = ["c:vivo", "c:cad", "c:fn", "c:err"];
  const DESC_C = {
    fer: "Plano de férias: até 3 períodos e 30 dias por guarda, limite por equipe, conflitos e lançamento nos afastamentos",
    cef: "Centro de Ensino (CEFOR-GMI): painel do Diretor Acadêmico de Ensino",
    cefi: "Centro de Ensino › Instruções (calendário, área do instrutor e avaliações)",
    cefc: "Centro de Ensino › Cadastro de instrutores, monitores e conteudistas",
    cefp: "Centro de Ensino › Plano anual de formação e capacitação, para a Coordenação aprovar",
    cefr: "Centro de Ensino › Registro acadêmico: turmas, frequência, notas e as 80 h anuais",
    cefe: "Centro de Ensino › Encargos de ensino com dois atestos",
    apo: "Apontamentos da Supervisão: orientações e elogios com ciência do guarda, reincidência e Comunicação Disciplinar numerada (filtro antes da Corregedoria)",
    freq: "Folha de frequência mensal por guarda: escala, faltas, afastamentos, trocas e horas extras, para imprimir e assinar",
    dadm: "Área do Diretor Administrativo: atestados a conferir, faltas, perícia, trocas, afastados, audiências e ficha funcional num painel só",
    hec: "Calendário das horas extras confirmadas, para a Central e a Supervisão saberem quem vai fazer extra em cada dia",
    falt: "Falta ao serviço registrada pela Supervisão; o GM manda o atestado em 48 h e o Diretor Administrativo confere e lança o afastamento",
    vivo: "Mapa e lista das viaturas em serviço", sup: "O que cada viatura está fazendo, o que cumpriu do roteiro e as paradas", st: "Status de cada viatura (QAP, pausas, ocorrência)",
    pos: "Pontos de Observação por setor", ron: "Rondas registradas no dia", gu: "Guarnições do dia e montagem pelo plantão", vtr: "Cadastro, diário de bordo, avarias, manutenção e lavação",
    arm: "Cautela e descautela de armamento", t139: "Termos de compromisso dos mandados em regime aberto (OS 139)", alm: "Estoque, cautela de uniformes e kit por GM",
    rot: "Roteiros fixos e roteiro por viatura", o135: "OS 135: viatura e Opção A ou B de cada setor", os: "Ordens de serviço e distribuição em missões", bol: "Boletim da semana e ciência da tropa",
    doc: "Normas, POPs e documentos", gd: "Lista de guardas, cargos e afastamentos", cp: "Composição da escala e publicação em Minha escala", he: "Vagas de horas extras, confirmação e planilha",
    cad: "Aprovação de cadastros e perfis", hist: "Trajetos e eventos de dias anteriores", est: "Indicadores, painéis e relatórios", oco: "Furtos e roubos no mapa",
    res: "Resumo semanal e relatório mensal do comando", intel: "Presença × furtos, pontos quentes, sugestão de patrulhamento e boletim mensal", sug: "Sugestões anônimas da tropa", trc: "Pedidos de troca de plantão", cur: "Cursos obrigatórios e quem já fez", err: "Erros registrados nos aparelhos",
    romu: "ROMU: Abordados, Ocorrências e Reconhecimento facial", msg: "Mensagem da semana (Psicologia)", aud: "Audiências: intimações dos guardas, PDF e ciência", agora: "Agora: tela inicial com o que pede ação (cada um vê só o que já tem acesso)", gf: "Gestão funcional: ficha funcional dos guardas (comando e diretores)"
  };
  const APP = [
    ["Serviço", [["adm", "Administrativo", "área dos diretores e do comando"], ["op", "Cadastrar operação", "nome, local, início e fim (15 min, editável): mensagem do grupo, J13 e relatório do turno"], ["bol", "Boletim do dia", "ler e dar ciente"], ["dbo", "Diário de bordo", "checklist da viatura"], ["doc2", "Normas e ordens", "NGA, OS e POPs"], ["avr", "Registrar avaria", "ficha da locadora"], ["aud", "Audiências", "intimações e ciência"], ["sup", "Painel da supervisão", "no app, para quem é da Supervisão"], ["off", "Abrir sem internet", "o app fica guardado no celular e abre sem sinal"]]],
    ["Ocorrências", [["abg", "Registrar abordagem", "abordagem na ronda, com GPS e relatório"], ["abd", "Abordados", "cadastro e consulta (só quem tem acesso)"], ["t139", "Mandado regime aberto", "termo da OS 139"], ["disp", "Relatório de disparo", "ficha de disparo de arma de fogo, igual à de papel (vai para a Reserva de armamento › Disparos)"], ["leg", "Legislação", "consulta das leis, sem internet"]]],
    ["Minha vida funcional", [["whats", "Meu WhatsApp", "número para as confirmações de hora extra"], ["falta", "Enviar atestado", "aviso no Início quando a Supervisão registra falta ao serviço (48 h)"], ["esc", "Minha escala", "horários"], ["apo", "Apontamentos e elogios", "registros da Supervisão, com ciência do guarda"], ["trc", "Troca de plantão", "pedir ou responder"], ["hex", "Horas extras", "vagas e ponto"], ["fic", "Minha ficha", "dados de serviço"], ["meus", "Meu serviço no mês", "números do próprio guarda nos turnos (só ele vê)"]]],
    ["Apoio", [["resu", "Resultados do mês", "números da GMI no mês, sem nomes, e o efeito do patrulhamento por setor"], ["guia", "Como funciona o app", "telas do primeiro acesso (para que serve, o que é gravado, ajuda)"], ["psi", "Psicologia", "pedir apoio, sigiloso"], ["ins", "Instruções", "calendário e cursos"], ["sug", "Sugestões", "anônimas"], ["priv", "Sua privacidade", "o que o app coleta e quem viu o trajeto"], ["apk", "Aviso de APK novo (faixa amarela)", "desligue nos meses sem APK novo: nos talonários quem instala é a central de aparelhos"], ["supo", "Relatar problema", "print e diagnóstico, resposta no app"], ["sobre", "Sobre o aplicativo", "versão, base legal e suporte"]]]
  ];
  let db, ME, ini = false, marc = null;
  const dh = t => t ? new Date(t).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "";
  const ehAdm = () => !!ME && ME.role === "comando";
  function abasCentral() {
    return [...document.querySelectorAll("#mzbox [data-t]")].map(b => b.dataset.t).filter(t => t !== "area" && t !== "fn")
      .map(t => { const b = document.querySelector(`#mzbox [data-t="${t}"]`); return [t, (b.querySelector("span") || b).textContent.trim(), DESC_C[t] || ""]; })
      .concat([["suptemp", "Supervisor temporário (Cadastros)", "Em Cadastros: põe um GM da Guarnição como Supervisão por até 90 dias; volta sozinho no fim do prazo e fica registrado na ficha funcional"], ["somgps", "Alerta de GPS desligado com som", "Na Central: som e notificação do navegador quando uma viatura em serviço fica sem posição do GPS (o chip e o aviso no cartão aparecem sempre)"], ["rotv", "Roteiro do dia (botão em Ao vivo)", "No cartão de cada viatura: abre o roteiro da guarnição, só leitura, com o que está previsto agora e as próximas pausas J4 e J12"]]);
  }
  function iniciar(o) {
    db = o.db; ME = o.ME; const b = $("#tabFn"); if (!b) return;
    b.hidden = !ehAdm(); if (b.hidden || ini) return; ini = true;
    b.addEventListener("click", () => { marc = null; render(); });
    GMI.ouvirFuncoes(db, () => { if (!$("#t-fn").hidden && !marc) render(); });
  }
  function linha(id, nome, ds, on) {
    const fixa = FIXAS.includes(id);
    return `<label class="fnl" style="display:flex;gap:10px;align-items:flex-start;padding:8px 10px;border-radius:10px;margin:4px 0;background:${on ? "rgba(34,197,94,.08)" : "rgba(239,68,68,.10)"};cursor:${fixa ? "default" : "pointer"}">
      <input type="checkbox" data-fn="${esc(id)}" ${on ? "checked" : ""} ${fixa ? "disabled" : ""} style="width:auto;margin-top:3px">
      <span style="min-width:0"><b>${esc(nome)}</b>${fixa ? ' <span class="mut" style="font-size:12px">(sempre ligada)</span>' : on ? "" : ' <span style="color:#fca5a5;font-size:12px;font-weight:700">DESLIGADA</span>'}<br><span class="mut" style="font-size:12.5px">${esc(ds)}</span></span></label>`;
  }
  function render() {
    const el = $("#t-fn"); if (!el || !ini) return;
    const D = GMI.funcoesDados(), atual = new Set(D.desligadas || []); if (!marc) marc = new Set(atual);
    const on = id => !marc.has(id), mud = [...new Set([...atual, ...marc])].filter(id => atual.has(id) !== marc.has(id));
    const C = abasCentral(), nC = C.filter(([t]) => !on("c:" + t)).length, nA = APP.flatMap(g => g[1]).filter(([a]) => !on("a:" + a)).length;
    el.innerHTML = `<h2>Funções do sistema</h2>
      <p class="mut" style="margin-top:0">Ligue só o que vai ser usado. Desligar <b>esconde</b> a função de todos os perfis, sem apagar nada: os dados continuam guardados e basta ligar de novo. Você (Adm) continua vendo o que está desligado, marcado em cinza no menu, para conferir. A Central e o app são separados: desligar "Horas extras" na Central não tira o botão do app.</p>
      <p style="margin:6px 0 12px">${nC} aba(s) da Central e ${nA} botão(ões) do app desligados.${D.em ? ` <span class="mut" style="font-size:12.5px">Última mudança: ${esc(D.por || "")} em ${esc(dh(D.em))}.</span>` : ""}</p>
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(320px,1fr));gap:18px;align-items:start">
        <div><h3 style="margin:0 0 6px">Central de Operações</h3>${C.map(([t, n, ds]) => linha("c:" + t, n, ds, on("c:" + t))).join("")}</div>
        <div><h3 style="margin:0 0 6px">App da viatura</h3>${APP.map(([g, L]) => `<div class="mut" style="font-size:11px;letter-spacing:.06em;text-transform:uppercase;font-weight:700;margin:12px 0 2px">${esc(g)}</div>` + L.map(([a, n, ds]) => linha("a:" + a, n, ds, on("a:" + a))).join("")).join("")}</div>
      </div>
      <div class="row" style="gap:8px;margin-top:14px;position:sticky;bottom:0;padding:10px 0;background:var(--card);border-top:1px solid var(--line);z-index:2"><button class="ok" id="fnSalvar" style="width:auto" ${mud.length ? "" : "disabled"}>Salvar ${mud.length ? `(${mud.length} mudança${mud.length > 1 ? "s" : ""})` : ""}</button><button class="sec" id="fnDesf" style="width:auto" ${mud.length ? "" : "disabled"}>Desfazer</button><span class="err" id="fnErr"></span></div>
      ${(D.hist || []).length ? `<details style="margin-top:10px"><summary>Histórico das mudanças</summary>${(D.hist || []).slice().reverse().map(h => `<p class="mut" style="font-size:12.5px;margin:6px 0">${esc(dh(h.em))} • ${esc(h.por || "")}: ${h.desligou && h.desligou.length ? "desligou " + esc(h.desligou.map(nomeDe).join(", ")) : ""}${h.desligou && h.desligou.length && h.ligou && h.ligou.length ? "; " : ""}${h.ligou && h.ligou.length ? "ligou " + esc(h.ligou.map(nomeDe).join(", ")) : ""}</p>`).join("")}</details>` : ""}`;
    el.querySelectorAll("[data-fn]").forEach(c => c.onchange = () => { if (c.checked) marc.delete(c.dataset.fn); else marc.add(c.dataset.fn); render(); });
    el.querySelector("#fnDesf").onclick = () => { marc = null; render(); };
    el.querySelector("#fnSalvar").onclick = salvar;
  }
  function nomeDe(id) {
    const [k, t] = String(id).split(":");
    if (k === "c") { const b = document.querySelector(`#mzbox [data-t="${t}"]`); return "Central › " + (b ? (b.querySelector("span") || b).textContent.trim() : t); }
    const a = APP.flatMap(g => g[1]).find(x => x[0] === t); return "App › " + (a ? a[1] : t);
  }
  async function salvar() {
    const b = $("#fnSalvar"); b.disabled = true;
    const D = GMI.funcoesDados(), atual = new Set(D.desligadas || []), lista = [...marc].filter(id => !FIXAS.includes(id)).sort();
    const h = { em: Date.now(), por: ME.nome || ME.email || "Adm", desligou: lista.filter(id => !atual.has(id)), ligou: [...atual].filter(id => !marc.has(id)) };
    try {
      await db.collection("config").doc("funcoes").set({ desligadas: lista, por: h.por, em: h.em, hist: [...(D.hist || []), h].slice(-30) });
      marc = null; render(); const x = $("#fnErr"); if (x) { x.style.color = "#86efac"; x.textContent = "Salvo."; }
    } catch (e) { b.disabled = false; const x = $("#fnErr"); if (x) x.textContent = "Não salvou: " + (e.code === "permission-denied" ? "sem permissão (só o Adm, com o código das duas etapas)" : (e.code || e.message)); }
  }
  window.GMI_FN = { iniciar, APP, FIXAS };
})();
