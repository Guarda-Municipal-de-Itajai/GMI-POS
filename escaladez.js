/* GMI – Escala de dezembro de 2026 (modelo antigo, vale até 31/12), em "Minha escala".
   Os nomes ficam só no Firestore: config/escalaDez, campo json (texto). Publicado pelo Diretor Administrativo (ou Adm)
   na área da Central de escala.html, a partir de um .json guardado fora do repositório (o .gitignore bloqueia escala*.json).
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
  let D = null, META = null, ctx = null;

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
  /* plantões de um guarda (equipe e função) num dia: [inicio, fim] em texto */
  function plantao(eq, m, iso) {
    const x = doDia(iso);
    if (["ALPHA", "BRAVO", "CHARLIE", "DELTA"].includes(eq)) return x.t24 === eq ? (m.f === "insp" || m.f === "coi" ? ["07h", "07h do dia seguinte", 7, 31] : ["08h", "08h do dia seguinte", 8, 32]) : null;
    if (eq === "ECHO" || eq === "FOX") return x.eq12 === eq ? ["07h", "19h", 7, 19, x.t12] : null;
    if (eq === "REFORCADA") return x.ref ? ["13h", "01h do dia seguinte", 13, 25] : null;
    return null;
  }
  const regime = (eq, m) => ["ALPHA", "BRAVO", "CHARLIE", "DELTA"].includes(eq) ? (m.f === "insp" || m.f === "coi" ? "24x72 • 07h às 07h" : "24x72 • 08h às 08h") : eq === "REFORCADA" ? "Reforçada • 13h à 01h (dias de " + (D.reforcadaDias || []).join(" e ") + ")" : "12x12x12x60 • 07h às 19h";
  const nomeEq = eq => eq === "REFORCADA" ? "REFORÇADA" : eq;
  function todos() { const L = []; for (const [eq, ms] of Object.entries(D.equipes)) for (const m of ms) L.push({ eq, m }); return L; }
  function acha(nome) { const f = fold(nome); if (!f) return null; const T = todos(); return T.find(x => x.m.n === nome) || T.find(x => fold(x.m.n) === f && !/\(/.test(x.m.n)) || T.find(x => fold(x.m.n) === f) || null; }

  async function iniciar(c) {
    ctx = c; const { db } = c;
    try { const d = await db.collection("config").doc("escalaDez").get(); if (!d.exists) { adm(); return; } META = d.data(); D = validar(JSON.parse(META.json)); }
    catch (e) { adm(); return; }
    adm();
    if (isoD(new Date()) > D.fim) return;   // dezembro acabou: some sozinho
    /* nome: escalaNome, ficha da lista de guardas, ou escolha guardada no celular */
    let p = null, nomes = [ctx.ME.escalaNome];
    try { const f = await db.collection("guardas").where("uid", "==", ctx.ME.uid).limit(1).get(); if (!f.empty) { const g = f.docs[0].data(); nomes.push(g.nomeGuerra, g.nome); } } catch (e) { }
    for (const n of nomes) { p = acha(n); if (p) break; }
    if (!p) { try { p = acha(localStorage.getItem(KEY)); } catch (e) { } }
    render(p);
  }
  function caixa() { let el = document.getElementById("dez"); if (!el) { el = document.createElement("div"); el.id = "dez"; el.className = "card"; el.style.borderColor = "#b45309"; const ref = document.getElementById("aviso"); ref.parentNode.insertBefore(el, ref); } return el; }
  function render(p) {
    const el = caixa(), hoje = isoD(new Date()), gest = ctx.gestor && ctx.gestor();
    let h = `<div style="display:flex;justify-content:space-between;gap:8px;align-items:center"><h2 style="margin:0">Escala de dezembro</h2><span class="pill" style="background:#b45309">vale até ${esc(D.fim.slice(8, 10) + "/" + D.fim.slice(5, 7))}</span></div>`;
    if (!p && gest) h += `<p class="small muted">Escolha um nome abaixo para ver a escala de dezembro dele.</p>`;
    else if (!p) {
      h += `<p class="small muted">Não achei o seu nome na escala de dezembro. Escolha abaixo (fica guardado neste celular).</p>
        <select id="dzSel" class="search" style="margin-top:6px"><option value="">Selecione o seu nome…</option>${todos().sort((a, b) => a.m.n.localeCompare(b.m.n)).map(x => `<option value="${esc(x.m.n)}">${esc(x.m.n)} – ${esc(nomeEq(x.eq))}</option>`).join("")}</select>`;
    } else {
      const { eq, m } = p, af = m.afast || ((D.afastados || []).find(a => fold(a.n) === fold(m.n)) || {}).motivo;
      h += `<p style="margin:8px 0 4px"><b>${esc(m.n)}</b> <span class="pill">${esc(nomeEq(eq))}</span>${m.f ? ` <span class="pill">${esc(F[m.f] || m.f)}</span>` : ""}</p><p class="small muted" style="margin:0">${esc(regime(eq, m))}</p>`;
      if (af) h += `<p style="margin:10px 0 0;color:#fcd34d"><b>${esc(af)} em dezembro.</b> Sem plantões no mês.</p>`;
      else {
        const pl = plantao(eq, m, hoje), ont = isoD(new Date(Date.now() - 864e5)), plo = plantao(eq, m, ont), hr = new Date().getHours();
        let agora = pl ? `<b style="color:#86efac">Plantão hoje</b>: ${pl[0]} às ${pl[1]}${pl[4] ? " (" + esc(pl[4]) + ")" : ""}` : "Folga hoje";
        if (plo && plo[3] > 24 && hr < plo[3] - 24) agora = `<b style="color:#86efac">De serviço agora</b>: plantão de ontem até ${plo[1].replace(" do dia seguinte", "")}` + (pl ? ` • hoje de novo às ${pl[0]}` : "");
        const prox = []; for (let d = dia(hoje); isoD(d) <= D.fim; d.setDate(d.getDate() + 1)) { const s = isoD(d); if (s === hoje) continue; const x = plantao(eq, m, s); if (x) prox.push([s, x]); }
        h += `<p style="margin:10px 0 4px">${agora}</p>`;
        h += prox.length ? `<p class="small" style="margin:8px 0 2px"><b>Próximos plantões até ${esc(D.fim.slice(8, 10))}/12</b></p><div class="small">${prox.map(([s, x]) => `<div>${WD[dia(s).getDay()]}, ${+s.slice(8, 10)}/12 – ${x[0]} às ${x[1]}${x[4] ? " (" + esc(x[4]) + ")" : ""}</div>`).join("")}</div>` : `<p class="small muted">Sem mais plantões em dezembro.</p>`;
        /* mini calendário */
        const y = +D.inicio.slice(0, 4), mo = +D.inicio.slice(5, 7) - 1, n = new Date(y, mo + 1, 0).getDate(), off = new Date(y, mo, 1).getDay();
        let cal = `<div style="display:grid;grid-template-columns:repeat(7,1fr);gap:3px;margin-top:10px;text-align:center;font-size:12.5px">${["D", "S", "T", "Q", "Q", "S", "S"].map(w => `<div class="muted">${w}</div>`).join("")}${"<div></div>".repeat(off)}`;
        for (let d = 1; d <= n; d++) { const s = y + "-" + p2(mo + 1) + "-" + p2(d), x = plantao(eq, m, s); cal += `<div style="padding:5px 0;border-radius:8px;${x ? "background:#1f6f4a;color:#fff;font-weight:700" : ""}${s === hoje ? ";outline:2px solid #fcd34d" : ""}${s < hoje ? ";opacity:.45" : ""}">${d}</div>`; }
        h += cal + `</div><p class="small muted" style="margin:6px 0 0">Verde: dia de plantão. Contorno amarelo: hoje.</p>`;
      }
      h += `<p class="small muted" style="margin:10px 0 0">A partir de 01/01/2027 vale a escala nova, abaixo.${gest ? "" : ` <a href="#" id="dzTroca" style="color:#9ab">Não é você?</a>`}</p>`;
    }
    if (gest) {
      const x = doDia(hoje), L = (eq, filt) => (D.equipes[eq] || []).filter(m => !(m.afast || (D.afastados || []).some(a => fold(a.n) === fold(m.n)))).filter(filt || (() => true)).map(m => esc(m.n) + (m.f ? " (" + (F[m.f] || m.f) + ")" : "")).join(", ");
      h += `<details style="margin-top:12px"><summary class="small"><b>Quem trabalha hoje (${+hoje.slice(8, 10)}/12)</b></summary><div class="small" style="margin-top:6px">
        <div><b>${esc(x.t24)}</b> (24x72): ${L(x.t24) || "—"}</div><div style="margin-top:4px"><b>${esc(x.t12)}</b> (07h–19h): ${L(x.eq12) || "—"}</div>${x.ref ? `<div style="margin-top:4px"><b>Reforçada</b> (13h–01h): ${L("REFORCADA") || "—"}</div>` : ""}
        ${(D.afastados || []).length ? `<div class="muted" style="margin-top:4px">Afastados no mês: ${(D.afastados || []).map(a => esc(a.n) + " – " + esc(a.motivo)).join("; ")}</div>` : ""}</div></details>
        <div style="margin-top:8px"><select id="dzSel" class="search"><option value="">Ver a escala de dezembro de…</option>${todos().sort((a, b) => a.m.n.localeCompare(b.m.n)).map(z => `<option value="${esc(z.m.n)}" ${p && z.m.n === p.m.n ? "selected" : ""}>${esc(z.m.n)} – ${esc(nomeEq(z.eq))}</option>`).join("")}</select></div>`;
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
    const n = D ? todos().length : 0;
    box.innerHTML = `<h2>Escala de dezembro (até 31/12)</h2><p class="small muted" style="margin:0">${META ? `Publicada em ${esc(new Date(META.atualizadoEm).toLocaleString("pt-BR"))} por ${esc(META.atualizadoPor || "—")}: ${n} nomes, de ${esc(D ? D.inicio : "?")} a ${esc(D ? D.fim : "?")}.` : "Ainda não publicada."}</p>
      <input type="file" id="fDez" accept=".json,application/json" style="margin-top:8px"><div class="row"><button type="button" id="bDez">Publicar a escala de dezembro</button></div><div class="err" id="dzErr"></div>`;
    box.querySelector("#bDez").onclick = async () => {
      const e = box.querySelector("#dzErr"), f = box.querySelector("#fDez").files[0]; e.classList.remove("okmsg");
      if (!f) { e.textContent = "Escolha o arquivo .json da escala de dezembro."; return; }
      let x; try { x = validar(JSON.parse(await f.text())); } catch (er) { e.textContent = "Arquivo inválido: " + er.message; return; }
      const tot = Object.values(x.equipes).reduce((s, L) => s + L.length, 0);
      if (!confirm(`Publicar a escala de dezembro com ${tot} nomes (${x.inicio} a ${x.fim})? A escala nova de janeiro não muda.`)) return;
      e.textContent = "Publicando…";
      try { await ctx.db.collection("config").doc("escalaDez").set({ json: JSON.stringify(x), atualizadoEm: Date.now(), atualizadoPor: ctx.ME.nome || "" }); e.classList.add("okmsg"); e.textContent = "Publicada. Recarregando…"; setTimeout(() => location.reload(), 800); }
      catch (er) { e.textContent = "Não foi possível publicar (" + (er.code || er.message) + ")."; }
    };
  }
  window.GMI_ESCDEZ = { iniciar, validar, doDia: iso => doDia(iso), plantao: (eq, m, iso) => plantao(eq, m, iso) };
})();
