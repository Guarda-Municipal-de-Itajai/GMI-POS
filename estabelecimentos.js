/* GMI – Estabelecimentos municipais no mapa (escolas, CEIs, saúde, assistência social, prédios públicos…).
   Dados só no Firestore (estabelecimentos), vindos de fontes públicas (OpenStreetMap e CNES) pelo Actions do GMI-APP
   ("Estabelecimentos municipais – baixar de fontes públicas") e, quando a SETEC enviar, da base do Conecta.í.
   Todos os ativos veem no mapa; a gestão (Supervisão para cima) confere, edita, inclui e marca o que não é municipal.
   No app, durante o turno, avisa quando a viatura passa a menos de 100 m de um estabelecimento (uma vez a cada 4 h por lugar).
   Ver ESTABELECIMENTOS.md. */
window.GMI_ESTAB = (function () {
  "use strict";
  const TIPOS = { escola: ["Escola", "🏫"], cei: ["CEI / creche", "🧸"], saude: ["Saúde (UBS, UPA…)", "🏥"], social: ["Assistência social (CRAS, CREAS…)", "🤝"],
    predio: ["Prédio público", "🏛️"], esporte: ["Esporte e lazer", "🏟️"], seguranca: ["Segurança / Defesa Civil", "🚓"], outro: ["Outro", "📍"] };
  const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const tipo = t => TIPOS[t] || TIPOS.outro;
  const dist = (a, b, c, d) => { const R = 6371e3, r = x => x * Math.PI / 180, dl = r(c - a), dn = r(d - b); const h = Math.sin(dl / 2) ** 2 + Math.cos(r(a)) * Math.cos(r(c)) * Math.sin(dn / 2) ** 2; return 2 * R * Math.asin(Math.sqrt(h)); };
  let K = null, E = [], layer = null, verConferir = false, unsub = null, picking = false;
  const gestor = () => K && K.ME && GMI.nivel(K.ME.role) <= 4;
  const ativos = () => E.filter(x => x.ativo !== false);

  let ctrl = null, ctrlOn = false;
  function iniciar(k) {
    K = k; if (!K || !K.db) return;
    if (K.map && window.L) {
      layer = L.layerGroup(); let on = true; try { on = localStorage.gmiEstabMapa !== "0"; } catch (e) { }
      if (on) layer.addTo(K.map);
      const Ct = L.Control.extend({ options: { position: "topleft" }, onAdd() {
        const w = document.createElement("div"); w.style.cssText = "display:flex;gap:4px";
        const bs = "background:#fff;color:#001A67;border:2px solid rgba(0,0,0,.25);border-radius:6px;padding:4px 9px;font:700 12.5px system-ui,sans-serif;cursor:pointer";
        const b = document.createElement("button"); w.appendChild(b); b.type = "button"; b.title = "Mostrar ou esconder os estabelecimentos municipais"; b.style.cssText = bs;
        const txt = () => b.textContent = K.map.hasLayer(layer) ? "Estabelecimentos ✓" : "Estabelecimentos"; txt();
        b.onclick = () => { if (K.map.hasLayer(layer)) K.map.removeLayer(layer); else layer.addTo(K.map); try { localStorage.gmiEstabMapa = K.map.hasLayer(layer) ? "1" : "0"; } catch (e) { } txt(); };
        if (K.central && gestor()) { const g = document.createElement("button"); w.appendChild(g); g.type = "button"; g.textContent = "Gerenciar"; g.title = "Conferir, editar e incluir estabelecimentos"; g.style.cssText = bs; g.onclick = gerenciar; }
        L.DomEvent.disableClickPropagation(w); return w; } });
      ctrl = new Ct();   // os botões só aparecem quando houver estabelecimentos cadastrados (hoje a base foi retirada, aguardando a SETEC)
      K.map.on("click", e => { if (!picking) return; picking = false; K.map.getContainer().style.cursor = ""; novo(e.latlng.lat, e.latlng.lng); });
    }
    unsub = K.db.collection("estabelecimentos").onSnapshot(s => { E = s.docs.map(d => ({ id: d.id, ...d.data() }));
      if (ctrl && K.map) { if (E.length && !ctrlOn) { K.map.addControl(ctrl); ctrlOn = true; } else if (!E.length && ctrlOn) { K.map.removeControl(ctrl); ctrlOn = false; } }
      desenha(); const m = document.getElementById("estM"); if (m && !m.hidden) lista(); }, () => { });
  }
  function icone(x) {
    const [, ic] = tipo(x.tipo), conf = x.ativo === false;
    return L.divIcon({ className: "", iconSize: [26, 26], iconAnchor: [13, 13],
      html: `<div style="width:26px;height:26px;border-radius:50%;display:flex;align-items:center;justify-content:center;font-size:15px;background:${conf ? "#fef3c7" : "#fff"};border:2px solid ${conf ? "#d97706" : "#1d4ed8"};box-shadow:0 1px 4px rgba(0,0,0,.35)">${ic}</div>` });
  }
  function popup(x) {
    const [nm] = tipo(x.tipo);
    return `<div style="font-size:13px;min-width:190px"><b>${esc(x.nome)}</b><br>${esc(nm)}${x.esfera && x.esfera !== "municipal" ? ` · <span style="color:#b45309">${esc(x.esfera)}</span>` : ""}
      ${x.endereco ? `<br>${esc(x.endereco)}${x.bairro ? " – " + esc(x.bairro) : ""}` : ""}${x.telefone ? `<br>Tel.: ${esc(x.telefone)}` : ""}${x.horario ? `<br>Horário: ${esc(x.horario)}` : ""}
      <br><span style="color:#667;font-size:11.5px">Fonte: ${esc(x.fonte || "cadastro")}${x.conferido ? " · conferido" : " · a conferir"}</span>
      ${gestor() ? `<div style="margin-top:6px;display:flex;gap:4px;flex-wrap:wrap">${x.ativo === false || !x.conferido ? `<button data-esok="${esc(x.id)}">É municipal ✓</button>` : ""}${x.ativo !== false ? `<button data-esno="${esc(x.id)}">Não é municipal</button>` : ""}<button data-esed="${esc(x.id)}">Editar</button></div>` : ""}</div>`;
  }
  function desenha() {
    if (!layer) return; layer.clearLayers();
    for (const x of E) { if (x.ativo === false && !(verConferir && gestor())) continue; if (typeof x.lat !== "number" || typeof x.lon !== "number") continue;
      const m = L.marker([x.lat, x.lon], { icon: icone(x), zIndexOffset: -200, title: x.nome }).bindPopup(popup(x));
      m.on("popupopen", ev => { const el = ev.popup.getElement(); if (el) el.onclick = acao; }); layer.addLayer(m); }
  }
  async function salvar(id, dados) { try { await K.db.collection("estabelecimentos").doc(id).set({ ...dados, editado: true, por: (K.ME && K.ME.nome) || "", em: Date.now() }, { merge: true }); } catch (e) { alert("Não foi possível salvar: " + (e.code || e.message)); } }
  function acao(e) {
    const b = e.target.closest("button"); if (!b) return; const id = b.dataset.esok || b.dataset.esno || b.dataset.esed; const x = E.find(y => y.id === id); if (!x) return;
    if (b.dataset.esok) salvar(id, { ativo: true, conferido: true, esfera: "municipal" });
    if (b.dataset.esno) { if (confirm(`Marcar "${x.nome}" como não municipal? Ele some do mapa (fica guardado).`)) salvar(id, { ativo: false, conferido: true, esfera: "não municipal" }); }
    if (b.dataset.esed) editar(x);
  }
  function editar(x) {
    const nome = prompt("Nome do estabelecimento:", x.nome || ""); if (nome === null || !nome.trim()) return;
    const t = prompt("Tipo: " + Object.keys(TIPOS).join(", "), x.tipo || "escola"); if (t === null) return;
    const end = prompt("Endereço (opcional):", x.endereco || ""); if (end === null) return;
    const tel = prompt("Telefone (opcional):", x.telefone || ""); if (tel === null) return;
    salvar(x.id, { nome: nome.trim().slice(0, 120), tipo: TIPOS[t.trim()] ? t.trim() : "outro", endereco: end.trim().slice(0, 160), telefone: tel.trim().slice(0, 40), conferido: true });
  }
  function novo(lat, lon) {
    const nome = prompt("Nome do novo estabelecimento municipal:"); if (!nome || !nome.trim()) return;
    const t = prompt("Tipo: " + Object.keys(TIPOS).join(", "), "escola"); if (t === null) return;
    const id = "cad_" + Date.now().toString(36);
    salvar(id, { nome: nome.trim().slice(0, 120), tipo: TIPOS[t.trim()] ? t.trim() : "outro", lat, lon, fonte: "cadastro GMI", ativo: true, conferido: true, esfera: "municipal", endereco: "", bairro: "", telefone: "", horario: "" });
  }
  /* Central › Gerenciar: lista com filtros (ativos / a conferir / não municipais), busca e ações */
  let filtro = "conferir", busca = "";
  function gerenciar() {
    let m = document.getElementById("estM");
    if (!m) { m = document.createElement("div"); m.id = "estM"; m.className = "modal on"; m.style.zIndex = "4000"; document.body.appendChild(m);
      m.onclick = e => { if (e.target === m || e.target.closest("#estX")) { m.hidden = true; m.classList.remove("on"); return; } const ir = e.target.closest("[data-esir]"); if (ir) { const x = E.find(y => y.id === ir.dataset.esir); if (x && K.map) { m.hidden = true; m.classList.remove("on"); K.map.setView([x.lat, x.lon], 17); } return; }
        if (e.target.closest("#estNovo")) { m.hidden = true; m.classList.remove("on"); picking = true; K.map.getContainer().style.cursor = "crosshair"; alert("Clique no mapa onde fica o estabelecimento."); return; }
        if (e.target.closest("#estVer")) { verConferir = !verConferir; desenha(); lista(); return; } acao(e); };
      m.oninput = e => { if (e.target.id === "estBusca") { busca = e.target.value; lista(false); } };
      m.onchange = e => { if (e.target.id === "estFil") { filtro = e.target.value; lista(); } }; }
    m.hidden = false; m.classList.add("on"); lista();
  }
  function lista(redesenha = true) {
    const m = document.getElementById("estM"); if (!m) return;
    const f = s => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase(), q = f(busca);
    const L0 = E.filter(x => filtro === "todos" || (filtro === "ativos" ? x.ativo !== false : filtro === "conferir" ? !x.conferido : x.ativo === false && x.conferido))
      .filter(x => !q || f(`${x.nome} ${x.endereco} ${x.bairro} ${tipo(x.tipo)[0]}`).includes(q)).sort((a, b) => String(a.nome).localeCompare(String(b.nome), "pt"));
    const n = k => E.filter(x => k === "ativos" ? x.ativo !== false : k === "conferir" ? !x.conferido : x.ativo === false && x.conferido).length;
    const corpo = L0.slice(0, 300).map(x => `<tr><td>${tipo(x.tipo)[1]} <b>${esc(x.nome)}</b><div style="font-size:12px;color:var(--muted,#889)">${esc(tipo(x.tipo)[0])}${x.endereco ? " · " + esc(x.endereco) : ""}${x.bairro ? " – " + esc(x.bairro) : ""} · ${esc(x.fonte || "")}${x.esfera && x.esfera !== "municipal" ? " · " + esc(x.esfera) : ""}</div></td>
      <td style="white-space:nowrap">${x.ativo === false || !x.conferido ? `<button class="sm ok" data-esok="${esc(x.id)}">É municipal ✓</button> ` : ""}${x.ativo !== false || !x.conferido ? `<button class="sm" data-esno="${esc(x.id)}">Não é</button> ` : ""}<button class="sm" data-esed="${esc(x.id)}">Editar</button> <button class="sm" data-esir="${esc(x.id)}">Ver no mapa</button></td></tr>`).join("");
    const box = `<div class="box" style="max-width:860px;max-height:88vh;overflow:auto"><div style="display:flex;gap:8px;align-items:center"><h3 style="margin:0;flex:1">Estabelecimentos municipais</h3><button id="estX">Fechar</button></div>
      <p class="mut" style="margin:6px 0">Pontos vindos de fontes públicas (OpenStreetMap e CNES). Confira: <b>É municipal ✓</b> aparece no mapa de todos; <b>Não é</b> some do mapa. Quando a SETEC enviar a base do Conecta.í, ela entra aqui.</p>
      <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center"><select id="estFil" style="width:auto"><option value="conferir"${filtro === "conferir" ? " selected" : ""}>A conferir (${n("conferir")})</option><option value="ativos"${filtro === "ativos" ? " selected" : ""}>No mapa (${n("ativos")})</option><option value="nao"${filtro === "nao" ? " selected" : ""}>Não municipais (${n("nao")})</option><option value="todos"${filtro === "todos" ? " selected" : ""}>Todos (${E.length})</option></select>
      <input id="estBusca" placeholder="Buscar nome, endereço, bairro, tipo" value="${esc(busca)}" style="flex:1;min-width:180px"><button class="sm" id="estVer">${verConferir ? "Esconder" : "Mostrar"} os a conferir no mapa</button><button class="sm ok" id="estNovo">+ Incluir no mapa</button></div>
      <table style="margin-top:8px"><tbody id="estLista">${corpo || '<tr><td class="mut">Nada aqui.</td></tr>'}</tbody></table>${L0.length > 300 ? `<p class="mut">Mostrando 300 de ${L0.length}. Use a busca.</p>` : ""}</div>`;
    if (redesenha || !m.querySelector("#estLista")) { m.innerHTML = box; const i = m.querySelector("#estBusca"); if (i && !redesenha) { i.focus(); i.setSelectionRange(i.value.length, i.value.length); } }
    else m.querySelector("#estLista").innerHTML = corpo || '<tr><td class="mut">Nada aqui.</td></tr>';
  }
  /* app: aviso de proximidade (100 m), uma vez a cada 4 h por estabelecimento */
  const RAIO = 100, INTERVALO = 4 * 36e5;
  function perto(lat, lon) {
    if (!lat || !lon || !E.length) return null;
    let m = null; for (const x of ativos()) { if (typeof x.lat !== "number") continue; const d = dist(lat, lon, x.lat, x.lon); if (d <= RAIO && (!m || d < m.d)) m = { x, d }; }
    if (!m) return null;
    const k = "gmiEstAv_" + m.x.id; let ult = 0; try { ult = +localStorage.getItem(k) || 0; } catch (e) { }
    if (Date.now() - ult < INTERVALO) return null; try { localStorage.setItem(k, String(Date.now())); } catch (e) { }
    const [nm, ic] = tipo(m.x.tipo), txt = `${ic} Próximo a estabelecimento municipal: ${m.x.nome} (${nm}) – ${Math.round(m.d)} m`;
    if (K && K.toast) K.toast(txt); return { ...m.x, d: Math.round(m.d), texto: txt };
  }
  return { iniciar, perto, TIPOS, _E: () => E };
})();
