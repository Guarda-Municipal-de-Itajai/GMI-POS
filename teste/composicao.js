/* =====================================================================
   Composição da escala – equipes, duplas e trios, regime de cada guarda
   ---------------------------------------------------------------------
   Supervisão, Diretoria, Coordenação e Adm/Central montam aqui a escala
   híbrida: quem está em cada equipe da 24x72 (ALPHA…JULIETT, com inspetor
   e guarnições) e da 12x12x12x60 (ECHO e FOX). Ver COMPOSICAO.md.
     config/composicao  rascunho da composição, por MATRÍCULA (níveis 1 a 4 leem)
     config/escala      o que a tropa vê em "Minha escala" (gerado ao publicar)
   A partir dela a aba Guarnições monta as guarnições do dia ("Montar pelo
   plantão"), já sem os afastados. Nenhum nome fica neste repositório.
   ===================================================================== */
window.GMI_CP = (function () {
  /* estrutura fixa da escala híbrida (a mesma do simulador e de escala.html) */
  const PARES = [["ALPHA", "GOLF"], ["BRAVO", "HOTEL"], ["CHARLIE", "INDIA"], ["DELTA", "JULIETT"]];
  const X12 = ["ECHO", "FOX"];
  const MAX = 3, MIN = 2;
  const esc = s => GMI.esc(s);

  /* ---------- regras puras ---------- */
  function vazia() {
    return { versao: 1, inicio: "2027-01-01", descricao: "Escala híbrida 24x72 + 12x12x12x60",
      pares: PARES.map(([a, b]) => ({ esp: "", a: { n: a, insp: "", gus: [] }, b: { n: b, insp: "", gus: [] } })),
      x12: X12.map(n => ({ n, gus: [] })) };
  }
  /* todas as equipes, com regime, entrada e posição */
  function equipes(C) {
    const L = [];
    C.pares.forEach((p, pi) => { L.push({ t: p.a, regime: "24x72", ent: 6, pi, lado: "a", par: p }); L.push({ t: p.b, regime: "24x72", ent: 8, pi, lado: "b", par: p }); });
    C.x12.forEach((t, xi) => L.push({ t, regime: "12x12x12x60", xi }));
    return L;
  }
  /* rótulo da guarnição na equipe: 24x72 GU-1/GU-2 (06h) e GU-3/GU-4 (08h); 12x12 GU 1… ou Reforçada */
  const rotGu = (e, gi, g) => e.regime === "24x72" ? "GU-" + (e.ent === 6 ? gi + 1 : gi + 3) : (g && g.m.length > 2 ? "Reforçada" : "GU " + (gi + 1));
  /* onde está cada referência (matrícula ou "~Nome") */
  function mapa(C) {
    const m = {};
    for (const e of equipes(C)) {
      if (e.t.insp) m[e.t.insp] = { equipe: e.t.n, regime: e.regime, funcao: "Inspetor", ent: e.ent };
      e.t.gus.forEach((g, gi) => g.m.forEach(r => { if (r) m[r] = { equipe: e.t.n, regime: e.regime, funcao: rotGu(e, gi, g), ent: e.ent, fixa: !!g.fixa }; }));
    }
    return m;
  }
  /* problemas que impedem publicar (erros) e avisos */
  function validar(C, ctx) {
    const erros = [], avisos = [], vistos = {};
    const nome = r => ctx && ctx.nome ? ctx.nome(r) : r;
    const marca = (r, onde) => { if (!r) return; if (vistos[r]) erros.push(`${nome(r)} está em dois lugares (${vistos[r]} e ${onde}).`); else vistos[r] = onde; };
    if (!/^\d{4}-\d{2}-\d{2}$/.test(C.inicio || "")) erros.push("Data de início da escala inválida.");
    for (const e of equipes(C)) {
      if (e.regime === "24x72" && !e.t.insp) erros.push(`${e.t.n}: falta o inspetor.`);
      marca(e.t.insp, e.t.n + " (inspetor)");
      if (!e.t.gus.length) erros.push(`${e.t.n}: nenhuma guarnição.`);
      if (e.regime === "24x72" && e.t.gus.length > 2) erros.push(`${e.t.n}: a 24x72 tem no máximo 2 guarnições por equipe.`);
      e.t.gus.forEach((g, gi) => {
        const m = g.m.filter(Boolean), r = `${e.t.n} ${rotGu(e, gi, g)}`;
        if (m.length < MIN || m.length > MAX) erros.push(`${r}: precisa de 2 ou 3 guardas.`);
        m.forEach(x => marca(x, r));
      });
    }
    if (ctx) for (const r of Object.keys(vistos)) {
      if (ctx.exonerado && ctx.exonerado(r)) erros.push(`${nome(r)} está exonerado e não pode ficar na escala.`);
      else if (ctx.afastado) { const a = ctx.afastado(r); if (a) avisos.push(`${nome(r)}: ${a}.`); }
      if (r.startsWith("~")) avisos.push(`${r.slice(1)} não está na lista de guardas (nome digitado).`);
    }
    return { erros, avisos };
  }
  /* gera o formato de config/escala (PAIRS e XT, por nome), o mesmo que escala.html já lê */
  function paraEscala(C, nome) {
    const g = t => t.gus.map(x => x.m.filter(Boolean).map(nome));
    return { inicio: C.inicio, descricao: C.descricao || "",
      PAIRS: C.pares.map(p => ({ a: { n: p.a.n, i: nome(p.a.insp), g: g(p.a) }, b: { n: p.b.n, i: nome(p.b.insp), g: g(p.b) }, esp: p.esp || "" })),
      XT: C.x12.map(t => ({ n: t.n, g: g(t) })) };
  }
  /* lê a escala publicada (por nome) e converte para referências (matrícula quando o nome é reconhecido) */
  function deEscala(D, ref) {
    const C = vazia(); C.inicio = D.inicio || C.inicio; C.descricao = D.descricao || C.descricao;
    const R = n => ref(n) || "~" + n;
    (D.PAIRS || []).forEach((p, i) => { if (!C.pares[i]) return; C.pares[i].esp = p.esp || "";
      ["a", "b"].forEach(l => { if (!p[l]) return; C.pares[i][l].n = p[l].n || C.pares[i][l].n; C.pares[i][l].insp = p[l].i ? R(p[l].i) : ""; C.pares[i][l].gus = (p[l].g || []).map(m => ({ m: m.map(R), fixa: false })); }); });
    (D.XT || []).forEach((t, i) => { if (!C.x12[i]) return; C.x12[i].n = t.n || C.x12[i].n; C.x12[i].gus = (t.g || []).map(m => ({ m: m.map(R), fixa: false })); });
    return C;
  }
  /* quem está de plantão no dia (n = dias desde o início; ciclo de 4 dias) */
  function plantao(C, data) {
    const [y, m, d] = data.split("-").map(Number), [y0, m0, d0] = C.inicio.split("-").map(Number);
    const n = Math.round((Date.UTC(y, m - 1, d) - Date.UTC(y0, m0 - 1, d0)) / 864e5);
    if (n < 0) return null;
    const md = ((n % 4) + 4) % 4;
    return { n, par: C.pares[md], pi: md, x: C.x12[md < 2 ? 0 : 1] };
  }
  /* guarnições do dia a partir do plantão: uma por guarnição da composição, mais a supervisão de cada equipe 24x72.
     Afastados saem; guarnição que fica sem ninguém não é criada. */
  function guarnicoesDoDia(C, data, ctx) {
    const P = plantao(C, data); if (!P) return { lista: [], fora: [] };
    const lista = [], fora = [], tipos = ctx.tipos || [];
    const pega = (refs, onde) => refs.filter(Boolean).filter(r => { const a = ctx.afastado(r, data); if (a) { fora.push(`${ctx.nome(r)} (${onde}): ${a}`); return false; } return true; });
    const add = (id, tipo, equipe, funcao, refs) => {
      if (!refs.length) return;
      const n = refs.map(r => "GM " + ctx.nome(r));
      lista.push({ id, doc: { tipo, vtr: "", placa: "", setor: "", motorista: n[0] || "", comandante: n[1] || "", patrulheiros: n.slice(2), data,
        origem: "escala", equipe, funcaoEscala: funcao } });
    };
    const chave = (t, i) => `esc_${data}_${t}_${i}`;
    [["a", 6], ["b", 8]].forEach(([l, ent]) => {
      const t = P.par[l], e = { regime: "24x72", ent };
      add(chave(t.n, "insp"), "Supervisão", t.n, "Inspetor " + t.n, pega([t.insp], t.n + " inspetor"));
      t.gus.forEach((g, gi) => {
        const esp = l === "b" && gi === 0 && P.par.esp && tipos.includes(P.par.esp) ? P.par.esp : "Rádio Patrulha";
        add(chave(t.n, gi), esp, t.n, rotGu(e, gi, g), pega(g.m, `${t.n} ${rotGu(e, gi, g)}`));
      });
    });
    P.x.gus.forEach((g, gi) => { const e = { regime: "12x12x12x60" }; add(chave(P.x.n, gi), g.m.length > 2 ? "Reforçada" : "Rádio Patrulha", P.x.n, rotGu(e, gi, g), pega(g.m, `${P.x.n} ${rotGu(e, gi, g)}`)); });
    return { lista, fora, equipes: [P.par.a.n + " (06h)", P.par.b.n + " (08h)", P.x.n + " (13h)"] };
  }

  /* ---------- Central ---------- */
  let K = null, DOC = null, ESC = null, C = null, sujo = false, msg = "";
  const podeVer = () => K && GMI.pode(K.ME, "composicaoVer"), podeEd = () => K && GMI.podeCompor(K.ME), podeFixa = () => K && GMI.pode(K.ME, "guarnicaoFixa");
  const PUBS = () => (window.GMI_GD && GMI_GD.pubs ? GMI_GD.pubs() : {});
  const titulo = s => String(s || "").toLowerCase().replace(/(^|[\s'-])(\p{L})/gu, (a, b, c) => b + c.toUpperCase());
  function nome(r) { if (!r) return ""; if (r.startsWith("~")) return r.slice(1); const p = PUBS()[r]; return p ? titulo(p.nomeGuerra || p.nome) : "Matrícula " + r; }
  const ref = n => { const m = window.GMI_GD ? GMI_GD.matDoNome(n) : null; return m && m !== "?" ? m : null; };
  const afastado = (r, data) => { if (!window.GMI_GD || r.startsWith("~")) return null; const a = GMI_GD.afastadoEm(r, data || GMI.hoje()); return a ? GMI_GD.textoAf(a) : null; };
  const exonerado = r => !!(window.GMI_GD && !r.startsWith("~") && (GMI_GD.afastadoEm(r, GMI.hoje()) || {}).tipo === "exonerado");
  const ctx = () => ({ nome, afastado, exonerado, tipos: window.GMI_SETORES_GU || [] });

  function iniciar(k) {
    K = k; if (!podeVer()) return;
    if (window.GMI_CPDEZ) GMI_CPDEZ.iniciar(k);   // modelo de dezembro (enquanto a híbrida não for confirmada)
    K.db.collection("config").doc("composicao").onSnapshot(d => {
      DOC = d.exists ? d.data() : null;
      if (!sujo) { try { C = DOC && DOC.json ? JSON.parse(DOC.json) : null; } catch (e) { C = null; msg = "A composição salva está com problema; recarregue da escala publicada."; } }
      if (visivel()) render(); if (window.GMI_GD) GMI_GD.render && visivelGd() && GMI_GD.render();
    }, () => {});
    K.db.collection("config").doc("escala").onSnapshot(d => { ESC = d.exists ? d.data() : null; if (visivel()) render(); }, () => {});
    /* botão na aba Guarnições */
    const nova = document.querySelector("#gNova");
    if (nova && GMI.podeMontarDia(K.ME) && !document.querySelector("#gPlantao")) {
      nova.insertAdjacentHTML("afterend", `<button class="ok" id="gPlantao" title="Cria as guarnições do dia a partir da composição da escala, sem os afastados">Montar pelo plantão</button>`);
      document.querySelector("#gPlantao").onclick = montarDia;
    }
  }
  const visivel = () => { const t = document.querySelector("#t-cp"); return t && !t.hidden; };
  const visivelGd = () => { const t = document.querySelector("#t-gd"); return t && !t.hidden; };
  /* usado pela aba Guardas: em que equipe e regime está cada matrícula */
  function onde(mat) { return C ? mapa(C)[mat] || null : null; }

  function opcoes(atual, ocupados) {
    const L = Object.values(PUBS()).filter(p => !ocupados.has(p.matricula) || p.matricula === atual)
      .filter(p => p.matricula === atual || !exonerado(p.matricula))
      .sort((a, b) => nome(a.matricula).localeCompare(nome(b.matricula), "pt"));
    let h = `<option value="">—</option>`;
    if (atual && atual.startsWith("~")) h += `<option value="${esc(atual)}" selected>${esc(atual.slice(1))} (fora da lista)</option>`;
    else if (atual && !PUBS()[atual]) h += `<option value="${esc(atual)}" selected>Matrícula ${esc(atual)}</option>`;
    for (const p of L) {
      const cg = window.GMI_GD && p.cargo ? " · " + (GMI_GD.CARGOS[p.cargo] || p.cargo) : "", af = afastado(p.matricula) ? " ⚠" : "";
      h += `<option value="${esc(p.matricula)}"${p.matricula === atual ? " selected" : ""}>${esc(nome(p.matricula))}${esc(cg)}${af}</option>`;
    }
    return h;
  }
  function render() {
    const t = document.querySelector("#t-cp"); if (!t || !K) return;
    if (!podeVer()) { t.innerHTML = `<p class="mut">Sem acesso.</p>`; return; }
    if (window.GMI_CPDEZ && GMI_CPDEZ.ativo()) return GMI_CPDEZ.render();
    if (!Object.keys(PUBS()).length) { t.innerHTML = `<div class="card"><p class="mut">Importe primeiro a lista de guardas (aba Guardas). A composição é montada a partir dela.</p></div>`; return; }
    if (!C) {
      t.innerHTML = `<div class="card"><h3 style="margin-top:0">Composição da escala</h3><p class="mut">Ainda não há composição salva.</p>
        <div class="acts">${podeEd() && ESC && ESC.json ? `<button class="pri" id="cpCarregar">Carregar da escala publicada</button>` : ""}${podeEd() ? `<button id="cpVazia">Começar do zero</button>` : ""}</div><p class="err">${esc(msg)}</p></div>`;
      t.onclick = clique; return;
    }
    const ed = podeEd(), ocup = new Set(Object.keys(mapa(C))), v = validar(C, ctx());
    const semEscala = Object.values(PUBS()).filter(p => !ocup.has(p.matricula) && !exonerado(p.matricula)).sort((a, b) => nome(a.matricula).localeCompare(nome(b.matricula), "pt"));
    const desatualizada = ESC && DOC && ESC.atualizadoEm > (DOC.publicadoEm || 0) + 5000 && DOC.publicadoEm;
    const card = e => {
      const t = e.t, base = e.regime === "24x72" ? `${e.ent === 6 ? "06h" : "08h"} • 24x72` : "13h às 01h • 12x12x12x60";
      return `<div class="card" style="margin:6px 0"><div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap"><b style="flex:1">${esc(t.n)} <span class="badge">${base}</span></b>
        ${e.lado === "b" ? `<label class="mut" style="display:flex;gap:6px;align-items:center;margin:0">GU-3 especializada <select data-cpesp="${e.pi}" ${ed && podeFixa() ? "" : "disabled"} style="width:auto"><option value="">—</option>${["Escola Guardada", "Guarda Ambiental", "Guardiã Delas"].map(x => `<option${e.par.esp === x ? " selected" : ""}>${x}</option>`).join("")}</select></label>` : ""}</div>
        ${e.regime === "24x72" ? `<div style="display:flex;gap:8px;align-items:center;margin-top:6px"><span class="mut" style="min-width:70px">Inspetor</span><select data-cpinsp="${esc(t.n)}" ${ed ? "" : "disabled"}>${opcoes(t.insp, ocup)}</select></div>` : ""}
        ${t.gus.map((g, gi) => `<div style="display:flex;gap:6px;align-items:center;margin-top:6px;flex-wrap:wrap"><span class="mut" style="min-width:70px">${esc(rotGu(e, gi, g))}</span>
          ${g.m.map((r, mi) => `<select data-cpm="${esc(t.n)}|${gi}|${mi}" style="flex:1;min-width:140px" ${ed && !(g.fixa && r) ? "" : "disabled"}>${opcoes(r, ocup)}</select>`).join("")}
          ${ed && !g.fixa && g.m.length < MAX ? `<button class="sm" data-cpadd="${esc(t.n)}|${gi}" title="Trio">+ 3º</button>` : ""}
          ${ed && !g.fixa && g.m.length > MIN ? `<button class="sm" data-cprm3="${esc(t.n)}|${gi}" title="Voltar a dupla">− 3º</button>` : ""}
          <label class="mut" style="display:flex;gap:4px;align-items:center;margin:0" title="Guarnição que nunca pode ser separada"><input type="checkbox" data-cpfix="${esc(t.n)}|${gi}" ${g.fixa ? "checked" : ""} ${podeFixa() && ed ? "" : "disabled"} style="width:auto"> inseparável</label>
          ${ed ? `<select data-cpmov="${esc(t.n)}|${gi}" style="width:auto" aria-label="Mover"><option value="">Mover para…</option>${equipes(C).filter(x => x.t.n !== t.n).map(x => `<option>${esc(x.t.n)}</option>`).join("")}</select>
          ${!g.fixa ? `<button class="sm no" data-cpdel="${esc(t.n)}|${gi}">Remover</button>` : ""}` : ""}</div>`).join("")}
        ${ed && (e.regime !== "24x72" || t.gus.length < 2) ? `<div class="acts"><button class="sm" data-cpnova="${esc(t.n)}">+ guarnição</button></div>` : ""}</div>`;
    };
    const E = equipes(C);
    t.innerHTML = `<div class="card"><h3 style="margin-top:0">Composição da escala</h3>
      <p class="mut">Monte as equipes com duplas ou trios. A equipe define a escala de cada guarda: <b>24x72</b> (ALPHA a JULIETT) ou <b>12x12x12x60</b> (ECHO e FOX). ${ed ? "Ao publicar, a tropa vê a nova escala em \"Minha escala\" e a aba Guarnições passa a montar o dia pelo plantão." : "Quem cadastra e publica a escala é o Diretor Administrativo (ou o Adm)."}${podeFixa() ? "" : " A especializada de cada equipe e as guarnições inseparáveis são definidas pela Diretoria, Coordenação ou Adm."}</p>
      <div class="g2"><div><label for="cpIni">Início do ciclo (dia 1 de ALPHA/GOLF)</label><input type="date" id="cpIni" value="${esc(C.inicio)}" ${ed ? "" : "disabled"}></div><div><label for="cpDesc">Descrição</label><input id="cpDesc" value="${esc(C.descricao || "")}" ${ed ? "" : "disabled"}></div></div>
      ${desatualizada ? `<p style="color:var(--no)">⚠ A escala de "Minha escala" foi trocada por arquivo depois da última publicação daqui. ${ed ? `<button class="sm" id="cpCarregar">Recarregar da escala publicada</button>` : ""}</p>` : ""}
      ${v.erros.length ? `<p style="color:var(--no);margin-bottom:0"><b>Para publicar, resolva:</b></p><ul style="color:var(--no);margin-top:4px">${v.erros.map(x => `<li>${esc(x)}</li>`).join("")}</ul>` : `<p style="color:var(--ok)">✓ Composição completa.</p>`}
      ${v.avisos.length ? `<details><summary class="mut">${v.avisos.length} aviso(s) (afastados e nomes fora da lista)</summary><ul class="mut">${v.avisos.map(x => `<li>${esc(x)}</li>`).join("")}</ul></details>` : ""}
      ${ed ? `<div class="acts"><button id="cpSalvar" ${sujo ? "" : "disabled"}>Salvar rascunho</button><button class="pri" id="cpPub" ${v.erros.length ? "disabled" : ""}>Publicar em "Minha escala"</button>${sujo ? `<button id="cpDesf">Desfazer alterações</button>` : ""}</div>` : ""}
      <p class="mut" id="cpMsg">${esc(msg)}${DOC && DOC.salvoPor ? ` Última gravação: ${esc(DOC.salvoPor)}${DOC.publicadoEm ? `; publicada em ${new Date(DOC.publicadoEm).toLocaleString("pt-BR")} por ${esc(DOC.publicadoPor || "")}` : ""}.` : ""}</p></div>
      <h3>24x72</h3>${C.pares.map((p, pi) => card(E[pi * 2]) + card(E[pi * 2 + 1])).join("")}
      <h3>12x12x12x60</h3>${E.filter(x => x.regime !== "24x72").map(card).join("")}
      <div class="card"><h3 style="margin-top:0">Fora da escala (${semEscala.length})</h3><p class="mut">Guardas da lista que não estão em nenhuma equipe (administrativo, COI, comando etc.). Para pôr alguém na escala, escolha o nome numa guarnição acima.</p>
      <p>${semEscala.map(p => `${esc(nome(p.matricula))}${p.cargo && window.GMI_GD ? ` <span class="mut">(${esc(GMI_GD.CARGOS[p.cargo] || p.cargo)})</span>` : ""}`).join(" • ") || "—"}</p></div>`;
    t.onclick = clique; t.onchange = mudanca;
  }
  const acha = n => equipes(C).find(e => e.t.n === n);
  function muda(f) { f(); sujo = true; msg = ""; render(); }
  function mudanca(e) {
    const x = e.target, d = x.dataset;
    if (x.id === "cpIni") return muda(() => C.inicio = x.value);
    if (x.id === "cpDesc") return muda(() => C.descricao = x.value);
    if (d.cpesp !== undefined) { if (!podeFixa()) return; return muda(() => C.pares[+d.cpesp].esp = x.value); }
    if (d.cpinsp) return muda(() => acha(d.cpinsp).t.insp = x.value);
    if (d.cpm) { const [n, gi, mi] = d.cpm.split("|"); return muda(() => acha(n).t.gus[+gi].m[+mi] = x.value); }
    if (d.cpfix) { if (!podeFixa()) return; const [n, gi] = d.cpfix.split("|"); return muda(() => acha(n).t.gus[+gi].fixa = x.checked); }
    if (d.cpmov && x.value) {
      const [n, gi] = d.cpmov.split("|"), de = acha(n), para = acha(x.value);
      if (para.regime === "24x72" && para.t.gus.length >= 2) { msg = `${para.t.n} já tem 2 guarnições.`; return render(); }
      return muda(() => { const [g] = de.t.gus.splice(+gi, 1); para.t.gus.push(g); });
    }
  }
  async function clique(e) {
    const b = e.target.closest("button"); if (!b) return; const d = b.dataset;
    if (b.id === "cpCarregar") { if (!ESC || !ESC.json) return; try { C = deEscala(JSON.parse(ESC.json), ref); sujo = true; msg = "Carregada da escala publicada. Confira e salve."; } catch (er) { msg = "Não foi possível ler a escala publicada."; } return render(); }
    if (b.id === "cpVazia") { C = vazia(); sujo = true; return render(); }
    if (b.id === "cpDesf") { sujo = false; try { C = DOC && DOC.json ? JSON.parse(DOC.json) : null; } catch (er) { C = null; } msg = ""; return render(); }
    if (d.cpnova) return muda(() => acha(d.cpnova).t.gus.push({ m: ["", ""], fixa: false }));
    if (d.cpadd) { const [n, gi] = d.cpadd.split("|"); return muda(() => acha(n).t.gus[+gi].m.push("")); }
    if (d.cprm3) { const [n, gi] = d.cprm3.split("|"); return muda(() => acha(n).t.gus[+gi].m.pop()); }
    if (d.cpdel) { const [n, gi] = d.cpdel.split("|"); if (b.dataset.ok !== "1") { b.dataset.ok = "1"; b.textContent = "Confirmar?"; setTimeout(() => { b.dataset.ok = ""; b.textContent = "Remover"; }, 4000); return; } return muda(() => acha(n).t.gus.splice(+gi, 1)); }
    if (b.id === "cpSalvar") return gravar(false);
    if (b.id === "cpPub") return gravar(true);
  }
  async function gravar(publicar) {
    if (!podeEd()) return;
    const v = validar(C, ctx());
    if (publicar && v.erros.length) { msg = "Resolva os itens em vermelho antes de publicar."; return render(); }
    const agora = Date.now(), quem = K.ME.nome || K.ME.email || "";
    const doc = { json: JSON.stringify(C), salvoPor: quem, salvoEm: agora };
    try {
      if (publicar) {
        const D = paraEscala(C, nome);
        await K.db.collection("config").doc("escala").set({ json: JSON.stringify(D), atualizadoEm: agora, atualizadoPor: quem + " (composição)" });
        doc.publicadoEm = agora + 1; doc.publicadoPor = quem;
      }
      await K.db.collection("config").doc("composicao").set(doc, { merge: true });
      sujo = false; msg = publicar ? "Publicada: a tropa já vê a nova escala em \"Minha escala\"." : "Rascunho salvo (ainda não publicado).";
    } catch (er) { msg = "Erro ao gravar: " + (er.code || er.message) + ". Confira as regras do Firestore (COMPOSICAO.md)."; }
    render();
  }
  /* aba Guarnições: "Montar pelo plantão" */
  async function montarDia() {
    const b = document.querySelector("#gPlantao"), data = document.querySelector("#gData").value || GMI.hoje(), err = document.querySelector("#gErr");
    const out = t => { let p = document.querySelector("#gPlMsg"); if (!p) { document.querySelector("#gList").insertAdjacentHTML("beforebegin", `<p class="mut" id="gPlMsg"></p>`); p = document.querySelector("#gPlMsg"); } p.innerHTML = t; };
    const dez = window.GMI_CPDEZ && GMI_CPDEZ.ativo();
    if (!dez && !C) { out("Ainda não há composição da escala. Monte-a na aba Composição."); return; }
    const afN = (n, d) => { const m = window.GMI_GD ? GMI_GD.matDoNome(n) : null; return m && m !== "?" ? afastado(m, d) : null; };
    const r = dez ? GMI_CPDEZ.guarnicoes(data, { afastado: afN }) : guarnicoesDoDia(C, data, ctx());
    if (!r.lista.length) { out(dez ? `Nenhum plantão encontrado em ${GMI.dataBR(data)} (sem escala do mês).` : `Nenhum plantão em ${GMI.dataBR(data)} (a escala começa em ${GMI.dataBR(C.inicio)}).`); return; }
    b.disabled = true;
    try {
      const col = K.db.collection("guarnicoes"); let novas = 0, ja = 0;
      for (const g of r.lista) {
        const ref = col.doc(g.id);
        if ((await ref.get()).exists) { ja++; continue; }
        await ref.set({ ...g.doc, uid: K.ME.uid, lancadoPor: K.ME.nome || "", t: Date.now() }); novas++;
      }
      out(`Plantão de ${GMI.dataBR(data)}: ${esc(r.equipes.join(", "))}. ${novas} guarnição(ões) criada(s)${ja ? `, ${ja} já existia(m)` : ""}. Defina a VTR e o setor de cada uma em Editar.` +
        (r.fora.length ? `<br><span style="color:var(--no)">Fora por afastamento: ${esc(r.fora.join("; "))}.</span>` : ""));
    } catch (er) { out(`<span style="color:var(--no)">Erro: ${esc(er.code || er.message)}</span>`); }
    b.disabled = false;
  }

  return { iniciar, render, onde, validar, paraEscala, deEscala, plantao, guarnicoesDoDia, mapa, vazia, equipes, rotGu };
})();
