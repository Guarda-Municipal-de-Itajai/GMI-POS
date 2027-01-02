/* GMI – Hora extra contingencial pela lista de pontuação (30/12/2026).
   A vaga traz a lista oficial (v.prioridade: [{n, p}] na ordem de quem fez mais hora extra). Na Central, "Reservar pela lista" confere a
   escala de cada um (OS 17, afastamentos, outras horas extras) e reserva as vagas para os primeiros que podem fazer, só entre quem fez hora
   extra (p > 0); empate de pontos: antiguidade. Cada GM tem 24 h para aceitar no app (aceitou = confirmada, pela função do Firebase).
   Quem não aceitar ou recusar sai, e no fim do prazo a vaga abre para os demais (a confirmação segue a antiguidade).
   Firestore: horasextras/{id}.res[uid].{lista, prazo, aceite}, listaEm, listaAte, listaPor, listaPulados, listaFechada. */
window.GMI_HELISTA = (function () {
  "use strict";
  const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const fold = s => String(s || "").toLocaleLowerCase("pt").normalize("NFD").replace(/\p{M}/gu, "").replace(/\s+/g, " ").trim();
  const dh = t => t ? new Date(t).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : "";
  const H24 = 864e5;
  let PREV = {}, K = null, VAG = [], MESES = [], ESC = null, TROCAS = [], USERS = [], PUB = [], AFS = [], ANT = {}, TODAS = [], prev = null, obs = null, pintando = false;
  const gestor = () => K && K.modo !== "guarda";
  const alvo = () => document.querySelector(K.alvo || "#t-he");
  function iniciar(k) {
    if (K) return; K = k; const db = k.db, h = new Date(Date.now() - 3 * 36e5).toISOString().slice(0, 10);
    db.collection("horasextras").where("data", ">=", h).onSnapshot(s => { TODAS = s.docs.map(d => ({ id: d.id, ...d.data() })); VAG = TODAS.filter(v => !v.cancelada && Array.isArray(v.prioridade) && v.prioridade.length); pinta(); }, () => { });
    if (gestor()) {
      db.collection("config").doc("escalaDez").onSnapshot(d => { MESES = window.GMI_FIMPL && GMI_FIMPL.escalas ? GMI_FIMPL.escalas(d.exists ? d.data() : null, null).MESES : []; }, () => { });
      db.collection("config").doc("escala").onSnapshot(d => { try { ESC = d.exists && d.data().json && !(window.GMI && GMI.ESCALA_HIBRIDA === false) ? JSON.parse(d.data().json) : null; } catch (_) { ESC = null; } }, () => { });
      db.collection("config").doc("antiguidade").get().then(d => { ANT = (d.exists && d.data().lista) || {}; }).catch(() => { });
      db.collection("trocasPlantao").where("status", "in", ["aceita", "aprovada"]).onSnapshot(s => { TROCAS = s.docs.map(d => d.data()); }, () => { });
      db.collection("users").get().then(s => { USERS = s.docs.map(d => ({ uid: d.id, ...d.data() })).filter(u => !u.externo && u.nome); }).catch(() => { });
      db.collection("guardas_pub").get().then(s => { PUB = s.docs.map(d => ({ id: d.id, ...d.data() })); }).catch(() => { });
      db.collection("afastamentos").onSnapshot(s => { AFS = s.docs.map(d => d.data()).filter(a => !a.cancelado); }, () => { });
    }
    const t = alvo(); if (t) { obs = new MutationObserver(() => { if (!t.querySelector("#heListaBox")) pinta(); }); obs.observe(t, { childList: true }); }
  }
  /* pessoa da lista -> conta do app, matrícula e nome na escala (pelo nome; nome mais próximo se faltar uma letra) */
  const achaNome = (L, nome, campo) => { const F = L.map(x => fold(x[campo])), f = fold(nome); let i = F.indexOf(f);
    if (i < 0 && window.GMI && GMI.nomeProximo) i = GMI.nomeProximo(F, f);
    if (i < 0) { const a = f.split(" "); i = F.findIndex(q => { const b = q.split(" "); return a.length > 1 && b.length > 1 && b[0] === a[0] && b[b.length - 1] === a[a.length - 1]; }); }
    return i >= 0 ? L[i] : null; };
  const matDe = x => String(x || "").replace(/\D/g, "");
  function pessoa(n) {
    const u = achaNome(USERS, n, "nome"), g = achaNome(PUB, n, "nome") || (u && PUB.find(p => matDe(p.id) === matDe(u.matricula)));
    const mat = matDe((g && g.id) || (u && u.matricula));
    return { n, u, mat, chave: u ? u.uid : mat ? "m" + mat : "", nome: (u && u.nome) || (g && g.nome) || n, nomeEscala: (g && g.nomeGuerra) || "", nic: (g && g.cargo === "nic") || (u && u.role === "nic") };
  }
  const antig = mat => +ANT[matDe(mat)] || 99999;
  const ativas = ["pendente", "confirmada"];
  /* quem pode fazer: afastamento, regras da OS 17 (escala) e outras horas extras */
  function avaliar(v) {
    const L = v.prioridade.map((x, i) => ({ ...x, i })).filter(x => +x.p > 0);
    const P = L.map(x => ({ ...x, ...pessoa(x.n) })).sort((a, b) => b.p - a.p || antig(a.mat) - antig(b.mat) || a.i - b.i);
    const dia2 = new Date(new Date(v.data + "T12:00").getTime() + H24).toISOString().slice(0, 10), longa = window.GMI_HE && GMI_HE.horas(v) > (GMI_HE.REGRAS || {}).maxSeguidas;
    const ja = Object.values(v.res || {}).filter(r => ativas.includes(r.status)).length;
    let livres = Math.max(0, (+v.vagas || 0) - ja); const sel = [], pul = [];
    for (const p of P) {
      if ((v.res || {})[p.chave] && ativas.includes(v.res[p.chave].status)) { pul.push({ ...p, motivo: "já está na vaga" }); continue; }
      if (!p.chave) { pul.push({ ...p, motivo: "não encontrado no sistema (nome ou matrícula)" }); continue; }
      if (p.nic) { pul.push({ ...p, motivo: "NIC (Inteligência): não concorre à contingencial" }); continue; }
      const af = AFS.find(a => matDe(a.matricula) === p.mat && a.inicio <= dia2 && (!a.fim || a.fim >= v.data));
      if (af) { pul.push({ ...p, motivo: "afastado (" + String(af.tipo || "").replace(/_/g, " ") + ")" }); continue; }
      const minhas = TODAS.filter(o => o.id !== v.id && !o.cancelada && o.res && o.res[p.chave] && ativas.includes(o.res[p.chave].status));
      let erros = window.GMI_HE ? GMI_HE.checar(v, { D: ESC, M: MESES, T: TROCAS, nome: p.nomeEscala || p.nome, minhas, agora: null }).erros : [];
      if (longa) erros = erros.filter(e => !/seguidas/.test(e) || minhas.length);   // a própria vaga passa de 12 h: exceção da vaga, não da pessoa
      if (erros.length) { pul.push({ ...p, motivo: erros.join(" ") }); continue; }
      if (livres > 0) { sel.push(p); livres--; } else pul.push({ ...p, motivo: "vagas já preenchidas por quem tem mais pontos", fila: true });
    }
    return { sel, pul, longa, ja };
  }
  function painelGestor(v) {
    const R = Object.entries(v.res || {}).filter(([, r]) => r.lista), ag = Date.now();
    const ocup = Object.values(v.res || {}).filter(r => ativas.includes(r.status)).length, sobra = Math.max(0, (+v.vagas || 0) - ocup);
    const est = r => r.status === "confirmada" ? `<span class="badge he-confirmada">Aceitou · confirmada</span>` : r.status === "desistiu" ? `<span class="badge he-recusada">${r.semResposta ? "Não respondeu em 24 h" : "Recusou"}</span>` : r.aceite ? `<span class="badge he-pendente">Aceitou</span>` : `<span class="badge he-pendente">Aguardando aceite até ${esc(dh(r.prazo))}</span>`;
    return `<div class="card" style="border:2px solid #F2C200;margin-bottom:12px"><h3 style="margin-top:0">Contingencial pela lista de pontuação · ${esc(GMI.dataBR(v.data))}, ${esc(v.inicio)} às ${esc(v.fim)} · ${+v.vagas} vagas</h3>
      <p class="mut" style="margin:0 0 6px">${esc(v.prioridadeFonte || "Lista de pontuação")} (${v.prioridade.filter(x => +x.p > 0).length} fizeram hora extra). Reserva para os primeiros que podem fazer pela escala; quem não fez hora extra não recebe reserva. Cada um tem 24 h para aceitar no app; depois, as vagas que sobrarem abrem para os demais, pela antiguidade.</p>
      ${!v.listaEm ? `<button class="pri" data-hlres="${esc(v.id)}">Conferir a escala e reservar pela lista</button><div data-hlprev="${esc(v.id)}">${PREV[v.id] || ""}</div>`
      : `<p style="margin:4px 0"><b>Reservado em ${esc(dh(v.listaEm))}</b> por ${esc(v.listaPor || "")} · prazo para aceitar: <b>${esc(dh(v.listaAte))}</b>${v.listaEsgotada ? " · <b>lista esgotada: vagas que sobram abertas para todos</b>" : v.listaFechada || ag >= v.listaAte ? " · <b>prazo encerrado: vagas abertas para os demais</b>" : ""}${(v.listaFila || []).length ? ` · ${v.listaFila.length} na fila (entram se alguém recusar)` : ""} · ${sobra} vaga(s) livre(s)</p>
        <div>${R.sort((a, b) => (a[1].ordem || 0) - (b[1].ordem || 0)).map(([, r]) => `<div class="he-it">${esc(r.ordem || "")}º <b>${esc(r.nome)}</b> <span class="mut">${esc(r.mat || "")}${r.semConta ? " · sem conta no app: avisar pelo WhatsApp" : ""}</span> ${est(r)}</div>`).join("")}</div>
        ${(v.listaPulados || []).length ? `<details style="margin-top:6px"><summary class="mut">Não reservados (${v.listaPulados.length})</summary>${v.listaPulados.map(p => `<div class="mut" style="font-size:12.5px">• ${esc(p.n)}: ${esc(p.motivo)}</div>`).join("")}</details>` : ""}`}
      </div>`;
  }
  function painelGuarda(v) {
    const r = (v.res || {})[K.ME.uid]; if (!r || !r.lista) return "";
    if (r.status === "pendente" && !r.aceite && Date.now() < r.prazo) return `<div class="card" style="border:2px solid #EA580C;margin-bottom:12px"><div style="font-size:12px;font-weight:800;color:#C2410C">VAGA RESERVADA PARA VOCÊ</div>
      <h3 style="margin:4px 0">Hora extra contingencial · ${esc(GMI.dataBR(v.data))}, ${esc(v.inicio)} às ${esc(v.fim)}</h3>
      <p class="mut" style="margin:0 0 8px">Você está em ${esc(r.ordem)}º na lista de pontuação (quem fez mais hora extra) e a escala permite. ${esc(v.missao || "")}${v.local ? " · " + esc(v.local) : ""}. <b>Aceite até ${esc(dh(r.prazo))}</b>; sem resposta, a vaga vai para outro guarda.</p>
      <div style="display:flex;gap:8px"><button class="ok" data-hlok="${esc(v.id)}" style="flex:1;min-height:48px">Aceito</button><button data-hlno="${esc(v.id)}" style="flex:1;min-height:48px">Não quero</button></div></div>`;
    if (r.status === "pendente" && r.aceite) return `<div class="card" style="margin-bottom:12px"><b style="color:#15803D">✓ Você aceitou a hora extra de ${esc(GMI.dataBR(v.data))}</b> <span class="mut">(confirmando…)</span></div>`;
    return "";
  }
  function pinta() {
    const t = K && alvo(); if (!t) return;
    const h = VAG.map(v => gestor() ? painelGestor(v) : painelGuarda(v)).join("");
    let box = t.querySelector("#heListaBox"); if (!box) { box = document.createElement("div"); box.id = "heListaBox"; t.prepend(box); }
    if (box.innerHTML !== h) box.innerHTML = h;
    box.querySelectorAll("[data-hlres]").forEach(b => b.onclick = () => previa(b.dataset.hlres));
    box.querySelectorAll("[data-hlok]").forEach(b => b.onclick = () => responder(b.dataset.hlok, true, b));
    box.querySelectorAll("[data-hlno]").forEach(b => b.onclick = () => responder(b.dataset.hlno, false, b));
    box.querySelectorAll("[data-hlconf]").forEach(b => b.onclick = e => reservar(b.dataset.hlconf, e));
  }
  function previa(id) {
    const v = VAG.find(x => x.id === id), out = document.querySelector(`[data-hlprev="${id}"]`); if (!v || !out) return;
    if (!USERS.length || !MESES.length) { PREV[id] = '<p class="mut">Carregando a escala e os guardas… toque de novo em alguns segundos.</p>'; pinta(); return; }
    const A = avaliar(v); AVAL[id] = A;
    PREV[id] = `<div style="margin-top:8px">${A.longa ? `<p class="mut">A vaga tem ${GMI_HE.horas(v)}h, acima das ${GMI_HE.REGRAS.maxSeguidas}h da OS 17 (art. 5º): tratado como exceção da própria vaga.</p>` : ""}
      <b>Recebem a reserva (${A.sel.length} de ${(+v.vagas || 0) - A.ja}):</b>${A.sel.map((p, i) => `<div class="he-it">${i + 1}º <b>${esc(p.nome)}</b> <span class="mut">${esc(String(p.p).replace(".", ","))} pts${p.u ? "" : " · sem conta no app"}</span></div>`).join("") || '<p class="mut">Ninguém.</p>'}
      ${A.pul.filter(p => !p.fila).length ? `<b>Não podem (escala ou afastamento):</b>${A.pul.filter(p => !p.fila).map(p => `<div class="mut" style="font-size:12.5px">• ${esc(p.nome)}: ${esc(p.motivo)}</div>`).join("")}` : ""}
      ${A.sel.length < (+v.vagas || 0) - A.ja ? `<p class="mut">Sobram ${(+v.vagas || 0) - A.ja - A.sel.length} vaga(s): ficam para depois do prazo, abertas aos demais pela antiguidade.</p>` : ""}
      <button class="ok" data-hlconf="${esc(id)}">Reservar e avisar (24 h para aceitar)</button></div>`;
    pinta();
  }
  const AVAL = {};
  async function reservar(id, e) {
    const A = AVAL[id]; if (!A) return;
    e.target.disabled = true; const ag = Date.now(), ate = ag + H24, upd = { listaEm: ag, listaAte: ate, listaPor: K.ME.nome || "", listaPulados: A.pul.filter(p => !p.fila).map(p => ({ n: p.nome, motivo: String(p.motivo).slice(0, 200) })),
      listaFila: A.pul.filter(p => p.fila).map(p => ({ chave: p.chave, nome: p.nome, mat: p.mat, nomeEscala: p.nomeEscala, p: p.p, semConta: !p.u })) };
    A.sel.forEach((p, i) => { upd["res." + p.chave] = { mat: p.mat, nome: p.nome, nomeEscala: p.nomeEscala, desarmado: false, status: "pendente", t: ag, lista: true, ordem: i + 1, pontos: p.p, prazo: ate, por: K.ME.nome || "", semConta: !p.u }; });
    try { await K.db.collection("horasextras").doc(id).update(upd); delete PREV[id]; } catch (err) { e.target.disabled = false; alert("Não foi possível: " + (err.code || err.message)); }
  }
  async function responder(id, sim, b) {
    const v = VAG.find(x => x.id === id), u = K.ME.uid, r = v && (v.res || {})[u]; if (!r) return;
    if (!sim && !confirm("Não quer esta hora extra? A vaga vai para o próximo da lista.")) return;
    b.disabled = true;
    try { await K.db.collection("horasextras").doc(id).update({ ["res." + u]: sim ? { ...r, aceite: Date.now() } : { ...r, status: "desistiu", em: Date.now(), recusouLista: true } }); }
    catch (e) { b.disabled = false; alert("Não foi possível: " + (e.code === "unavailable" ? "sem internet." : (e.code || e.message))); }
  }
  return { iniciar, avaliar };
})();
