/* GMI – Escala mensal no modelo antigo (dezembro de 2026, janeiro de 2027…), em "Minha escala".
   Os nomes ficam só no Firestore: config/escalaDez — campo json (dezembro de 2026) e meses.AAAA-MM (os meses seguintes).
   Publicada pelo Diretor Administrativo (ou Adm) na área da Central de escala.html, a partir de um .json guardado fora
   do repositório (o .gitignore bloqueia escala*.json). Enquanto um mês neste modelo estiver valendo, a escala nova
   (híbrida, escala.html) fica recolhida, com um botão para ver.
   Modelo: 24x72 (08h às 08h; inspetores e COI 07h às 07h) em ciclo de 4 dias; ECHO e FOX 12x12x12x60 diurno (07h às 19h,
   1º e 2º plantão em dias seguidos); Reforçada 13h à 01h nos dias de ALPHA e BRAVO. A partir de 01/01/2027 vale a escala nova. */
(function () {
  "use strict";
  const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const fold = s => String(s || "").toLocaleLowerCase("pt").normalize("NFD").replace(/\p{M}/gu, "").replace(/\(.*?\)/g, "").replace(/^gm\s+/, "").replace(/\s+/g, " ").trim();
  const p2 = n => String(n).padStart(2, "0");
  const WD = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];
  const F = { insp: "Inspetor", coi: "COI", nic: "NIC", esp: "Especializada", adm: "Assessoria" };
  const KEY = "gmi_escdez_nome";
  const MES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
  let D = null, META = null, ctx = null, MESES = [];
  const nomeMes = () => D ? MES[+D.inicio.slice(5, 7) - 1] : "";
  const mm = () => D ? D.inicio.slice(5, 7) : "";
  /* todos os meses publicados (dezembro no campo json; os seguintes em meses.AAAA-MM), em ordem */
  function meses(meta) {
    const L = []; if (!meta) return L;
    try { if (meta.json) L.push(validar(JSON.parse(meta.json))); } catch (e) { }
    for (const v of Object.values(meta.meses || {})) try { L.push(validar(JSON.parse(v))); } catch (e) { }
    L.sort((a, b) => a.inicio.localeCompare(b.inicio));
    return window.GMI && GMI.projetarEscalas ? GMI.projetarEscalas(L) : L;   // meses ainda sem publicação: continua a escala de dezembro
  }
  /* mês que vale hoje; se nenhum, o próximo já publicado */
  const escolhe = hoje => MESES.find(x => x.inicio <= hoje && hoje <= x.fim) || MESES.find(x => x.inicio > hoje) || null;

  function validar(x) {
    if (!x || !/^\d{4}-\d{2}-\d{2}$/.test(x.inicio || "") || !/^\d{4}-\d{2}-\d{2}$/.test(x.fim || "")) throw new Error("faltam inicio e fim (AAAA-MM-DD)");
    if (!Array.isArray(x.ciclo24) || x.ciclo24.length !== 4 || !Array.isArray(x.ciclo12) || x.ciclo12.length !== 4) throw new Error("ciclo24 e ciclo12 precisam de 4 dias");
    if (!x.equipes || typeof x.equipes !== "object") throw new Error("faltam as equipes");
    for (const [k, L] of Object.entries(x.equipes)) if (!Array.isArray(L) || L.some(m => !m || !m.n)) throw new Error("equipe " + k + " com nome vazio");
    return x;
  }
  const dia = iso => new Date(iso + "T12:00:00");
  const isoD = d => d.getFullYear() + "-" + p2(d.getMonth() + 1) + "-" + p2(d.getDate());
  const idx = iso => Math.round((dia(iso) - dia(D.inicio)) / 864e5);
  /* quem trabalha num dia */
  function doDia(iso) {
    const i = ((idx(iso) % 4) + 4) % 4, t24 = D.ciclo24[i], t12 = D.ciclo12[i];
    return { t24, t12, eq12: t12.split(" ")[0], ref: (D.reforcadaDias || []).includes(t24) };
  }
  /* 24x72: inspetores, COI e quem o Diretor Administrativo marcou "entra às 07h" (h7) começam às 07h; os demais às 08h */
  const h7 = m => !!m && (m.f === "insp" || m.f === "coi" || m.h7 === true);
  /* plantões de um guarda (equipe e função) num dia: [inicio, fim] em texto */
  function plantao(eq, m, iso) {
    if (m && ((m.desde && iso < m.desde) || (m.ate && iso > m.ate))) return null;   // troca de equipe no mês (31/12/2026)
    const x = doDia(iso);
    if (["ALPHA", "BRAVO", "CHARLIE", "DELTA"].includes(eq)) return x.t24 === eq ? (h7(m) ? ["07h", "07h do dia seguinte", 7, 31] : ["08h", "08h do dia seguinte", 8, 32]) : null;
    if (eq === "ECHO" || eq === "FOX") return x.eq12 === eq ? ["07h", "19h", 7, 19, x.t12] : null;
    if (eq === "REFORCADA") return x.ref ? ["13h", "01h do dia seguinte", 13, 25] : null;
    return null;
  }
  const regime = (eq, m) => ["ALPHA", "BRAVO", "CHARLIE", "DELTA"].includes(eq) ? (h7(m) ? "24x72 • 07h às 07h" : "24x72 • 08h às 08h") : eq === "REFORCADA" ? "Reforçada • 13h à 01h (dias de " + (D.reforcadaDias || []).join(" e ") + ")" : "12x12x12x60 • 07h às 19h";
  const nomeEq = eq => eq === "REFORCADA" ? "REFORÇADA" : eq;
  function todos() { const L = []; for (const [eq, ms] of Object.entries(D.equipes)) for (const m of ms) L.push({ eq, m }); return L; }
  /* para as listas de escolha: um nome só, com as equipes do mês (troca de equipe aparece "BRAVO → CHARLIE") */
  function nomesUnicos() { const V = {}; for (const z of todos()) { const k = z.m.n; (V[k] = V[k] || []).push(nomeEq(z.eq)); } return Object.keys(V).sort((a, b) => a.localeCompare(b)).map(n => ({ n, eqs: V[n].join(" → ") })); }
  function acha(nome) { const f = fold(nome); if (!f) return null; const T = todos(); const ex = T.find(x => x.m.n === nome) || T.find(x => fold(x.m.n) === f && !/\(/.test(x.m.n)) || T.find(x => fold(x.m.n) === f); if (ex) return ex;
    const i = window.GMI && GMI.nomeProximo ? GMI.nomeProximo(T.map(x => fold(x.m.n)), f) : -1; return i >= 0 ? T[i] : null; }   // nome com uma letra diferente

  async function iniciar(c) {
    ctx = c; const { db } = c;
    try { const d = await db.collection("config").doc("escalaDez").get(); if (!d.exists) { adm(); return; } META = d.data(); MESES = meses(META); D = escolhe(isoD(new Date())); }
    catch (e) { adm(); return; }
    adm();
    if (!D) { hibrida(true); return; }   // nenhum mês deste modelo: a híbrida (não confirmada) continua escondida
    /* nome: escalaNome, ficha da lista de guardas, ou escolha guardada no celular */
    let p = null, nomes = [ctx.ME.escalaNome];
    try { const f = await db.collection("guardas").where("uid", "==", ctx.ME.uid).limit(1).get(); if (!f.empty) { const g = f.docs[0].data(); nomes.push(g.nomeGuerra, g.nome); } } catch (e) { }
    for (const n of nomes) { p = acha(n); if (p) break; }
    if (!p) { try { p = acha(localStorage.getItem(KEY)); } catch (e) { } }
    render(p);
    hibrida(true);   // escala híbrida não confirmada: fica escondida (só o Adm pode abrir para conferir)
  }
  function caixa() { let el = document.getElementById("dez"); if (!el) { el = document.createElement("div"); el.id = "dez"; el.className = "card"; el.style.borderColor = "#b45309"; const ref = document.getElementById("aviso"); ref.parentNode.insertBefore(el, ref); } return el; }
  function render(p) {
    const el = caixa(), hoje = isoD(new Date()), gest = ctx.gestor && ctx.gestor();
    let h = `<div style="display:flex;justify-content:space-between;gap:8px;align-items:center"><h2 style="margin:0">Escala de ${esc(nomeMes())}</h2><span class="pill" style="background:#b45309">${D.inicio > hoje ? "vale a partir de " + esc(D.inicio.slice(8, 10) + "/" + D.inicio.slice(5, 7)) : "vale até " + esc(D.fim.slice(8, 10) + "/" + D.fim.slice(5, 7))}</span></div>`;
    if (D.projetada) h += `<p class="small" style="margin:6px 0 0;color:#fcd34d">Escala atual mantida: mesmas equipes e horários de ${esc(MES[+String(D.base || "2026-12").slice(5, 7) - 1])} (ALPHA, BRAVO, CHARLIE e DELTA 24h das 08h; ECHO e FOX 12h, 2 dias sim e 2 não). Mudanças só quando o comando publicar.</p>`;
    if (!p && gest) h += `<p class="small muted">Escolha um nome abaixo para ver a escala de ${esc(nomeMes())} dele.</p>`;
    else if (!p) {
      h += `<p class="small muted">Não achei o seu nome na escala de ${esc(nomeMes())}. Escolha abaixo (fica guardado neste celular).</p>
        <select id="dzSel" class="search" style="margin-top:6px"><option value="">Selecione o seu nome…</option>${nomesUnicos().map(x => `<option value="${esc(x.n)}">${esc(x.n)} – ${esc(x.eqs)}</option>`).join("")}</select>`;
    } else {
      const { eq: eq0, m: m0 } = p, OUT = todos().filter(z => !(z.eq === p.eq && z.m === p.m) && fold(z.m.n) === fold(p.m.n)), TODAS = [p, ...OUT];
      const naData = s => TODAS.find(z => plantao(z.eq, z.m, s)) || null, dRef = D.inicio > hoje ? D.inicio : hoje, atual = TODAS.find(z => !(z.m.desde && dRef < z.m.desde) && !(z.m.ate && dRef > z.m.ate)) || p, eq = atual.eq, m = atual.m;
      const plantao2 = (e, mm, s) => { const z = naData(s); return z ? plantao(z.eq, z.m, s) : null; };
      const af = m.afast || ((D.afastados || []).find(a => fold(a.n) === fold(m.n)) || {}).motivo;
      h += `<p style="margin:8px 0 4px"><b>${esc(m.n)}</b> <span class="pill">${esc(nomeEq(eq))}</span>${m.f ? ` <span class="pill">${esc(F[m.f] || m.f)}</span>` : ""}</p><p class="small muted" style="margin:0">${esc(regime(eq, m))}</p>${OUT.length ? `<p class="small" style="margin:6px 0 0;color:#fcd34d">Troca de equipe no mês: ${TODAS.map(z => esc(nomeEq(z.eq)) + (z.m.ate ? " até " + esc(z.m.ate.slice(8, 10) + "/" + z.m.ate.slice(5, 7)) : "") + (z.m.desde ? " a partir de " + esc(z.m.desde.slice(8, 10) + "/" + z.m.desde.slice(5, 7)) : "")).join("; ")}.</p>` : ""}`;
      if (af) h += `<p style="margin:10px 0 0;color:#fcd34d"><b>${esc(af)} em ${esc(nomeMes())}.</b> Sem plantões no mês.</p>`;
      else {
        const pl = plantao2(eq, m, hoje), ont = isoD(new Date(Date.now() - 864e5)), plo = plantao2(eq, m, ont), hr = new Date().getHours();
        let agora = pl ? `<b style="color:#86efac">Plantão hoje</b>: ${pl[0]} às ${pl[1]}${pl[4] ? " (" + esc(pl[4]) + ")" : ""}` : "Folga hoje";
        if (plo && plo[3] > 24 && hr < plo[3] - 24) agora = `<b style="color:#86efac">De serviço agora</b>: plantão de ontem até ${plo[1].replace(" do dia seguinte", "")}` + (pl ? ` • hoje de novo às ${pl[0]}` : "");
        const prox = []; for (let d = dia(hoje); isoD(d) <= D.fim; d.setDate(d.getDate() + 1)) { const s = isoD(d); if (s === hoje) continue; const x = plantao2(eq, m, s); if (x) prox.push([s, x]); }
        h += `<p style="margin:10px 0 4px">${agora}</p>`;
        h += prox.length ? `<p class="small" style="margin:8px 0 2px"><b>Próximos plantões até ${esc(D.fim.slice(8, 10))}/${mm()}</b></p><div class="small">${prox.map(([s, x]) => `<div>${WD[dia(s).getDay()]}, ${+s.slice(8, 10)}/${+s.slice(5, 7)} – ${x[0]} às ${x[1]}${x[4] ? " (" + esc(x[4]) + ")" : ""}</div>`).join("")}</div>` : `<p class="small muted">Sem mais plantões em ${esc(nomeMes())}.</p>`;
        /* mini calendário */
        const y = +D.inicio.slice(0, 4), mo = +D.inicio.slice(5, 7) - 1, n = new Date(y, mo + 1, 0).getDate(), off = new Date(y, mo, 1).getDay();
        let cal = `<div style="display:grid;grid-template-columns:repeat(7,1fr);gap:3px;margin-top:10px;text-align:center;font-size:12.5px">${["D", "S", "T", "Q", "Q", "S", "S"].map(w => `<div class="muted">${w}</div>`).join("")}${"<div></div>".repeat(off)}`;
        for (let d = 1; d <= n; d++) { const s = y + "-" + p2(mo + 1) + "-" + p2(d), x = plantao2(eq, m, s); cal += `<div style="padding:5px 0;border-radius:8px;${x ? "background:#1f6f4a;color:#fff;font-weight:700" : ""}${s === hoje ? ";outline:2px solid #fcd34d" : ""}${s < hoje ? ";opacity:.45" : ""}">${d}</div>`; }
        h += cal + `</div><p class="small muted" style="margin:6px 0 0">Verde: dia de plantão. Contorno amarelo: hoje.</p>`;
      }
      const prox2 = MESES.find(x => x.inicio > D.fim && !x.projetada);
      h += `<p class="small muted" style="margin:10px 0 0">${prox2 ? "A escala de " + esc(MES[+prox2.inicio.slice(5, 7) - 1]) + " já está publicada e aparece aqui a partir de " + esc(prox2.inicio.slice(8, 10) + "/" + prox2.inicio.slice(5, 7)) + "." : "A escala do mês seguinte aparece aqui quando o Diretor Administrativo publicar."}${gest ? "" : ` <a href="#" id="dzTroca" style="color:#9ab">Não é você?</a>`}</p>`;
    }
    if (gest) {
      const x = doDia(D.inicio > hoje ? D.inicio : hoje), dHj = D.inicio > hoje ? D.inicio : hoje, L = (eq, filt) => (D.equipes[eq] || []).filter(m => !(m.desde && dHj < m.desde) && !(m.ate && dHj > m.ate)).filter(m => !(m.afast || (D.afastados || []).some(a => fold(a.n) === fold(m.n)))).filter(filt || (() => true)).map(m => esc(m.n) + (m.f ? " (" + (F[m.f] || m.f) + ")" : "")).join(", ");
      h += `<details style="margin-top:12px"><summary class="small"><b>Quem trabalha hoje (${+hoje.slice(8, 10)}/${+hoje.slice(5, 7)})</b></summary><div class="small" style="margin-top:6px">
        <div><b>${esc(x.t24)}</b> (24x72): ${L(x.t24) || "—"}</div><div style="margin-top:4px"><b>${esc(x.t12)}</b> (07h–19h): ${L(x.eq12) || "—"}</div>${x.ref ? `<div style="margin-top:4px"><b>Reforçada</b> (13h–01h): ${L("REFORCADA") || "—"}</div>` : ""}
        ${(D.afastados || []).length ? `<div class="muted" style="margin-top:4px">Afastados no mês: ${(D.afastados || []).map(a => esc(a.n) + " – " + esc(a.motivo)).join("; ")}</div>` : ""}</div></details>
        <div style="margin-top:8px"><select id="dzSel" class="search"><option value="">Ver a escala de ${esc(nomeMes())} de…</option>${nomesUnicos().map(z => `<option value="${esc(z.n)}" ${p && z.n === p.m.n ? "selected" : ""}>${esc(z.n)} – ${esc(z.eqs)}</option>`).join("")}</select></div>`;
    }
    el.innerHTML = h;
    const s = el.querySelector("#dzSel"); if (s) s.onchange = () => { const v = s.value; if (!v) return; if (!gest) try { localStorage.setItem(KEY, v); } catch (e) { } render(acha(v)); };
    const t = el.querySelector("#dzTroca"); if (t) t.onclick = e => { e.preventDefault(); try { localStorage.removeItem(KEY); } catch (er) { } render(null); };
  }

  /* área da Central (Diretor Administrativo e Adm): publicar o .json de dezembro */
  function adm() {
    if (!ctx || !window.GMI || !GMI.dirAdm(ctx.ME)) return;
    const a = document.getElementById("adm"); if (!a) return;
    let box = document.getElementById("admDez"); if (!box) { box = document.createElement("div"); box.id = "admDez"; box.style.cssText = "margin-top:16px;padding-top:12px;border-top:1px solid var(--line)"; a.appendChild(box); a.classList.remove("hide"); }
    const tot = x => Object.values(x.equipes).reduce((s, L) => s + L.length, 0);
    box.innerHTML = `<h2>Escala mensal no modelo antigo</h2><p class="small muted" style="margin:0">24x72, ECHO/FOX 12h e Reforçada, como a de dezembro. Um arquivo .json por mês; publicar um mês não apaga os outros.</p>
      ${MESES.some(x => !x.projetada) ? `<div class="small" style="margin-top:6px">${MESES.filter(x => !x.projetada).map(x => `<div>• <b>${esc(MES[+x.inicio.slice(5, 7) - 1])} de ${esc(x.inicio.slice(0, 4))}</b>: ${tot(x)} nomes, de ${esc(x.inicio)} a ${esc(x.fim)}</div>`).join("")}</div>` : `<p class="small muted">Nenhum mês publicado.</p>`}
      ${META && META.atualizadoEm ? `<p class="small muted" style="margin:4px 0 0">Última publicação em ${esc(new Date(META.atualizadoEm).toLocaleString("pt-BR"))} por ${esc(META.atualizadoPor || "—")}.</p>` : ""}
      <input type="file" id="fDez" accept=".json,application/json" style="margin-top:8px"><div class="row"><button type="button" id="bDez">Publicar a escala do mês</button></div><div class="err" id="dzErr"></div>`;
    box.querySelector("#bDez").onclick = async () => {
      const e = box.querySelector("#dzErr"), f = box.querySelector("#fDez").files[0]; e.classList.remove("okmsg");
      if (!f) { e.textContent = "Escolha o arquivo .json da escala do mês."; return; }
      let x; try { x = validar(JSON.parse(await f.text())); } catch (er) { e.textContent = "Arquivo inválido: " + er.message; return; }
      if (x.inicio.slice(0, 7) !== x.fim.slice(0, 7)) { e.textContent = "O arquivo deve ter um mês só (início e fim no mesmo mês)."; return; }
      const k = x.inicio.slice(0, 7), nm = MES[+k.slice(5, 7) - 1] + " de " + k.slice(0, 4), ja = MESES.some(y => !y.projetada && y.inicio.slice(0, 7) === k);
      if (!confirm(`Publicar a escala de ${nm} com ${tot(x)} nomes (${x.inicio} a ${x.fim})?${ja ? " Ela SUBSTITUI a de " + nm + " já publicada." : ""} Os outros meses não mudam.`)) return;
      e.textContent = "Publicando…";
      const quem = { atualizadoEm: Date.now(), atualizadoPor: ctx.ME.nome || "" };
      const dado = k === "2026-12" ? { json: JSON.stringify(x), ...quem } : { meses: { [k]: JSON.stringify(x) }, ...quem };   // dezembro de 2026 continua no campo json (compatível)
      try { await ctx.db.collection("config").doc("escalaDez").set(dado, { merge: true }); e.classList.add("okmsg"); e.textContent = "Publicada. Recarregando…"; setTimeout(() => location.reload(), 800); }
      catch (er) { e.textContent = "Não foi possível publicar (" + (er.code || er.message) + ")."; }
    };
  }
  /* enquanto um mês neste modelo vale, a escala nova (híbrida) fica recolhida, com botão para ver */
  function hibrida(recolher) {
    const app = document.querySelector("main.app"); if (!app) return;
    const outros = [...app.children].filter(x => !["dez", "adm"].includes(x.id) && x.id !== "verHib");
    let b = document.getElementById("verHib");
    if (!recolher) { outros.forEach(x => x.style.removeProperty("display")); if (b) b.remove(); return; }
    outros.forEach(x => x.style.display = "none");
    if (!(ctx && ctx.ME && ctx.ME.role === "comando")) { if (b) b.remove(); return; }
    if (!b) { b = document.createElement("button"); b.id = "verHib"; b.type = "button"; b.className = "ghost"; b.style.cssText = "margin:10px 0;width:100%"; const ref = document.getElementById("dez"); ref && ref.after(b); }
    b.textContent = "Adm: ver a escala híbrida (não confirmada; os GMs não veem)";
    b.onclick = () => { const ab = outros.some(x => x.style.display === "none"); outros.forEach(x => ab ? x.style.removeProperty("display") : x.style.display = "none"); b.textContent = ab ? "Recolher a escala híbrida" : "Adm: ver a escala híbrida (não confirmada; os GMs não veem)"; };
  }
  window.GMI_ESCDEZ = { iniciar, validar, doDia: iso => doDia(iso), plantao: (eq, m, iso) => plantao(eq, m, iso) };
})();
