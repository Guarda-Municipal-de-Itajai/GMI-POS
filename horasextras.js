/* =====================================================================
   Horas extras – vagas, reservas, confirmação e planilha de controle
   ---------------------------------------------------------------------
   Supervisão, Diretoria, Coordenação e Adm/Central cadastram as vagas de
   hora extra (dia, horário, missão, local de apresentação e número de vagas).
   O guarda reserva uma vaga em "Horas extras" (horasextras.html, pelo app);
   a reserva ocupa a vaga e fica pendente até a Supervisão (ou acima)
   confirmar. Ao confirmar, sai a mensagem pronta para o WhatsApp do guarda
   (telefone funcional) com data, hora e local. A Central gera a planilha
   de controle do mês para os diretores. Ver HORASEXTRAS.md.
     horasextras/{id}   uma vaga; as reservas ficam no mapa res.{uid}
   Regras de descanso (OS da hora extra):
     - 11h entre o FIM da hora extra e o INÍCIO do plantão;
     - 6h entre o FIM do plantão de 24h e o INÍCIO da hora extra (OS 17/2026, art. 4º);
     - plantão de 12h (12x12x12x60 / ECHO, FOX, Reforçada): depois do 1º dia não pode; depois do 2º dia pode emendar;
     - cada hora extra no máximo 12h, contando as emendadas (art. 5º);
     - nunca coincidir com o plantão ordinário nem com outra hora extra;
     - até 60h de hora extra por mês (regra da escala híbrida).
   Exceção (art. 7º): só o Comandante ou os Diretores (funções no Comando) autorizam, com justificativa gravada.
   Quem cadastra e confirma: a Supervisão e as diretorias (GMI.podeHE; a Central não).
   O plantão de cada guarda vem da escala do mês no modelo antigo (config/escalaDez) e, nos dias que ela não cobre,
   da escala publicada (config/escala), pela mesma leitura do fim do plantão (GMI_FIMPL.plantoesNomes).
   Nenhum nome fica neste repositório.
   ===================================================================== */
window.GMI_HE = (function () {
  const REGRAS = { antes: 11, depois: 6, maxSeguidas: 12, limiteMes: 60 };
  /* exceção do art. 7º da OS 17/2026: Comandante ou Diretores (função no Comando) */
  const podeExcecao = u => !!u && ["coordenador", "diretor_op", "diretor_adm"].includes(GMI.funcao(u));
  const ATIVAS = ["pendente", "confirmada"];
  const SIT = { pendente: "Aguardando confirmação", confirmada: "Confirmada", recusada: "Recusada", desistiu: "Desistiu", cancelada: "Vaga cancelada" };
  const esc = s => GMI.esc(s);
  /* app Android (Capacitor, WebView que abre o site): não abre nova janela nem baixa arquivo */
  const NATIVO = !!(window.Capacitor && (typeof Capacitor.isNativePlatform === "function" ? Capacitor.isNativePlatform() : (Capacitor.platform && Capacitor.platform !== "web")));
  /* abre um link externo (WhatsApp): no app, na mesma janela, e o Android passa para o WhatsApp */
  const abrirFora = url => { if (NATIVO) location.href = url; else window.open(url, "_blank", "noopener"); };

  /* ---------- tempo: minutos no relógio de Itajaí (sem horário de verão) ---------- */
  const min = (data, hhmm) => { const [y, m, d] = data.split("-").map(Number), [h, mi] = String(hhmm || "00:00").split(":").map(Number); return Date.UTC(y, m - 1, d, h, mi) / 6e4; };
  const agoraMin = () => { const d = new Date(); return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate(), d.getHours(), d.getMinutes()) / 6e4; };
  const quando = x => { const d = new Date(x * 6e4); return `${String(d.getUTCDate()).padStart(2, "0")}/${String(d.getUTCMonth() + 1).padStart(2, "0")} às ${String(d.getUTCHours()).padStart(2, "0")}h${d.getUTCMinutes() ? String(d.getUTCMinutes()).padStart(2, "0") : ""}`; };
  const hhmm = s => String(s || "").replace(":", "h").replace(/h00$/, "h");
  /* intervalo da vaga; fim igual ou antes do início = termina no dia seguinte */
  function intervalo(v) { const a = min(v.data, v.inicio); let b = min(v.data, v.fim); if (b <= a) b += 1440; return [a, b]; }
  const horas = v => { const [a, b] = intervalo(v); return (b - a) / 60; };
  const fimTxt = v => { const [a, b] = intervalo(v); return hhmm(v.fim) + (Math.floor(b / 1440) > Math.floor(a / 1440) ? " do dia seguinte" : ""); };
  const ocupadas = v => Object.values(v.res || {}).filter(r => ATIVAS.includes(r.status)).length;
  const livres = v => Math.max(0, (+v.vagas || 0) - ocupadas(v));

  /* ---------- plantões ordinários a partir da escala publicada (config/escala, por nome) ---------- */
  const fold = s => String(s || "").toLocaleLowerCase("pt").normalize("NFD").replace(/\p{M}/gu, "").trim();
  function naEscala(D, nome) {
    if (!D || !nome) return null; const n = fold(nome);
    for (let pi = 0; pi < (D.PAIRS || []).length; pi++) for (const [l, ent] of [["a", 6], ["b", 8]]) {
      const t = D.PAIRS[pi][l]; if (!t) continue;
      if (fold(t.i) === n || (t.g || []).flat().some(x => fold(x) === n)) return { kind: 24, pi, ent, equipe: t.n };
    }
    for (let xi = 0; xi < (D.XT || []).length; xi++) if ((D.XT[xi].g || []).flat().some(x => fold(x) === n)) return { kind: 12, xi, equipe: D.XT[xi].n };
    return null;
  }
  /* plantões da pessoa que tocam a janela [a, b] (minutos), com 2 dias de folga para os lados */
  function plantoes(D, p, a, b) {
    if (!p) return [];
    const base = min(D.inicio || "2027-01-01", "00:00"), L = [];
    for (let n = Math.floor((a - base) / 1440) - 2; n <= Math.floor((b - base) / 1440) + 2; n++) {
      if (n < 0) continue; const md = ((n % 4) + 4) % 4;
      if (p.kind === 24 && md === p.pi) L.push([base + n * 1440 + p.ent * 60, base + (n + 1) * 1440 + p.ent * 60]);
      if (p.kind === 12 && (md < 2 ? 0 : 1) === p.xi) L.push([base + n * 1440 + 780, base + n * 1440 + 1500]);
    }
    return L;
  }
  /* plantões da pessoa entre a e b: escala do mês (modelo antigo) + híbrida, pela leitura comum do fimplantao.js */
  function plantoesDe(ctx, nome, a, b) {
    if (window.GMI_FIMPL && GMI_FIMPL.plantoesNomes) return GMI_FIMPL.plantoesNomes(ctx.M || [], ctx.D, [nome], a - 4 * 1440, b + 4 * 1440).map(j => [j[0], j[1]]);
    return plantoes(ctx.D, naEscala(ctx.D, nome), a, b);
  }
  function equipe(ctx, nome) { return window.GMI_FIMPL && GMI_FIMPL.equipeDe ? GMI_FIMPL.equipeDe(ctx.M || [], ctx.D, nome) : ((naEscala(ctx.D, nome) || {}).equipe || ""); }
  /* pode fazer esta hora extra? ctx: { D (escala híbrida), M (meses do modelo antigo), nome (na escala), minhas (outras vagas com reserva ativa da pessoa), agora } */
  function checar(v, ctx) {
    const erros = [], avisos = [], [a, b] = intervalo(v);
    if (ctx.agora != null && a <= ctx.agora) erros.push("A hora extra já começou.");
    const eq = equipe(ctx, ctx.nome);
    if (!ctx.D && !(ctx.M || []).length) avisos.push("Escala ainda não publicada: o descanso entre plantão e hora extra não pôde ser conferido.");
    else if (!eq) avisos.push("Nome não encontrado na escala: o descanso entre plantão e hora extra não pôde ser conferido.");
    const P = eq ? plantoesDe(ctx, ctx.nome, a, b) : [];
    P.forEach(([s, e], i) => {
      const doze = e - s < 20 * 60, prox = P[i + 1];
      if (a < e && b > s) erros.push(`Coincide com o plantão de ${quando(s)}.`);
      else if (b <= s && s - b < REGRAS.antes * 60) erros.push(`Termina ${((s - b) / 60).toLocaleString("pt-BR")}h antes do plantão de ${quando(s)}: a OS 17 exige ${REGRAS.antes}h de descanso antes do plantão (art. 2º).`);
      else if (a >= e && !doze && a - e < REGRAS.depois * 60) erros.push(`Começa ${((a - e) / 60).toLocaleString("pt-BR")}h depois do plantão de 24h que termina em ${quando(e)}: a OS 17 exige ${REGRAS.depois}h de descanso (art. 4º).`);
      else if (a >= e && doze && prox && prox[0] - e <= 14 * 60 && a < prox[0]) erros.push(`Fica entre o 1º e o 2º dia do plantão de 12h (${quando(s)}): depois do 1º dia não pode hora extra; depois do 2º dia pode emendar.`);
    });
    const mes = v.data.slice(0, 7); let noMes = 0; const outras = [];
    for (const o of ctx.minhas || []) {
      if (o.id === v.id) continue; const [c, d] = intervalo(o); outras.push([c, d]);
      if (a < d && b > c) erros.push(`Coincide com outra hora extra (${GMI.dataBR(o.data)}, ${hhmm(o.inicio)} às ${fimTxt(o)}).`);
      if (o.data.slice(0, 7) === mes) noMes += horas(o);
    }
    /* art. 5º: no máximo 12h seguidas, contando horas extras emendadas (intervalo de até 30 min) */
    let ini = a, fim = b, mudou = true; while (mudou) { mudou = false; for (const [c, d] of outras) if (d >= ini - 30 && c <= fim + 30 && (c < ini || d > fim)) { ini = Math.min(ini, c); fim = Math.max(fim, d); mudou = true; } }
    if (fim - ini > REGRAS.maxSeguidas * 60 + 1) erros.push(`Emendada com outra hora extra, passaria de ${REGRAS.maxSeguidas}h seguidas (${((fim - ini) / 60).toLocaleString("pt-BR")}h): a OS 17 limita cada hora extra a ${REGRAS.maxSeguidas}h (art. 5º).`);
    if (noMes + horas(v) > REGRAS.limiteMes) erros.push(`Passaria de ${REGRAS.limiteMes}h de hora extra no mês (já tem ${noMes.toLocaleString("pt-BR")}h).`);
    return { erros, avisos, escala: eq ? { equipe: eq } : null };
  }
  /* mensagem de confirmação para o WhatsApp do guarda */
  const titulo = s => String(s || "").toLowerCase().replace(/(^|[\s'-])(\p{L})/gu, (a, b, c) => b + c.toUpperCase());
  function mensagem(v, nome) {
    nome = titulo(nome);
    return `GMI – Hora extra CONFIRMADA\n${nome ? nome + ", s" : "S"}ua hora extra está confirmada:\nData: ${GMI.dataBR(v.data)}\nHorário: ${hhmm(v.inicio)} às ${fimTxt(v)}\nApresentar-se em: ${v.local || "—"}\nMissão: ${v.missao || "—"}`;
  }
  function linkWhats(tel, texto) {
    let n = String(tel || "").replace(/\D/g, ""); if (!n) return "";
    if (n.length <= 11) n = "55" + n.replace(/^0+/, "");
    return `https://wa.me/${n}?text=${encodeURIComponent(texto)}`;
  }
  /* planilha de controle (CSV que o Excel abre direto: ponto e vírgula, UTF-8 com BOM) */
  function planilha(vagas, mes, nomeDe) {
    const q = x => `"${String(x ?? "").replace(/"/g, '""')}"`, L = [];
    L.push(["Data", "Início", "Fim", "Horas", "Missão", "Local", "GM", "Matrícula", "Situação", "Confirmada/recusada por", "Em"].map(q).join(";"));
    const vs = vagas.filter(v => v.data.slice(0, 7) === mes).sort((a, b) => (a.data + a.inicio).localeCompare(b.data + b.inicio));
    for (const v of vs) {
      const R = Object.entries(v.res || {}).sort((a, b) => (a[1].t || 0) - (b[1].t || 0));
      if (!R.length) L.push([GMI.dataBR(v.data), hhmm(v.inicio), fimTxt(v), String(horas(v)).replace(".", ","), v.missao, v.local, "(sem reserva)", "", v.cancelada ? SIT.cancelada : `${livres(v)} vaga(s) livre(s)`, "", ""].map(q).join(";"));
      for (const [, r] of R) {
        const st = v.cancelada && ATIVAS.includes(r.status) ? "cancelada" : r.status;
        L.push([GMI.dataBR(v.data), hhmm(v.inicio), fimTxt(v), String(horas(v)).replace(".", ","), v.missao, v.local, nomeDe(r), r.mat, SIT[st] || st, r.por || "", r.em ? new Date(r.em).toLocaleString("pt-BR") : ""].map(q).join(";"));
      }
    }
    L.push("", [q("Total confirmado por GM"), q(""), q("")].join(";"), ["GM", "Matrícula", "Horas extras", "Quantidade", `Margem até ${REGRAS.limiteMes}h`].map(q).join(";"));
    for (const t of totais(vagas, mes, nomeDe))
      L.push([t.nome, t.mat, String(t.h).replace(".", ","), t.n, String(REGRAS.limiteMes - t.h).replace(".", ",")].map(q).join(";"));
    return "﻿" + L.join("\r\n");
  }

  /* total confirmado por GM no mês */
  function totais(vagas, mes, nomeDe) {
    const tot = {};
    for (const v of vagas) if (v.data.slice(0, 7) === mes && !v.cancelada) for (const r of Object.values(v.res || {})) if (r.status === "confirmada") {
      const k = r.mat || r.nome; tot[k] = tot[k] || { nome: nomeDe(r), mat: r.mat, h: 0, n: 0 }; tot[k].h += horas(v); tot[k].n++;
    }
    return Object.values(tot).sort((a, b) => String(a.nome).localeCompare(String(b.nome), "pt"));
  }
  /* resumo em texto, para mandar aos diretores pelo WhatsApp (o app Android não baixa arquivos) */
  function resumo(vagas, mes, nomeDe) {
    const T = totais(vagas, mes, nomeDe), h = T.reduce((s, t) => s + t.h, 0), br = n => n.toLocaleString("pt-BR");
    const vs = vagas.filter(v => v.data.slice(0, 7) === mes && !v.cancelada);
    return `GMI – Controle de horas extras ${mes.slice(5)}/${mes.slice(0, 4)}\n${vs.length} vaga(s) aberta(s); ${T.reduce((s, t) => s + t.n, 0)} hora(s) extra(s) confirmada(s), ${br(h)}h no total.\n\nPor GM (confirmadas):\n` +
      (T.length ? T.map(t => `• ${t.nome} (${t.mat || "—"}): ${br(t.h)}h em ${t.n} (margem ${br(REGRAS.limiteMes - t.h)}h)`).join("\n") : "nenhuma ainda") +
      `\n\nPlanilha completa: Central de Operações › Horas extras › Planilha de controle.`;
  }

  /* ---------- tela (Central: aba "Horas extras"; app: horasextras.html) ---------- */
  let K = null, VAGAS = [], ESC = null, MESES = [], MINHA = null, msg = "", ultimo = null, aberto = false, limpar = false, verMes = null;
  const gestor = () => K && GMI.podeHE(K.ME);
  const el = () => document.querySelector(K.alvo);
  const nomeDe = r => r.nome || ("Matrícula " + (r.mat || "?"));

  function iniciar(k) {
    K = { alvo: "#t-he", ...k };
    const hoje = GMI.hoje(), de = addDias(hoje, gestor() ? -45 : -1);
    /* gestores veem também as dos últimos 45 dias (planilha); o guarda, as próximas */
    K.db.collection("horasextras").where("data", ">=", de).onSnapshot(s => {
      VAGAS = s.docs.map(d => ({ id: d.id, ...d.data() }));
      const n = gestor() ? VAGAS.reduce((t, v) => t + (v.cancelada ? 0 : Object.values(v.res || {}).filter(r => r.status === "pendente").length), 0) : 0;
      if (K.badge) { const b = document.querySelector(K.badge); if (b) b.textContent = n || ""; }
      if (visivel()) render();
    }, e => { msg = "Não foi possível ler as horas extras (" + (e.code || e.message) + "). Confira as regras do Firestore (HORASEXTRAS.md)."; if (visivel()) render(); });
    K.db.collection("config").doc("escala").onSnapshot(d => { try { ESC = d.exists && d.data().json ? JSON.parse(d.data().json) : null; } catch (e) { ESC = null; } if (visivel()) render(); }, () => {});
    K.db.collection("config").doc("escalaDez").onSnapshot(d => { MESES = window.GMI_FIMPL && GMI_FIMPL.escalas ? GMI_FIMPL.escalas(d.exists ? d.data() : null, null).MESES : []; if (visivel()) render(); }, () => {});
    /* nome do próprio guarda na escala: o salvo em "Minha escala" ou o nome de guerra da ficha ligada */
    MINHA = K.ME.escalaNome || null;
    if (!MINHA) K.db.collection("guardas").where("uid", "==", K.ME.uid).limit(1).get().then(f => {
      if (f.empty) return; const g = f.docs[0].data(); MINHA = { cand: [g.nomeGuerra, g.nome].filter(Boolean) }; if (visivel()) render();
    }).catch(() => {});
  }
  function addDias(d, n) { const [y, m, dd] = d.split("-").map(Number), t = new Date(Date.UTC(y, m - 1, dd + n)); return t.toISOString().slice(0, 10); }
  const visivel = () => { const t = K && el(); return t && !t.hidden; };
  /* nome usado na escala publicada para uma reserva (ou para mim) */
  function nomeEscala(cands) {
    if (!cands) return null; if (typeof cands === "string") return cands;
    return (cands.cand || []).find(c => equipe({ D: ESC, M: MESES }, c)) || (cands.cand || [])[0] || null;
  }
  /* conferência de uma reserva na confirmação (escala + afastamentos); usada na tela e na exceção do art. 7º */
  function confReserva(v, u, r) { const c = checar(v, { D: ESC, M: MESES, nome: r.nomeEscala || r.nome, minhas: minhas(u, v.id), agora: agoraMin() });
    const af = window.GMI_GD && GMI_GD.afastadoEm && r.mat ? GMI_GD.afastadoEm(r.mat, v.data) : null;
    if (af) c.erros.push(`Afastado nesta data: ${GMI_GD.textoAf(af)}.`); return c; }
  const minhas = (uid, excetoId) => VAGAS.filter(v => !v.cancelada && v.id !== excetoId && v.res && v.res[uid] && ATIVAS.includes(v.res[uid].status));

  function render() {
    const t = el(); if (!t || !K) return;
    const hoje = GMI.hoje(), ag = agoraMin(), uid = K.ME.uid;
    const futuras = VAGAS.filter(v => !v.cancelada && intervalo(v)[1] > ag).sort((a, b) => (a.data + a.inicio).localeCompare(b.data + b.inicio));
    const eu = nomeEscala(MINHA), minhasAtivas = minhas(uid);
    const minhasTodas = VAGAS.filter(v => v.res && v.res[uid]).sort((a, b) => (b.data + b.inicio).localeCompare(a.data + a.inicio));
    /* art. 8º: confirmada que passou a conflitar com a escala (troca, escala publicada depois…), sem exceção autorizada */
    const conflito = (v, u, r) => { if (!r || r.status !== "confirmada" || r.excecao || intervalo(v)[0] <= ag) return [];
      const c = checar(v, { D: ESC, M: MESES, nome: r.nomeEscala || r.nome, minhas: minhas(u, v.id), agora: null }); return c.erros; };
    const marcaConf = (v, u, r) => { const L = conflito(v, u, r); return L.length ? `<div class="he-err" style="margin-top:4px">⚠ Conflito com a escala: ${esc(L.join(" "))}</div>` : (r && r.excecao ? `<div class="mut" style="font-size:12px">Exceção (art. 7º) autorizada por ${esc(r.excecao.por)}: ${esc(r.excecao.motivo)}</div>` : ""); };
    const linhaVaga = (v, extra) => `<b>${esc(GMI.dataBR(v.data))}</b>, ${esc(hhmm(v.inicio))} às ${esc(fimTxt(v))} <span class="mut">(${horas(v).toLocaleString("pt-BR")}h)</span><br>${esc(v.missao || "—")}<br><span class="mut">Apresentação: ${esc(v.local || "—")}</span>${extra || ""}`;

    /* --- guarda: vagas abertas e as minhas --- */
    const disp = futuras.filter(v => !(v.res && v.res[uid] && ATIVAS.includes(v.res[uid].status)));
    const blocoGuarda = `<div class="card"><h3 style="margin-top:0">Minhas horas extras</h3>
      ${minhasTodas.length ? minhasTodas.slice(0, 12).map(v => { const r = v.res[uid], st = v.cancelada && ATIVAS.includes(r.status) ? "cancelada" : r.status, fut = intervalo(v)[0] > ag;
        return `<div class="he-it"><span class="badge he-${st}">${esc(SIT[st] || st)}</span> ${linhaVaga(v, r.motivo ? `<br><span class="mut">Motivo: ${esc(r.motivo)}</span>` : "")}${marcaConf(v, uid, r)}${conflito(v, uid, r).length ? `<div class="mut" style="font-size:12px">Avise a Supervisão (art. 8º da OS 17/2026).</div>` : ""}
        ${fut && ATIVAS.includes(st) ? `<div class="acts"><button class="sm no" data-hedes="${esc(v.id)}">Desistir</button></div>` : ""}</div>`; }).join("") : `<p class="mut">Você ainda não reservou nenhuma hora extra.</p>`}</div>
      <div class="card"><h3 style="margin-top:0">Vagas abertas</h3>
      <p class="mut">Reserve uma vaga; ela fica guardada para você e a Supervisão confirma. A confirmação chega no seu WhatsApp (telefone funcional) com a data, a hora e onde se apresentar. O app não deixa reservar hora extra que coincida com o seu plantão, que fique a menos de ${REGRAS.antes}h antes do plantão ou ${REGRAS.depois}h depois do plantão de 24h, entre o 1º e o 2º dia do plantão de 12h (depois do 2º dia pode emendar), com mais de ${REGRAS.maxSeguidas}h seguidas, nem passar de ${REGRAS.limiteMes}h no mês (OS 17/2026).</p>
      ${disp.length ? disp.map(v => { const c = checar(v, { D: ESC, M: MESES, nome: eu, minhas: minhasAtivas, agora: ag }), lv = livres(v), jaR = v.res && v.res[uid];
        return `<div class="he-it">${linhaVaga(v, `<br><span class="${lv ? "" : "mut"}">${lv ? `${lv} de ${+v.vagas} vaga(s) livre(s)` : "Sem vagas"}</span>${jaR && !ATIVAS.includes(jaR.status) ? ` <span class="mut">(sua reserva: ${esc(SIT[jaR.status] || jaR.status)})</span>` : ""}`)}
          ${c.erros.length ? `<ul class="he-err">${c.erros.map(x => `<li>${esc(x)}</li>`).join("")}</ul>` : ""}
          ${!c.erros.length && c.avisos.length ? `<p class="mut">${esc(c.avisos.join(" "))}</p>` : ""}
          ${lv && !c.erros.length && !(jaR && jaR.status === "recusada") ? `<div class="acts"><button class="pri" data-heres="${esc(v.id)}">Reservar</button></div>` : ""}</div>`; }).join("") : `<p class="mut">Nenhuma vaga aberta no momento.</p>`}</div>`;

    if (!gestor() || K.modo === "guarda") { t.innerHTML = estilo() + `<p class="err">${esc(msg)}</p>` + blocoGuarda; t.onclick = clique; return; }

    /* --- gestor: cadastrar vagas, confirmar reservas, planilha --- */
    const pend = [];
    futuras.forEach(v => Object.entries(v.res || {}).forEach(([u, r]) => { if (r.status === "pendente") pend.push([v, u, r]); }));
    const mesAtual = hoje.slice(0, 7);
    const meses = [...new Set(VAGAS.map(v => v.data.slice(0, 7)).concat(mesAtual))].sort().reverse();
    const conf = confReserva;
    const CAMPOS = ["#heData", "#heVagas", "#heIni", "#heFim", "#heMis", "#heLoc", "#heObs", "#heMes"], guarda = CAMPOS.map(s => [s, document.querySelector(s)]).filter(([, x]) => x).map(([s, x]) => [s, x.value]);
    const dd = document.querySelector("#heNovaD"); if (dd) aberto = dd.open;
    t.innerHTML = estilo() + `<div class="card"><h3 style="margin-top:0">Horas extras</h3>
      <p class="mut">Cadastre as vagas; os guardas reservam pelo app (menu "Horas extras") e cada reserva ocupa uma vaga. Confirme ou recuse aqui: ao confirmar, abra a mensagem pronta no WhatsApp do guarda. O app já barra o que fere a OS 17/2026: hora extra no plantão, menos de ${REGRAS.antes}h antes do plantão, menos de ${REGRAS.depois}h depois do plantão de 24h, entre o 1º e o 2º dia do plantão de 12h, mais de ${REGRAS.maxSeguidas}h seguidas e mais de ${REGRAS.limiteMes}h no mês. Exceção (art. 7º): só o Comandante ou um Diretor autoriza.</p>
      <p class="err">${esc(msg)}</p>
      ${ultimo ? `<div class="he-ok"><b>✓ Confirmada: ${esc(ultimo.nome)}</b> – ${esc(GMI.dataBR(ultimo.v.data))}, ${esc(hhmm(ultimo.v.inicio))}.
        ${ultimo.link ? `<button class="ok" data-hefora="${esc(ultimo.link)}">Enviar confirmação no WhatsApp</button>` : `<span class="mut">Sem telefone funcional na lista de guardas: avise o guarda por outro meio. Ele também vê a confirmação no app.</span>`}
        <button class="sm" data-hefecha="1">Fechar</button></div>` : ""}
      <details ${aberto ? "open" : ""} id="heNovaD"><summary><b>+ Nova vaga de hora extra</b></summary>
        <div class="g2"><div><label for="heData">Dia</label><input type="date" id="heData" value="${esc(hoje)}"></div>
        <div><label for="heVagas">Número de vagas</label><input type="number" id="heVagas" min="1" max="50" value="2"></div>
        <div><label for="heIni">Início</label><input type="time" id="heIni" value="23:00"></div>
        <div><label for="heFim">Fim (se for menor que o início, é no dia seguinte)</label><input type="time" id="heFim" value="07:00"></div></div>
        <label for="heMis">Missão a cumprir</label><input id="heMis" maxlength="200" placeholder="Ex.: patrulhamento noturno do Centro">
        <label for="heLoc">Onde se apresentar</label><input id="heLoc" maxlength="150" placeholder="Ex.: Base da GM – Rua Blumenau, 1500">
        <label for="heObs">Observação (opcional)</label><input id="heObs" maxlength="200">
        <div class="acts"><button class="pri" id="heCriar">Abrir vaga(s)</button></div></details></div>

      <div class="card"><h3 style="margin-top:0">Aguardando confirmação (${pend.length})</h3>
      ${pend.length ? pend.sort((a, b) => (a[0].data + a[0].inicio).localeCompare(b[0].data + b[0].inicio)).map(([v, u, r]) => { const c = conf(v, u, r);
        return `<div class="he-it"><b>${esc(nomeDe(r))}</b> <span class="mut">${esc(r.mat || "")}</span><br>${linhaVaga(v)}
          ${c.erros.length ? `<ul class="he-err">${c.erros.map(x => `<li>${esc(x)}</li>`).join("")}</ul>` : `<p class="mut">${c.avisos.length ? esc(c.avisos.join(" ")) : `✓ Descanso conferido pela escala (${esc(c.escala ? c.escala.equipe : "")}).`}</p>`}
          <div class="acts"><button class="ok" data-heconf="${esc(v.id)}|${esc(u)}" ${c.erros.length ? "disabled title=\"Fere a OS ou a pessoa está afastada\"" : ""}>Confirmar</button>${c.erros.length && podeExcecao(K.ME) ? `<button class="sm" data-heexc="${esc(v.id)}|${esc(u)}" title="Art. 7º da OS 17/2026: Comandante ou Diretor, com justificativa">Autorizar exceção (art. 7º)</button>` : ""}<button class="no" data-herec="${esc(v.id)}|${esc(u)}">Recusar</button></div>
          ${c.erros.length && !podeExcecao(K.ME) ? `<p class="mut" style="font-size:12px">Exceção só com autorização do Comandante ou de um Diretor (art. 7º da OS 17/2026).</p>` : ""}</div>`; }).join("") : `<p class="mut">Nenhuma reserva pendente.</p>`}</div>

      <div class="card"><h3 style="margin-top:0">Vagas abertas (${futuras.length})</h3>
      ${futuras.length ? futuras.map(v => { const R = Object.entries(v.res || {}).filter(([, r]) => ATIVAS.includes(r.status));
        return `<div class="he-it">${linhaVaga(v, `<br>${ocupadas(v)} de ${+v.vagas} vaga(s) ocupada(s)${R.length ? ": " + R.map(([u, r]) => `${esc(nomeDe(r))} <span class="badge he-${r.status}">${esc(SIT[r.status])}</span>${r.status === "confirmada" ? ` <button class="sm" data-hewa="${esc(v.id)}|${esc(u)}" title="Abrir a mensagem de confirmação no WhatsApp">WhatsApp</button>` : ""}${marcaConf(v, u, r)}`).join(" • ") : ""}<br><span class="mut">Aberta por ${esc(v.criadoPor || "—")}${v.obs ? " • " + esc(v.obs) : ""}</span>`)}
          <div class="acts"><button class="sm" data-hemais="${esc(v.id)}">+1 vaga</button>${+v.vagas > Math.max(1, ocupadas(v)) ? `<button class="sm" data-hemenos="${esc(v.id)}">−1 vaga</button>` : ""}<button class="sm no" data-hecanc="${esc(v.id)}">Cancelar vaga</button></div></div>`; }).join("") : `<p class="mut">Nenhuma vaga aberta.</p>`}</div>

      <div class="card"><h3 style="margin-top:0">Planilha de controle</h3>
      <p class="mut">Todas as horas extras do mês, com quem fez, situação e quem confirmou, e o total confirmado por GM (margem até ${REGRAS.limiteMes}h). Abre no Excel; envie aos diretores (ou mande o resumo pelo WhatsApp).</p>
      <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap"><select id="heMes" style="width:auto">${meses.map(m => `<option value="${m}">${m.slice(5)}/${m.slice(0, 4)}</option>`).join("")}</select>${NATIVO ? "" : `<button id="hePlan">Baixar planilha (Excel)</button>`}<button id="heVer">${verMes ? "Fechar" : "Ver na tela"}</button><button class="ok" id="heResumo">Enviar resumo no WhatsApp</button></div>
      ${NATIVO ? `<p class="mut" style="margin-bottom:0">No app do celular a planilha não é baixada: veja na tela ou envie o resumo. O arquivo para o Excel sai pela Central no computador.</p>` : ""}
      ${verMes ? tabela(verMes) : ""}</div>
      <details class="card"><summary><b>Minhas horas extras (como guarda)</b></summary>${blocoGuarda}</details>`;
    if (!limpar) guarda.forEach(([s, v]) => { const x = document.querySelector(s); if (x) x.value = v; });
    limpar = false; t.onclick = clique;
  }
  /* a planilha na tela (o mesmo conteúdo do CSV) */
  function tabela(mes) {
    const linhas = planilha(VAGAS, mes, nomeDe).replace(/^\ufeff/, "").split("\r\n").map(l => l ? l.split(";").map(c => c.replace(/^"|"$/g, "").replace(/""/g, '"')) : null);
    let h = `<div style="overflow:auto;margin-top:10px"><table class="he-tab">`;
    for (const l of linhas) h += l ? `<tr>${l.map(c => `<td>${esc(c)}</td>`).join("")}</tr>` : `<tr><td colspan="11">&nbsp;</td></tr>`;
    return h + `</table></div>`;
  }
  function estilo() {
    return `<style>.he-it{border-top:1px solid var(--line,#26304a);padding:10px 0}.he-it:first-of-type{border-top:0}.he-err{color:var(--no,#ff8a8d);margin:6px 0 0;padding-left:18px}
      .he-pendente{background:#3b3214;color:#ffd75e}.he-confirmada{background:#123b22;color:#7ee2a0}.he-recusada,.he-cancelada,.he-desistiu{background:#3b1717;color:#ff9a9a}
      .he-tab{border-collapse:collapse;font-size:13px;white-space:nowrap}.he-tab td{border:1px solid var(--line,#26304a);padding:3px 6px}.he-tab tr:first-child td{font-weight:700}
      .he-ok{border:1px solid #2e7d4f;border-radius:10px;padding:10px;margin:8px 0;display:flex;gap:8px;align-items:center;flex-wrap:wrap}</style>`;
  }

  async function clique(e) {
    const b = e.target.closest("button"); if (!b) return; const d = b.dataset, db = K.db, ME = K.ME;
    const col = db.collection("horasextras"), quem = ME.nome || ME.email || "";
    const ok = () => { if (b.dataset.ok === "1") return true; const tx = b.textContent; b.dataset.ok = "1"; b.textContent = "Confirmar?"; setTimeout(() => { b.dataset.ok = ""; b.textContent = tx; }, 4000); return false; };
    msg = "";
    try {
      if (d.heres) { /* reservar: transação, para duas pessoas não pegarem a última vaga */
        const eu = nomeEscala(MINHA); b.disabled = true;
        await db.runTransaction(async tx => {
          const ref = col.doc(d.heres), s = await tx.get(ref); if (!s.exists) throw new Error("A vaga não existe mais.");
          const v = { id: s.id, ...s.data() };
          if (v.cancelada) throw new Error("A vaga foi cancelada.");
          if (!livres(v)) throw new Error("As vagas acabaram.");
          const c = checar(v, { D: ESC, M: MESES, nome: eu, minhas: minhas(ME.uid, v.id), agora: agoraMin() });
          if (c.erros.length) throw new Error(c.erros.join(" "));
          tx.update(ref, { ["res." + ME.uid]: { mat: ME.matricula || "", nome: ME.nome || "", nomeEscala: eu || "", status: "pendente", t: Date.now() } });
        });
        msg = "";
      }
      if (d.hedes) { if (!ok()) return; await col.doc(d.hedes).update({ ["res." + ME.uid + ".status"]: "desistiu", ["res." + ME.uid + ".em"]: Date.now() }); }
      if (!gestor()) return render();
      if (b.id === "heCriar") {
        const v = { data: val("#heData"), inicio: val("#heIni"), fim: val("#heFim"), vagas: +val("#heVagas"), missao: val("#heMis").trim(), local: val("#heLoc").trim(), obs: val("#heObs").trim() };
        if (!/^\d{4}-\d{2}-\d{2}$/.test(v.data) || !v.inicio || !v.fim) { msg = "Preencha o dia, o início e o fim."; return render(); }
        if (!(v.vagas >= 1)) { msg = "Informe o número de vagas."; return render(); }
        if (!v.missao || !v.local) { msg = "Informe a missão e onde se apresentar."; return render(); }
        if (intervalo(v)[0] <= agoraMin()) { msg = "O início precisa ser no futuro."; return render(); }
        if (horas(v) > REGRAS.maxSeguidas) {
          if (!podeExcecao(ME)) { msg = `Uma vaga de hora extra tem no máximo ${REGRAS.maxSeguidas}h (art. 5º da OS 17/2026). Exceção só com o Comandante ou um Diretor.`; return render(); }
          const mot = prompt(`Vaga de ${horas(v).toLocaleString("pt-BR")}h passa de ${REGRAS.maxSeguidas}h (art. 5º). Exceção (art. 7º) – justificativa:`, ""); if (mot === null) return;
          if (mot.trim().length < 10) { msg = "Escreva a justificativa da exceção (pelo menos 10 letras)."; return render(); }
          v.excecao = { por: quem, uid: ME.uid, funcao: GMI.funcao(ME), motivo: mot.trim().slice(0, 300), regras: [`Vaga com mais de ${REGRAS.maxSeguidas}h`], em: Date.now() };
        }
        await col.add({ ...v, res: {}, cancelada: false, criadoPor: quem, criadoPorUid: ME.uid, criadoEm: Date.now() });
        aberto = false; limpar = true; msg = "Vaga aberta: os guardas já veem no app.";
      }
      if (d.heconf || d.herec) {
        const [id, u] = (d.heconf || d.herec).split("|"), v = VAGAS.find(x => x.id === id), r = v && v.res[u]; if (!r) return;
        if (d.herec) { const motivo = prompt(`Motivo da recusa para ${nomeDe(r)} (aparece para ele no app):`, ""); if (motivo === null) return;
          await col.doc(id).update({ ["res." + u + ".status"]: "recusada", ["res." + u + ".motivo"]: motivo.trim().slice(0, 200), ["res." + u + ".por"]: quem, ["res." + u + ".em"]: Date.now() }); }
        else {
          await col.doc(id).update({ ["res." + u + ".status"]: "confirmada", ["res." + u + ".por"]: quem, ["res." + u + ".em"]: Date.now() });
          ultimo = { v, nome: nomeDe(r), link: await linkDe(v, r) };
        }
      }
      if (d.heexc) { /* art. 7º: exceção autorizada pelo Comandante ou por um Diretor, com justificativa */
        if (!podeExcecao(ME)) return;
        const [id, u] = d.heexc.split("|"), v = VAGAS.find(x => x.id === id), r = v && v.res[u]; if (!r) return;
        const c = confReserva(v, u, r), motivo = prompt(`Exceção à OS 17/2026 (art. 7º) para ${nomeDe(r)}.\n\nRegras que ficam de lado:\n- ${c.erros.join("\n- ")}\n\nJustificativa (necessidade do serviço):`, "");
        if (motivo === null) return; if (motivo.trim().length < 10) { msg = "Escreva a justificativa da exceção (pelo menos 10 letras)."; return render(); }
        await col.doc(id).update({ ["res." + u + ".status"]: "confirmada", ["res." + u + ".por"]: quem, ["res." + u + ".em"]: Date.now(),
          ["res." + u + ".excecao"]: { por: quem, uid: ME.uid, funcao: GMI.funcao(ME), motivo: motivo.trim().slice(0, 300), regras: c.erros.slice(0, 6), em: Date.now() } });
        ultimo = { v, nome: nomeDe(r), link: await linkDe(v, r) };
      }
      if (d.hewa) { const [id, u] = d.hewa.split("|"), v = VAGAS.find(x => x.id === id), r = v && v.res[u]; if (!r) return; ultimo = { v, nome: nomeDe(r), link: await linkDe(v, r) }; }
      if (d.hefecha) ultimo = null;
      if (d.hemais || d.hemenos) { const id = d.hemais || d.hemenos, v = VAGAS.find(x => x.id === id); if (!v) return;
        const n = (+v.vagas || 0) + (d.hemais ? 1 : -1); if (n < Math.max(1, ocupadas(v))) return; await col.doc(id).update({ vagas: n }); }
      if (d.hecanc) { if (!ok()) return; await col.doc(d.hecanc).update({ cancelada: true, canceladaPor: quem, canceladaEm: Date.now() }); msg = "Vaga cancelada. Avise quem tinha reserva; no app aparece como \"Vaga cancelada\"."; }
      if (d.hefora) { abrirFora(d.hefora); return; }
      if (b.id === "heVer") verMes = verMes ? null : val("#heMes");
      if (b.id === "heResumo") abrirFora("https://wa.me/?text=" + encodeURIComponent(resumo(VAGAS, val("#heMes"), nomeDe)));
      if (b.id === "hePlan") {
        const mes = val("#heMes"), csv = planilha(VAGAS, mes, nomeDe), l = document.createElement("a");
        l.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" })); l.download = `horas-extras-${mes}.csv`; document.body.appendChild(l); l.click(); l.remove();
      }
    } catch (er) { msg = (er && er.code === "permission-denied") ? "Sem permissão no Firestore. Confira as regras (HORASEXTRAS.md)." : "Não foi possível: " + (er.message || er.code || er); }
    b.disabled = false; render();
  }
  const val = s => (document.querySelector(s) || {}).value || "";
  /* telefone funcional (lista de guardas, só níveis 1 a 4 leem) */
  async function linkDe(v, r) {
    let tel = "";
    try { const P = window.GMI_GD && GMI_GD.pubs ? GMI_GD.pubs() : null; tel = P && P[r.mat] ? P[r.mat].telFuncional : ""; } catch (e) { }
    if (!tel && r.mat) try { const s = await K.db.collection("guardas_pub").doc(r.mat).get(); if (s.exists) tel = s.data().telFuncional || ""; } catch (e) { }
    return linkWhats(tel, mensagem(v, r.nomeEscala || r.nome));
  }

  return { iniciar, render, REGRAS, intervalo, horas, naEscala, plantoes, checar, mensagem, linkWhats, planilha, totais, resumo, livres, ocupadas, NATIVO };
})();
