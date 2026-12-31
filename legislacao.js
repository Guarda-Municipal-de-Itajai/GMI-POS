/* GMI – Legislação (jan/2027): consulta rápida das leis mais usadas na rua, com busca por palavra ou número do artigo.
   O texto vem do Planalto (versão compilada; trechos revogados ficam de fora), atualizado toda semana pelo Actions › "Atualizar legislação" (ferramentas/leis.py)
   e guardado em leis/*.json (texto de lei é público: Lei 9.610/98, art. 8º, IV). Na primeira vez o app baixa tudo (cerca de 1 MB)
   e guarda no aparelho: depois funciona sem internet. Favoritos ficam só no aparelho. Sempre confira no texto oficial (link em cada lei). */
(function () {
  "use strict";
  const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const norm = s => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const CACHE = "gmi-leis-v2", BASE = "leis/";
  const PARADA = new Set(["de", "da", "do", "das", "dos", "com", "sem", "para", "por", "uma", "que", "art"]);
  const SIN = { embriaguez: ["alcool", "psicoativa"], bebado: ["alcool", "embriaguez"], bebida: ["alcool"], cnh: ["habilitacao", "permissao para dirigir"], carteira: ["habilitacao"],
    celular: ["telefonia celular", "telefone"], moto: ["motocicleta", "ciclomotor"], racha: ["disputa", "competicao"], droga: ["drogas", "entorpecente"], maconha: ["drogas"], trafico: ["traficar", "drogas"],
    arma: ["arma de fogo", "arma branca"], faca: ["arma branca"], menor: ["crianca", "adolescente"], briga: ["lesao corporal", "rixa"], ameaca: ["ameaca", "ameacar"], pichacao: ["pichar"], desacato: ["desacatar"] };
  let IDX = null, LEIS = {}, carregando = null, filtro = "", q = "", fav = new Set();
  try { fav = new Set(JSON.parse(localStorage.getItem("gmi_leis_fav") || "[]")); } catch (_) { }
  const salvaFav = () => { try { localStorage.setItem("gmi_leis_fav", JSON.stringify([...fav])); } catch (_) { } };

  /* busca na rede e guarda no aparelho; sem rede, usa o que está guardado */
  async function pega(arq) {
    const url = BASE + arq; let c = null; try { c = await caches.open(CACHE); } catch (_) { }
    try {
      const r = await fetch(url, { cache: "no-cache" }); if (!r.ok) throw new Error(r.status);
      if (c) try { await c.put(url, r.clone()); } catch (_) { }
      return await r.json();
    } catch (e) {
      if (c) { const r = await c.match(url); if (r) return await r.json(); }
      throw e;
    }
  }
  function carregar(prog) {
    if (carregando) return carregando;
    carregando = (async () => {
      IDX = await pega("indice.json");
      let n = 0;
      const falhas = [];
      await Promise.all(IDX.leis.map(async l => {
        let d; try { d = await pega(l.k + ".json"); } catch (e) { falhas.push(l.k); return; }
        d.arts.forEach(a => { a.k = l.k; a._b = norm((a.t || "") + " " + a.x); });
        LEIS[l.k] = d; n++; if (prog) prog(n, IDX.leis.length);
      }));
      IDX.leis = IDX.leis.filter(l => LEIS[l.k]);   // mostra as que vieram; as outras tentam de novo na próxima abertura
      if (!IDX.leis.length) throw new Error("nenhuma lei");
      if (falhas.length) carregando = null;
      return IDX;
    })();
    carregando.catch(() => { carregando = null; });
    return carregando;
  }
  const curto = { cp: "Código Penal", ctb: "CTB", drogas: "Drogas", desarm: "Desarmamento", lcp: "Contravenções", eca: "ECA", mpenha: "Maria da Penha", abuso: "Abuso de Autoridade", egm: "Estatuto das Guardas" };

  function buscar() {
    const leis = IDX ? IDX.leis.filter(l => !filtro || filtro === l.k || (filtro === "fav")) : [];
    let arts = leis.flatMap(l => (LEIS[l.k] || { arts: [] }).arts);
    if (filtro === "fav") arts = arts.filter(a => fav.has(a.k + ":" + a.n));
    const t = norm(q).trim(); if (!t) return { L: filtro ? arts : [], termos: [] };
    const num = t.match(/^(?:art\.?\s*)?(\d+(?:-[a-z]{1,2})?)\s*$/);
    if (num) { const n = num[1].toUpperCase(); return { L: arts.filter(a => a.n.toUpperCase() === n || a.n.toUpperCase().startsWith(n + "-")), termos: [] }; }
    const termos = t.split(/\s+/).filter(x => x.length > 2 || /\d/.test(x)).filter(x => !PARADA.has(x));
    /* cada palavra pode bater por ela mesma ou por um sinônimo da rua (embriaguez → álcool, CNH → habilitação…) */
    const alt = x => [x, ...(SIN[x] || [])];
    const L = arts.filter(a => termos.every(x => alt(x).some(y => a._b.includes(y))));
    /* primeiro onde a palavra está no título (epígrafe), depois o resto */
    const nota = a => alt(termos[0] || "").some(y => norm(a.t).includes(y)) * 4 + termos.some(x => norm(a.t).includes(x)) * 2 + termos.filter(x => a._b.includes(x)).length + (a.k === "cp" || a.k === "ctb" ? 0.5 : 0);
    L.forEach(a => a._n = nota(a)); L.sort((a, b) => b._n - a._n);
    return { L, termos };
  }
  function trecho(a, termos) {
    const linhas = a.x.split("\n"); let i = 0;
    if (termos.length && !termos.some(x => norm(a.t).includes(x))) { const j = linhas.findIndex(l => termos.some(x => norm(l).includes(x))); if (j > 0) i = j; }
    let s = linhas.slice(i, i + 3).join(" "); if (s.length > 260) s = s.slice(0, 257) + "…";
    let h = esc(s);
    termos.forEach(x => { const re = new RegExp("(" + x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").split("").map(ch => { const m = { a: "aáàâã", e: "eéê", i: "ií", o: "oóôõ", u: "uúü", c: "cç" }[ch]; return m ? "[" + m + "]" : ch; }).join("") + ")", "gi"); h = h.replace(re, "<mark>$1</mark>"); });
    return (i > 0 ? "… " : "") + h;
  }
  function abrir(ctx) {
    const toast = (ctx && ctx.toast) || (() => { });
    let m = document.getElementById("mLeis"); if (!m) { m = document.createElement("div"); m.className = "modal"; m.id = "mLeis"; document.body.appendChild(m); }
    let lim = 40;
    const casca = () => {
      m.innerHTML = `<div class="box" style="max-width:640px">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px"><h2 style="margin:0">Legislação</h2><button class="sec" id="lgX" style="width:auto">Fechar</button></div>
        <input type="search" id="lgQ" placeholder="Busque por palavra ou nº do artigo (ex.: furto, 155, embriaguez)" value="${esc(q)}" style="margin:12px 0 8px;min-height:52px;font-size:16px" autocomplete="off">
        <div id="lgF" style="display:flex;flex-wrap:wrap;gap:6px"></div>
        <div id="lgR" style="margin-top:10px"></div></div>`;
      m.querySelector("#lgX").onclick = () => m.classList.remove("on");
      const iq = m.querySelector("#lgQ"); let tm = null; iq.oninput = () => { clearTimeout(tm); tm = setTimeout(() => { q = iq.value; lim = 40; lista(); }, 180); };
    };
    const chips = () => {
      const F = m.querySelector("#lgF"); if (!F || !IDX) return;
      const c = (k, n) => `<button type="button" data-lgf="${k}" style="width:auto;min-height:36px;padding:0 12px;border-radius:999px;font-size:13px;${filtro === k ? "background:var(--navy);color:#fff" : "background:var(--card);color:var(--ink);border:1px solid var(--line)"}">${esc(n)}</button>`;
      F.innerHTML = c("", "Todas") + (fav.size ? c("fav", "★ Favoritos") : "") + IDX.leis.map(l => c(l.k, curto[l.k] || l.nome)).join("");
      F.querySelectorAll("[data-lgf]").forEach(b => b.onclick = () => { filtro = b.dataset.lgf; lim = 40; chips(); lista(); });
    };
    const lista = () => {
      const R = m.querySelector("#lgR"); if (!R) return;
      if (!IDX) { R.innerHTML = '<p class="mut">Carregando…</p>'; return; }
      const { L, termos } = buscar();
      if (!q.trim() && !filtro) {
        R.innerHTML = `<p class="mut" style="font-size:13.5px">Digite uma palavra (ex.: <i>furto</i>, <i>embriaguez</i>, <i>porte</i>) ou o número do artigo. Toque numa lei acima para ver todos os artigos dela.</p>
          ${IDX.leis.map(l => `<div class="po" style="cursor:pointer" data-lgf2="${l.k}"><div class="t"><b>${esc(l.nome)}</b><small>${esc(l.ato)} · ${l.n} artigos</small></div><span class="mut">›</span></div>`).join("")}
          <p class="mut" style="font-size:12px;margin-top:10px">Texto do Planalto (versão compilada)${IDX && IDX.em ? `, atualizado em ${esc(IDX.em.slice(8, 10) + "/" + IDX.em.slice(5, 7) + "/" + IDX.em.slice(0, 4))} (conferido toda semana)` : ""}, guardado no aparelho para funcionar sem internet. Em caso de dúvida, confira o texto oficial.</p>`;
        R.querySelectorAll("[data-lgf2]").forEach(x => x.onclick = () => { filtro = x.dataset.lgf2; chips(); lista(); });
        return;
      }
      const nome = k => curto[k] || k;
      R.innerHTML = `<div class="mut" style="font-size:13px;margin-bottom:6px">${L.length} resultado(s)${q.trim() ? ` para “${esc(q.trim())}”` : ""}</div>` +
        L.slice(0, lim).map((a, i) => `<div class="card" style="padding:12px;margin:0 0 8px;border:1px solid var(--line);cursor:pointer" data-lga="${i}">
          <div style="display:flex;justify-content:space-between;gap:8px"><span style="font-size:12px;font-weight:800;color:#0E7490;letter-spacing:.03em">${esc(nome(a.k).toUpperCase())} · ART. ${esc(a.n)}</span>${fav.has(a.k + ":" + a.n) ? '<span style="color:#D97706">★</span>' : ""}</div>
          ${a.t ? `<div style="font-weight:800;margin-top:2px">${esc(a.t)}</div>` : ""}<div style="font-size:14px;line-height:1.45;margin-top:2px">${trecho(a, termos)}</div></div>`).join("") +
        (L.length > lim ? `<button type="button" id="lgMais" style="width:100%">Mostrar mais (${L.length - lim})</button>` : "");
      R.querySelectorAll("[data-lga]").forEach(x => x.onclick = () => artigo(L[+x.dataset.lga]));
      const mm = R.querySelector("#lgMais"); if (mm) mm.onclick = () => { lim += 60; lista(); };
    };
    const artigo = a => {
      const lei = IDX.leis.find(l => l.k === a.k) || {}, id = a.k + ":" + a.n;
      const R = m.querySelector("#lgR"), y = m.querySelector(".box") ? m.scrollTop : 0;
      const corpo = esc(a.x).split("\n").map(l => /^(§|Parágrafo)/.test(l) ? `<p style="margin:10px 0 0">${l}</p>` : /^(Pena|Penalidade|Infração|Medida)/.test(l) ? `<p style="margin:4px 0 0;font-weight:700">${l}</p>` : `<p style="margin:4px 0 0">${l}</p>`).join("");
      R.innerHTML = `<button type="button" class="back" id="lgV">‹ Voltar aos resultados</button>
        <div class="card" style="padding:14px;border:1px solid var(--line)">
          <div style="font-size:12px;font-weight:800;color:#0E7490">${esc((lei.nome || "").toUpperCase())} · ${esc(lei.ato || "")}</div>
          <h3 style="margin:4px 0 0">Art. ${esc(a.n)}${a.t ? " – " + esc(a.t) : ""}</h3>${a.h ? `<div class="mut" style="font-size:12px">${esc(a.h)}</div>` : ""}
          <div style="font-size:15px;line-height:1.55;margin-top:6px">${corpo}</div>
          <div class="row" style="gap:8px;margin-top:12px;flex-wrap:wrap"><button type="button" id="lgFav" style="width:auto">${fav.has(id) ? "★ Tirar dos favoritos" : "☆ Guardar nos favoritos"}</button>
            <button type="button" id="lgCp" style="width:auto">Copiar</button>${lei.url ? `<a href="${esc(lei.url)}" target="_blank" rel="noopener" style="align-self:center;font-size:13px">Texto oficial (Planalto)</a>` : ""}</div></div>`;
      m.querySelector("#lgV").onclick = () => { lista(); m.scrollTop = y; };
      m.querySelector("#lgFav").onclick = () => { if (fav.has(id)) fav.delete(id); else fav.add(id); salvaFav(); chips(); artigo(a); };
      m.querySelector("#lgCp").onclick = async () => { const t = `${lei.nome}, art. ${a.n}${a.t ? " (" + a.t + ")" : ""}\n${a.x}`; try { await navigator.clipboard.writeText(t); toast("Copiado."); } catch (_) { toast("Não foi possível copiar."); } };
      m.scrollTop = 0;
    };
    casca(); m.classList.add("on");
    if (IDX && Object.keys(LEIS).length === IDX.leis.length) { chips(); lista(); return; }
    m.querySelector("#lgR").innerHTML = '<p class="mut" id="lgP">Preparando a legislação para usar sem internet…</p>';
    carregar((n, t) => { const p = m.querySelector("#lgP"); if (p) p.textContent = `Preparando a legislação para usar sem internet… ${n}/${t}`; })
      .then(() => { chips(); lista(); })
      .catch(() => { const R = m.querySelector("#lgR"); if (R) R.innerHTML = '<p class="mut">Não foi possível carregar a legislação. Na primeira vez é preciso internet; depois ela fica guardada no aparelho.</p><button type="button" id="lgTn" style="width:auto">Tentar de novo</button>'; const b = m.querySelector("#lgTn"); if (b) b.onclick = () => abrir(ctx); });
  }
  /* baixa em segundo plano (sem abrir a tela), para já estar guardada quando faltar internet */
  function preparar() { try { if (navigator.onLine !== false) setTimeout(() => carregar().catch(() => { }), 8000); } catch (_) { } }
  window.GMI_LEIS = { abrir, preparar, carregar, _buscar: (t, f) => { q = t; filtro = f || ""; return buscar(); } };
})();
