/* GMI – fim do plantão pela escala (ver FIMPLANTAO.md)
   Problema: GMs foram para casa com o turno aberto e a localização ligada.
   Ao iniciar ou retomar o serviço, o app calcula a hora em que o plantão do GM termina:
     1) escala mensal no modelo antigo (config/escalaDez: campo json = dezembro de 2026; meses.AAAA-MM = meses seguintes);
     2) escala nova publicada (config/escala, híbrida 24x72 + 12x12x12x60), só nos dias que nenhum mês do modelo antigo cobre;
     3) hora extra confirmada (horasextras, reserva do próprio GM) logo em seguida ao plantão, ou a própria hora extra;
     4) sem nada disso: o GM informa a hora de término do serviço.
   Avisos: 30 min antes; no fim (tela cheia, som e vibração, e notificação do Android); repete a cada 15 min.
   Se ninguém responder em 60 min depois do fim, a localização é PAUSADA (o turno continua aberto para ser encerrado)
   e a Central fica sabendo. "Continuo em serviço" prorroga com o motivo (ocorrência, hora extra, rendição…).
   No APK 1.0.25 ou mais novo, o próprio serviço de localização do Android também avisa e pausa, mesmo com o app congelado.
   As regras de dia/horário são as mesmas de escaladez.js e escala.html (se mudar lá, mude aqui).
   Nenhum nome fica neste arquivo. */
window.GMI_FIMPL = (function () {
  "use strict";
  const AVISO_ANTES = 30, REPETE = 15, PAUSA = 60;   // minutos
  const p2 = n => String(n).padStart(2, "0");
  const fold = s => String(s || "").toLocaleLowerCase("pt").normalize("NFD").replace(/\p{M}/gu, "").replace(/\(.*?\)/g, "").replace(/^gm\.?\s+/, "").replace(/\s+/g, " ").trim();
  /* relógio de Itajaí (UTC-3, sem horário de verão): "minutos locais" contados como se fossem UTC */
  const locMin = ms => Math.floor(ms / 6e4) - 180;
  const msDe = m => (m + 180) * 6e4;
  const minDe = (iso, h, m) => { const [y, mo, d] = iso.split("-").map(Number); return Date.UTC(y, mo - 1, d, h || 0, m || 0) / 6e4; };
  const isoDe = m => new Date(m * 6e4).toISOString().slice(0, 10);
  const hh = ms => { const d = new Date(locMin(ms) * 6e4); return p2(d.getUTCHours()) + "h" + (d.getUTCMinutes() ? p2(d.getUTCMinutes()) : ""); };
  const diaTxt = ms => { const d = new Date(locMin(ms) * 6e4); return p2(d.getUTCDate()) + "/" + p2(d.getUTCMonth() + 1); };

  /* ---------- 1) dezembro (mesmas regras de escaladez.js) ---------- */
  function janelasDez(D, nome, de, ate) {
    const f = fold(nome); if (!f || !D || !D.equipes) return [];
    let P = [];   // 31/12/2026: o mesmo guarda pode estar em duas equipes no mês (troca com "ate" e "desde")
    for (const [eq, ms] of Object.entries(D.equipes)) for (const m of ms) if (m.n === nome || fold(m.n) === f) P.push({ eq, m });
    if (!P.length && window.GMI && GMI.nomeProximo) { const T = Object.entries(D.equipes).flatMap(([eq, ms]) => ms.map(m => ({ eq, m }))), i = GMI.nomeProximo(T.map(x => fold(x.m.n)), f); if (i >= 0) P = T.filter(x => fold(x.m.n) === fold(T[i].m.n)); }   // nome com uma letra diferente
    if (!P.length) return [];
    const vale = (m, dm) => { const s = new Date(dm * 6e4).toISOString().slice(0, 10); return !(m.desde && s < m.desde) && !(m.ate && s > m.ate); };
    const L = [], ini = minDe(D.inicio), fimD = minDe(D.fim);
    for (let dm = Math.floor(de / 1440) * 1440 - 1440; dm <= ate; dm += 1440) {
      if (dm < ini || dm > fimD) continue;
      const i = ((Math.round((dm - ini) / 1440) % 4) + 4) % 4, t24 = D.ciclo24[i], t12 = D.ciclo12[i], ref = (D.reforcadaDias || []).includes(t24);
      for (const p of P) { if (!vale(p.m, dm)) continue;
      const eq = p.eq, ch = p.m.f === "insp" || p.m.f === "coi" || p.m.h7 === true;   // h7: entra às 07h (marcado na Composição)
      if (["ALPHA", "BRAVO", "CHARLIE", "DELTA"].includes(eq) && t24 === eq) L.push([dm + (ch ? 7 : 8) * 60, dm + (ch ? 31 : 32) * 60]);
      if ((eq === "ECHO" || eq === "FOX") && t12.split(" ")[0] === eq) L.push([dm + 420, dm + 1140]);
      if (eq === "REFORCADA" && ref) L.push([dm + 780, dm + 1500]); }
    }
    return L;
  }
  /* ---------- 2) escala publicada (mesmas regras de escala.html e horasextras.js) ---------- */
  function janelasEsc(D, nome, de, ate) {
    const f = fold(nome); if (!f || !D) return [];
    let p = null;
    (D.PAIRS || []).forEach((par, pi) => [["a", 6], ["b", 8]].forEach(([l, ent]) => { const t = par[l]; if (!p && t && (fold(t.i) === f || (t.g || []).flat().some(x => fold(x) === f))) p = { kind: 24, pi, ent }; }));
    (D.XT || []).forEach((t, xi) => { if (!p && (t.g || []).flat().some(x => fold(x) === f)) p = { kind: 12, xi }; });
    if (!p) return [];
    const base = minDe(D.inicio || "2027-01-01"), L = [];
    for (let n = Math.floor((de - base) / 1440) - 1; n <= Math.floor((ate - base) / 1440) + 1; n++) {
      if (n < 0) continue; const md = ((n % 4) + 4) % 4;
      if (p.kind === 24 && md === p.pi) L.push([base + n * 1440 + p.ent * 60, base + (n + 1) * 1440 + p.ent * 60]);
      if (p.kind === 12 && (md < 2 ? 0 : 1) === p.xi) L.push([base + n * 1440 + 780, base + n * 1440 + 1500]);
    }
    return L;
  }
  /* ---------- 3) horas extras confirmadas do próprio GM ---------- */
  function janelaHE(v) { const [h1, m1] = String(v.inicio || "0:0").split(":").map(Number), [h2, m2] = String(v.fim || "0:0").split(":").map(Number); const a = minDe(v.data, h1, m1); let b = minDe(v.data, h2, m2); if (b <= a) b += 1440; return [a, b]; }

  /* escalas a partir dos documentos config/escalaDez (meses do modelo antigo) e config/escala (híbrida) */
  function escalas(MD, ED) {
    const MESES = []; if (MD) { try { if (MD.json) MESES.push(JSON.parse(MD.json)); } catch (e) { } for (const v of Object.values(MD.meses || {})) try { MESES.push(JSON.parse(v)); } catch (e) { } }
    let ES = null; try { ES = ED && ED.json ? JSON.parse(ED.json) : (ED && ED.PAIRS ? ED : null); } catch (e) { }
    if (window.GMI && GMI.ESCALA_HIBRIDA === false) ES = null;   // híbrida não confirmada: não vale
    return { MESES: window.GMI && GMI.projetarEscalas ? GMI.projetarEscalas(MESES) : MESES, ES };
  }
  const NM = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
  /* plantões ordinários (sem horas extras) de quem tem um destes nomes, entre de e ate (minutos locais): [[início, fim, fonte]].
     O mês do modelo antigo vale nos dias que cobre; a escala híbrida, nos demais. Usado também pelas horas extras (horasextras.js). */
  function plantoesNomes(MESES, ES, nomes, de, ate) {
    const J = [], cands = [...new Set((nomes || []).filter(Boolean))];
    for (const D of MESES || []) for (const n of cands) { const L = janelasDez(D, n, de, ate); if (L.length) { L.forEach(j => J.push([j[0], j[1], "escala de " + NM[+String(D.inicio).slice(5, 7) - 1]])); break; } }
    const cobre = iso => (MESES || []).some(D => D.inicio <= iso && iso <= D.fim);   // dia com escala do modelo antigo: a híbrida não vale
    for (const n of cands) { const L = janelasEsc(ES, n, de, ate).filter(j => !cobre(isoDe(j[0]))); if (L.length) { L.forEach(j => J.push([j[0], j[1], "escala"])); break; } }
    return J.sort((a, b) => a[0] - b[0]);
  }
  /* o nome aparece em alguma escala? (equipe, para mostrar) */
  function equipeDe(MESES, ES, nome, iso) {
    const f = fold(nome); if (!f) return "";
    /* 30/12/2026: com a data (hora extra de janeiro), olha primeiro a escala do mês dessa data */
    const LM = (MESES || []).slice().sort((x, y) => (iso && String(y.inicio).slice(0, 7) === iso.slice(0, 7)) - (iso && String(x.inicio).slice(0, 7) === iso.slice(0, 7)));
    for (const D of LM) { const A = Object.entries(D.equipes || {}).filter(([, ms]) => ms.some(m => m.n === nome || fold(m.n) === f)); if (!A.length) continue;
      const B = iso ? A.filter(([, ms]) => ms.some(m => (m.n === nome || fold(m.n) === f) && !(m.desde && iso < m.desde) && !(m.ate && iso > m.ate))) : A;   // troca de equipe no mês
      return (B[0] || A[0])[0] + " (" + NM[+String(D.inicio).slice(5, 7) - 1] + ")"; }
    if (window.GMI && GMI.nomeProximo) for (const D of LM) { const T = Object.entries(D.equipes || {}).flatMap(([eq, ms]) => ms.map(m => ({ eq, n: fold(m.n) }))), i = GMI.nomeProximo(T.map(x => x.n), f);
      if (i >= 0) return T[i].eq + " (" + NM[+String(D.inicio).slice(5, 7) - 1] + ")"; }
    if (ES) { for (const par of ES.PAIRS || []) for (const l of ["a", "b"]) { const t = par[l]; if (t && (fold(t.i) === f || (t.g || []).flat().some(x => fold(x) === f))) return t.n || "escala"; }
      for (const t of ES.XT || []) if ((t.g || []).flat().some(x => fold(x) === f)) return t.n || "escala"; }
    return "";
  }
  /* calcula { ini, fim (ms), fonte, txt } para um serviço iniciado em t (ms), ou null */
  async function calcular(db, ME, t) {
    const m0 = locMin(t), J = await janelas(db, ME, m0 - 1440, m0 + 1440);
    /* janela em que o serviço começou (aceita iniciar até 3 h antes da hora de entrada) */
    let w = J.find(j => m0 >= j[0] - 180 && m0 < j[1]); if (!w) return null;
    w = w.slice(); let fonte = w[2];
    for (const j of J) if (j[0] > w[0] && j[0] <= w[1] + 60 && j[1] > w[1]) { w[1] = j[1]; fonte += " + " + j[2]; }   // hora extra emendada
    return { ini: msDe(w[0]), fim: msDe(w[1]), fonte };
  }
  /* todas as janelas de serviço do GM entre de e ate (minutos locais): escala do mês, escala publicada e horas extras confirmadas */
  async function janelas(db, ME, de, ate) {
    const J = [];
    const nomes = [ME.escalaNome];
    try { const f = await db.collection("guardas").where("uid", "==", ME.uid).limit(1).get(); if (!f.empty) { const g = f.docs[0].data(); nomes.push(g.nomeGuerra, g.nome); } } catch (e) { }
    try { nomes.push(localStorage.getItem("gmi_escdez_nome")); const s = JSON.parse(localStorage.getItem("minhaEscalaGM." + ME.uid) || "{}"); nomes.push(s.nm); } catch (e) { }
    const cands = [...new Set(nomes.filter(Boolean))];
    const doc = async id => { try { const d = await db.collection("config").doc(id).get(); return d.exists ? d.data() : null; } catch (e) { return null; } };
    const [MD, ED] = await Promise.all([doc("escalaDez"), doc("escala")]);
    const { MESES, ES } = escalas(MD, ED);
    plantoesNomes(MESES, ES, cands, de, ate).forEach(j => J.push(j));
    try {
      const dias = []; for (let d = Math.floor(de / 1440) * 1440 - 1440; d <= ate && dias.length < 10; d += 1440) dias.push(isoDe(d));
      const q = await db.collection("horasextras").where("data", "in", dias).get();
      q.docs.forEach(d => { const v = d.data(), r = v.res && v.res[ME.uid]; if (!v.cancelada && r && r.status === "confirmada") { const j = janelaHE(v); if (j[1] > de && j[0] < ate) J.push([j[0], j[1], "hora extra"]); } });
    } catch (e) { }
    return J.sort((a, b) => a[0] - b[0]);
  }

  /* ---------- lembrete de plantão sem turno iniciado (tela inicial do app) ----------
     Pela escala do mês, pela escala publicada e pelas horas extras confirmadas: se o GM está de plantão agora (de
     10 min depois da entrada até 1 h antes do fim) e não iniciou o turno, mostra um cartão e, uma vez por plantão, uma janela com "Iniciar turno".
     No APK, também agenda notificações para os próximos 7 dias (10 min e 40 min depois da entrada), que tocam com o app fechado;
     ao iniciar o turno, as notificações do plantão em curso são canceladas. */
  const IDS_PL = Array.from({ length: 28 }, (_, i) => 7301 + i);
  let LC = null, LT = null, LJ = [];
  const PL_DEPOIS = 10;   // o aviso começa 10 min depois da hora de entrada (os GMs não chegam antes)
  function plantaoAgora(ag) { const m = locMin(ag || Date.now()); return LJ.find(j => m >= j[0] + PL_DEPOIS && m < j[1] - 60) || null; }
  async function lembrete(ctx) {
    LC = ctx; clearInterval(LT);
    const U = ctx.U(), m0 = locMin(Date.now());
    try { LJ = await janelas(ctx.db, { ...U, uid: U.uid }, m0 - 1440, m0 + 8 * 1440); } catch (e) { LJ = []; }
    // junta hora extra emendada no plantão
    const M = []; for (const j of LJ) { const u = M[M.length - 1]; if (u && j[0] <= u[1] + 60) { u[1] = Math.max(u[1], j[1]); u[2] += " + " + j[2]; } else M.push(j.slice()); } LJ = M;
    await agendarLembretes();
    const checa = () => { if (ctx.temTurno()) { clearInterval(LT); return; } const j = plantaoAgora(); ctx.render(); if (!j) return;
      const k = "gmiPlAviso_" + U.uid + "_" + j[0]; let visto = false; try { visto = !!localStorage.getItem(k); localStorage.setItem(k, "1"); } catch (e) { }
      if (!visto) janelaLembrete(j); };
    checa(); LT = setInterval(checa, 5 * 6e4);
  }
  function txtPl(j) { const a = msDe(j[0]), b = msDe(j[1]); return `${j[2].charAt(0).toUpperCase() + j[2].slice(1)}: ${diaTxt(a)} ${hh(a)} às ${isoDe(j[1]) !== isoDe(j[0]) ? diaTxt(b) + " " : ""}${hh(b)}`; }
  function janelaLembrete(j) {
    estilo(); const m = document.createElement("div"); m.className = "modal on"; m.id = "mPlLemb";
    m.innerHTML = `<div class="box" style="max-width:440px"><div style="font-size:30px">⏰</div><h2 style="margin:4px 0 6px">Você está de plantão</h2>
      <p style="margin:0 0 4px;font-weight:700">${LC.esc(txtPl(j))}</p><p class="mut" style="margin:0 0 12px">O turno ainda não foi iniciado: sem ele o GPS não grava o trajeto e a viatura não aparece na Central.</p>
      <button style="width:100%;min-height:50px" id="plIni">Iniciar turno agora</button><button class="sec" style="width:100%;margin-top:8px" id="plDep">Depois</button></div>`;
    document.body.appendChild(m);
    m.querySelector("#plIni").onclick = () => { m.remove(); LC.iniciarTurno(); };
    m.querySelector("#plDep").onclick = () => m.remove();
  }
  /* 29/12: fora do plantão, a tela inicial mostra o próximo plantão e a próxima hora extra confirmada (da escala e das reservas) */
  function cartaoProximo(el) {
    const m = locMin(Date.now()), prox = LJ.filter(j => j[0] > m).slice(0, 2); const old = el.querySelector("#plProx"); if (old) old.remove(); if (!prox.length) return;
    const c = document.createElement("div"); c.className = "card"; c.id = "plProx"; c.style.cssText = "display:flex;gap:12px;align-items:center;padding:12px 14px";
    const falta = j => { const d = j[0] - m, h = Math.floor(d / 60); return h >= 48 ? `em ${Math.round(h / 24)} dias` : h >= 1 ? `em ${h} h${d % 60 ? " " + (d % 60) + " min" : ""}` : `em ${d} min`; };
    c.innerHTML = `<div style="font-size:26px" aria-hidden="true">📅</div><div style="flex:1;min-width:0"><div style="font-size:12px;font-weight:800;color:var(--mut,#5b6884);letter-spacing:.04em">PRÓXIMO${prox.length > 1 ? "S" : ""} NA SUA ESCALA</div>
      ${prox.map(j => `<div style="font-weight:700;margin-top:2px">${LC.esc(txtPl(j))} <span class="mut" style="font-weight:500;font-size:13px">(${falta(j)})</span></div>`).join("")}</div>`;
    el.prepend(c);
  }
  function cartaoLembrete(el) {
    if (!LC || LC.temTurno() || !el) return; const j = plantaoAgora(); if (!j) { cartaoProximo(el); return; } { const o = el.querySelector("#plProx"); if (o) o.remove(); }
    const c = document.createElement("div"); c.className = "card"; c.id = "plCard"; c.style.cssText = "border:2px solid #d97706;background:#FFF7E6";
    c.innerHTML = `<div style="font-size:12px;font-weight:800;color:#b45309">VOCÊ ESTÁ DE PLANTÃO</div><div style="font-size:16px;font-weight:800;margin:2px 0">${LC.esc(txtPl(j))}</div>
      <div class="mut" style="font-size:13px;margin-bottom:8px">Inicie o turno para o GPS gravar o trajeto.</div><button style="width:100%" data-plini="1">Iniciar turno</button>`;
    const old = el.querySelector("#plCard"); if (old) old.remove(); el.prepend(c);
  }
  document.addEventListener("click", e => { if (LC && e.target.closest("[data-plini]")) LC.iniciarTurno(); });
  async function agendarLembretes() {
    const LN = LC && LC.LN && LC.LN(); if (!LN) return;
    try { await LN.cancel({ notifications: IDS_PL.map(id => ({ id })) }); } catch (e) { }
    try { await LN.createChannel({ id: "gmi_plantao", name: "Plantão", description: "Lembra de iniciar o turno quando o plantão começa", importance: 5, visibility: 1, vibration: true }); } catch (e) { }
    const ag = Date.now(), L = []; let i = 0;
    for (const j of LJ) { const a = msDe(j[0]); for (const [d, t] of [[PL_DEPOIS, "Plantão começou: inicie o turno"], [PL_DEPOIS + 30, "Turno ainda não iniciado"]]) { const at = a + d * 6e4; if (at > ag + 60e3 && at < msDe(j[1]) && i < IDS_PL.length) L.push({ id: IDS_PL[i++], title: t, body: txtPl(j) + ". Abra o GMI e toque em “Iniciar turno” para o GPS gravar o trajeto.", channelId: "gmi_plantao", schedule: { at: new Date(at), allowWhileIdle: true }, autoCancel: true, extra: { tipo: "plantao", ini: j[0] } }); } }
    if (L.length) try { await LN.schedule({ notifications: L }); } catch (e) { }
  }
  /* turno iniciado: cancela os lembretes do plantão em curso (os dos próximos plantões ficam) */
  async function turnoIniciado() {
    const LN = LC && LC.LN && LC.LN(); clearInterval(LT); if (!LN) return; const m = locMin(Date.now());
    try { const p = await LN.getPending(); const ids = (p.notifications || []).filter(n => IDS_PL.includes(+n.id) && n.extra && (+n.extra.ini) <= m + 240).map(n => ({ id: +n.id })); if (ids.length) await LN.cancel({ notifications: ids }); } catch (e) { }
  }

  /* ---------- no app ---------- */
  let K = null, tick = null;
  const S = () => K && K.S();
  function estilo() {
    if (document.getElementById("fpCss")) return;
    const st = document.createElement("style"); st.id = "fpCss";
    st.textContent = `#mFimPl .box{max-width:460px} #mFimPl h2{margin:0 0 6px;font-size:22px} .fpOps{display:grid;gap:8px;margin-top:12px} .fpOps button{min-height:52px;font-size:16px}
      .fpCard{border-left:5px solid var(--warn,#e8a317)} .fpCard.fora{border-left-color:var(--no,#c0392b);background:rgba(192,57,43,.08)}`;
    document.head.appendChild(st);
    const m = document.createElement("div"); m.className = "modal full"; m.id = "mFimPl";
    m.innerHTML = `<div class="box"><h2 id="fpTit"></h2><p id="fpTxt" style="font-size:16px"></p><div class="fpOps" id="fpOps"></div><p class="mut" id="fpErr"></p></div>`;
    document.body.appendChild(m);
  }
  function opsPrincipais() {
    return `<button class="no" data-fp="enc">Encerrar o serviço agora</button><button data-fp="mais">Continuo em serviço</button>`;
  }
  function opsMotivo() {
    return ["Ocorrência em andamento", "Hora extra", "Aguardando rendição", "Retornando à base", "A escala está errada"].map(t => `<button data-fpm="${t}">${t}</button>`).join("") +
      `<button class="mut" data-fp="volta">Voltar</button>`;
  }
  function abrir(modo) {
    const s = S(); if (!s || s.fim || !s.fimPl) return; estilo();
    const fim = s.fimPl.fim, atras = Math.max(0, Math.round((Date.now() - fim) / 6e4));
    document.getElementById("fpTit").textContent = s.fimPl.pausado ? "Localização pausada" : "Seu plantão terminou às " + hh(fim);
    document.getElementById("fpTxt").innerHTML = s.fimPl.pausado
      ? `O plantão terminou às <b>${hh(fim)}</b> e ninguém respondeu ao aviso, então o GMI parou de enviar a localização. Se ainda está em serviço, toque em <b>Continuo em serviço</b>. Se não, encerre o serviço.`
      : `VTR ${K.esc(s.viatura)}: o plantão terminou${atras ? " há " + atras + " min" : ""} (${K.esc(s.fimPl.fonte)}), mas o serviço continua aberto e a localização ligada.<br><br><b>Se está indo para casa, encerre o serviço agora.</b> Sem resposta, a localização será pausada às ${hh(fim + PAUSA * 6e4)}.`;
    document.getElementById("fpOps").innerHTML = modo === "motivo" ? opsMotivo() : opsPrincipais();
    document.getElementById("fpErr").textContent = modo === "motivo" ? "Por que o serviço continua? O plantão será prorrogado por 1 hora." : "";
    document.getElementById("mFimPl").classList.add("on");
  }
  const fechar = () => { const m = document.getElementById("mFimPl"); if (m) m.classList.remove("on"); };
  async function notifica(id, titulo, texto, quando) {
    const LN = K.LN(); if (!LN) return;
    try { await LN.createChannel({ id: "gmi_fimpl", name: "Fim do plantão", description: "Avisa quando o plantão termina e o serviço continua aberto", importance: 5, visibility: 1, vibration: true, lights: true }); } catch (e) { }
    try { await LN.schedule({ notifications: [{ id, title: titulo, body: texto, channelId: "gmi_fimpl", schedule: { at: new Date(quando), allowWhileIdle: true }, autoCancel: true }] }); } catch (e) { }
  }
  const IDS = [7201, 7202, 7203, 7204, 7205];
  async function desagendar() { const LN = K && K.LN(); if (!LN) return; try { await LN.cancel({ notifications: IDS.map(id => ({ id })) }); } catch (e) { } }
  /* agenda no Android (toca mesmo com o app fechado ou congelado) */
  async function agendar() {
    const s = S(); await desagendar(); if (!s || s.fim || !s.fimPl) return;
    const f = s.fimPl.fim, ag = Date.now(), v = `VTR ${s.viatura}`;
    const L = [[IDS[0], f - AVISO_ANTES * 6e4, "Plantão termina às " + hh(f), `${v}: lembre de encerrar o serviço no GMI antes de ir para casa.`],
      [IDS[1], f, "Plantão terminou: encerre o serviço", `${v}: o plantão terminou às ${hh(f)}. Se está indo para casa, encerre o serviço no GMI agora.`],
      [IDS[2], f + 15 * 6e4, "Serviço ainda aberto", `${v}: o plantão terminou às ${hh(f)} e a localização continua ligada. Toque para encerrar.`],
      [IDS[3], f + 30 * 6e4, "Serviço ainda aberto", `${v}: plantão terminado há 30 min. Toque para encerrar ou informar que continua em serviço.`],
      [IDS[4], f + PAUSA * 6e4, "Localização pausada", `${v}: o plantão terminou às ${hh(f)} e ninguém respondeu. A localização foi pausada; abra o GMI para encerrar.`]];
    for (const [id, at, t, x] of L) if (at > ag + 5000) await notifica(id, t, x, at);
    /* serviço nativo do Android (APK 1.0.25+): avisa e pausa mesmo com o app congelado */
    try { const GN = K.GN(); if (GN && GN.fimPlantao) await GN.fimPlantao({ ate: f, pausaMin: PAUSA, texto: hh(f) }); } catch (e) { }
  }
  async function definir(r, motivo) {
    const s = S(); if (!s || s.fim) return;
    s.fimPl = { ...r, avisos: 0, ultAviso: 0, pausado: false, ...(motivo ? { motivo } : {}) }; K.save();
    K.grava({ fimPrevisto: r.fim, fimFonte: r.fonte, fimMotivo: motivo || "", pausaFimPlantao: null });
    agendar(); K.render();
  }
  /* chamado ao iniciar ou retomar o serviço */
  async function iniciar(ctx) {
    K = ctx; estilo();
    const s = S(); if (!s || s.fim) return;
    if (!s.fimPl) {
      let r = null; try { r = await calcular(K.db, K.U(), s.inicio); } catch (e) { }
      if (!S() || S().fim) return;
      if (r) await definir(r); else perguntar();
    } else agendar();
    clearInterval(tick); tick = setInterval(verificar, 30000); verificar();
  }
  /* sem escala encontrada: o GM informa até que horas vai o serviço */
  function perguntar() {
    const s = S(); if (!s) return; estilo();
    const ini = locMin(s.inicio), dia0 = Math.floor(ini / 1440) * 1440;
    const ops = [[7, 0], [8, 0], [13, 0], [19, 0], [1, 0], [6, 0]].map(([h]) => { let m = dia0 + h * 60; while (m <= ini + 30) m += 1440; return m; })
      .filter((m, i, a) => a.indexOf(m) === i && m - ini <= 26 * 60).sort((a, b) => a - b);
    document.getElementById("fpTit").textContent = "Até que horas vai o seu serviço?";
    document.getElementById("fpTxt").textContent = "Não encontrei o seu plantão de agora na escala. Informe a hora de término: o GMI avisa no fim para você não ir para casa com a localização ligada.";
    document.getElementById("fpOps").innerHTML = ops.map(m => `<button data-fph="${m}">${hh(msDe(m))}${isoDe(m) !== isoDe(ini) ? " de " + diaTxt(msDe(m)) : ""}</button>`).join("") +
      `<label class="mut" style="margin-top:6px">Outro horário <input type="time" id="fpOutro" style="width:100%"></label><button data-fp="outro">Confirmar outro horário</button>`;
    document.getElementById("fpErr").textContent = "";
    document.getElementById("mFimPl").classList.add("on");
  }
  function verificar() {
    const s = S(); if (!s || s.fim || !s.fimPl) return;
    const f = s.fimPl.fim, ag = Date.now(), p = s.fimPl;
    if (ag >= f - AVISO_ANTES * 6e4 && ag < f && !p.antes) { p.antes = 1; K.save(); K.toast(`Seu plantão termina às ${hh(f)}. Lembre de encerrar o serviço antes de ir para casa.`); }
    if (ag < f) return;
    if (!p.pausado && ag >= f + PAUSA * 6e4) {
      p.pausado = ag; K.save(); K.pausar();
      K.grava({ pausaFimPlantao: ag }); K.evento("fim_plantao_pausa", { fimPrevisto: f, fonte: p.fonte, minutos: Math.round((ag - f) / 6e4) });
      K.bipe(); abrir(); return;
    }
    if (p.pausado) return;
    if (ag - (p.ultAviso || 0) >= REPETE * 6e4 - 5000) {
      p.ultAviso = ag; p.avisos = (p.avisos || 0) + 1; K.save();
      if (p.avisos === 1) K.evento("fim_plantao", { fimPrevisto: f, fonte: p.fonte });
      try { navigator.vibrate && navigator.vibrate([600, 200, 600, 200, 600]); } catch (e) { }
      if (document.visibilityState === "visible") K.bipe();
      abrir();
    }
  }
  /* cliques do aviso */
  document.addEventListener("click", async e => {
    const b = e.target.closest("#mFimPl [data-fp],#mFimPl [data-fpm],#mFimPl [data-fph]"); if (!b || !K) return;
    const s = S(); if (!s) return fechar();
    if (b.dataset.fph) { const m = +b.dataset.fph; fechar(); await definir({ ini: s.inicio, fim: msDe(m), fonte: "informado pelo GM" }); return; }
    const a = b.dataset.fp;
    if (a === "outro") {
      const v = (document.getElementById("fpOutro") || {}).value; if (!v) { document.getElementById("fpErr").textContent = "Escolha o horário."; return; }
      const [h, mi] = v.split(":").map(Number), ini = locMin(s.inicio); let m = Math.floor(ini / 1440) * 1440 + h * 60 + mi; while (m <= ini) m += 1440;
      fechar(); await definir({ ini: s.inicio, fim: msDe(m), fonte: "informado pelo GM" }); return;
    }
    if (a === "enc") { fechar(); K.encerrar(); return; }
    if (a === "mais") { abrir("motivo"); return; }
    if (a === "volta") { abrir(); return; }
    if (b.dataset.fpm) {
      const mot = b.dataset.fpm, era = s.fimPl, novo = Math.max(Date.now(), era.fim) + 60 * 6e4, pausado = !!era.pausado;
      fechar(); await definir({ ini: era.ini, fim: novo, fonte: era.fonte.replace(/ \(prorrogado.*$/, "") + " (prorrogado: " + mot.toLowerCase() + ")" }, mot);
      if (pausado) K.retomar();
      K.evento("fim_plantao_prorrogado", { fimPrevisto: era.fim, novoFim: novo, motivo: mot });
      K.toast(`Serviço prorrogado até ${hh(novo)} (${mot.toLowerCase()}).`);
    }
  });
  /* cartão na tela inicial */
  function naHome(el) {
    const s = S(); if (!el || !s || s.fim || !s.fimPl) return;
    const f = s.fimPl.fim, ag = Date.now(), fora = ag >= f, c = document.createElement("div");
    c.className = "card fpCard" + (fora ? " fora" : "");
    c.innerHTML = `<div style="font-size:12px;font-weight:800;color:var(--mut)">FIM DO PLANTÃO</div>
      <div style="font-size:17px;font-weight:800">${s.fimPl.pausado ? "Localização pausada (plantão terminou às " + hh(f) + ")" : fora ? "Terminou às " + hh(f) + " – encerre o serviço" : "Até " + hh(f) + (isoDe(locMin(f)) !== isoDe(locMin(s.inicio)) ? " de " + diaTxt(f) : "")}</div>
      <div class="mut" style="font-size:13px">${K.esc(s.fimPl.fonte)}${fora ? "" : " • aviso às " + hh(f - AVISO_ANTES * 6e4)}</div>
      ${fora ? `<button class="no" style="width:100%;margin-top:8px" data-fpabre="1">Encerrar ou informar que continuo</button>` : `<div class="row" style="gap:8px;margin-top:6px;flex-wrap:wrap"><button class="mut" style="flex:1;margin:0" data-fpalt="1">Horário errado? Alterar</button><button class="no" style="flex:1;margin:0" data-fpenc="1">Encerrar serviço</button></div>`}`;
    el.prepend(c);
  }
  document.addEventListener("click", e => {
    if (!K) return;
    if (e.target.closest("[data-fpabre]")) abrir();
    if (e.target.closest("[data-fpalt]")) perguntar();
  });
  return { iniciar, calcular, janelas, escalas, plantoesNomes, equipeDe, lembrete, cartaoLembrete, turnoIniciado, plantaoAgora, verificar, naHome, desagendar, hh, _k: () => K, _jan: { janelasDez, janelasEsc, janelaHE } };
})();
