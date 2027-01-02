/* GMI – Passagens por um local (30/12/2026), na aba Estatísticas da Central. Marca-se um ponto no mapa, escolhe-se o raio e os dias:
   o sistema lê os trajetos das viaturas no período e mostra quantas guarnições passaram ali, quando (dia e hora), quanto tempo ficaram,
   e desenha no mapa as rotas que passaram pelo local. Cada leitura de trajeto fica registrada (acessosTrilha, LGPD), como nas Estatísticas. */
window.GMI_PASS = (function () {
  "use strict";
  let C = null, marca = null, raio = null, camada = null, escolhendo = false, R = null;
  const CORES = ["#2563eb", "#dc2626", "#16a34a", "#9333ea", "#ea580c", "#0891b2", "#ca8a04", "#db2777", "#4f46e5", "#65a30d"];
  const dist = (a, b, c, d) => { const r = Math.PI / 180, x = (d - b) * r * Math.cos((a + c) / 2 * r), y = (c - a) * r; return 6371000 * Math.hypot(x, y); };
  const hm = t => new Date(t).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
  const dmy = t => new Date(t).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" });
  const fmin = m => m >= 60 ? Math.floor(m / 60) + "h" + String(Math.round(m % 60)).padStart(2, "0") : Math.max(1, Math.round(m)) + " min";
  function iniciar(c) {
    C = c; const box = C.el; if (!box) return;
    camada = L.layerGroup().addTo(C.map);
    box.innerHTML = `<details id="pasD" style="margin:10px 0;border:1px solid var(--line);border-radius:12px;padding:10px 12px"><summary style="cursor:pointer;font-weight:800">📍 Passagens por um local <span class="mut" style="font-weight:400;font-size:12.5px">quantas guarnições passaram, rotas e horários</span></summary>
      <div style="margin-top:8px">
        <div class="acts" style="align-items:center;margin-top:0"><button class="sm pri" id="pasMarca">Marcar o local no mapa</button><span class="mut" id="pasPos" style="font-size:12.5px">Nenhum local marcado.</span></div>
        <div class="g3"><div><label for="pasRaio">Raio</label><select id="pasRaio">${[50, 100, 150, 200, 300, 500].map(r => `<option value="${r}"${r === 100 ? " selected" : ""}>${r} m</option>`).join("")}</select></div>
          <div><label for="pasDe">De</label><input type="date" id="pasDe"></div><div><label for="pasAte">Até</label><input type="date" id="pasAte"></div></div>
        <div class="acts" style="align-items:center"><button class="sm" data-pasp="0">Hoje</button><button class="sm" data-pasp="1">Ontem</button><button class="sm" data-pasp="7">7 dias</button><button class="sm" data-pasp="30">30 dias</button>
          <label style="display:flex;gap:6px;align-items:center;margin:0;font-size:13px"><input type="checkbox" id="pasCompleta" style="width:18px;height:18px"> rota completa do turno</label></div>
        <div class="acts"><button class="ok" id="pasGo">Analisar passagens</button><button class="sm" id="pasLimpa">Limpar</button></div>
        <div id="pasOut"></div></div></details>`;
    const $ = s => box.querySelector(s), h = C.hoje();
    $("#pasDe").value = C.addDia(h, -6); $("#pasAte").value = h;
    box.querySelectorAll("[data-pasp]").forEach(b => b.onclick = () => { const n = +b.dataset.pasp; $("#pasAte").value = n === 1 ? C.addDia(h, -1) : h; $("#pasDe").value = n <= 1 ? $("#pasAte").value : C.addDia(h, -(n - 1)); });
    $("#pasMarca").onclick = () => { escolhendo = true; C.map.getContainer().style.cursor = "crosshair"; $("#pasPos").textContent = "Toque no mapa, no local que quer analisar."; };
    $("#pasRaio").onchange = () => { if (raio) raio.setRadius(+$("#pasRaio").value); };
    C.map.on("click", e => { if (!escolhendo) return; escolhendo = false; C.map.getContainer().style.cursor = ""; poeMarca(e.latlng.lat, e.latlng.lng); });
    $("#pasGo").onclick = analisar;
    $("#pasLimpa").onclick = () => { camada.clearLayers(); marca = raio = null; R = null; $("#pasOut").innerHTML = ""; $("#pasPos").textContent = "Nenhum local marcado."; };
    $("#pasCompleta").onchange = () => { if (R) desenha(); };
  }
  function poeMarca(lat, lon) {
    const $ = s => C.el.querySelector(s);
    if (marca) { camada.removeLayer(marca); camada.removeLayer(raio); }
    marca = L.marker([lat, lon], { draggable: true }).addTo(camada).on("dragend", e => { const p = e.target.getLatLng(); raio.setLatLng(p); $("#pasPos").textContent = `Local: ${p.lat.toFixed(5)}, ${p.lng.toFixed(5)} (arraste para ajustar)`; });
    raio = L.circle([lat, lon], { radius: +$("#pasRaio").value, color: "#F2C200", weight: 2, fillOpacity: .12 }).addTo(camada);
    $("#pasPos").textContent = `Local: ${lat.toFixed(5)}, ${lon.toFixed(5)} (arraste para ajustar)`;
  }
  /* passagens de um trajeto pelo círculo: pontos seguidos dentro do raio (intervalo de até 5 min entre pontos) formam uma passagem */
  function passagens(pts, lat, lon, r) {
    const P = []; let cur = null;
    for (const p of pts) { const d = dist(lat, lon, p[0], p[1]);
      if (d <= r) { if (cur && p[2] - cur.fim <= 5 * 6e4) { cur.fim = p[2]; cur.min = Math.min(cur.min, d); cur.n++; } else { if (cur) P.push(cur); cur = { ini: p[2], fim: p[2], min: d, n: 1 }; } } }
    if (cur) P.push(cur); return P;
  }
  async function analisar() {
    const $ = s => C.el.querySelector(s), out = $("#pasOut");
    if (!marca) { out.innerHTML = '<p class="err">Marque o local no mapa primeiro.</p>'; return; }
    let de = $("#pasDe").value || C.hoje(), ate = $("#pasAte").value || de; if (ate < de) [de, ate] = [ate, de];
    const dias = []; for (let d = de; d <= ate && dias.length < 31; d = C.addDia(d, 1)) dias.push(d);
    const p = marca.getLatLng(), r = +$("#pasRaio").value; $("#pasGo").disabled = true;
    try {
      out.innerHTML = `<p class="mut">Carregando os turnos de ${dias.length} dia(s)…</p>`;
      const T = (await Promise.all(dias.map(d => C.db.collection("turnos").where("data", "==", d).get().then(s => s.docs.map(x => ({ id: x.id, ...x.data() })))))).flat().filter(t => !t.teste);
      if (T.length > 250) { out.innerHTML = `<p class="err">São ${T.length} turnos: escolha um período menor (até cerca de 250 turnos).</p>`; return; }
      const res = []; let n = 0;
      await Promise.all(T.map(async t => {
        C.logTrilha(t, "Estatísticas (passagens por local)");
        const s = await C.db.collection("turnos").doc(t.id).collection("trilha").get(); const pts = [];
        s.docs.forEach(x => (x.data().pts || []).forEach(y => pts.push([y.lat, y.lon, y.t])));
        pts.sort((a, b) => a[2] - b[2]); out.innerHTML = `<p class="mut">Lendo trajetos… ${++n} de ${T.length}</p>`;
        const P = passagens(pts, p.lat, p.lng, r); if (P.length) res.push({ t, pts, P });
      }));
      R = { res, lat: p.lat, lon: p.lng, r, de, ate, nT: T.length };
      render(); desenha();
    } catch (e) { out.innerHTML = `<p class="err">Não foi possível: ${C.esc(e.code || e.message)}</p>`; }
    finally { $("#pasGo").disabled = false; }
  }
  function render() {
    const out = C.el.querySelector("#pasOut"), esc = C.esc, { res, r, de, ate, nT } = R;
    const L2 = res.flatMap((x, i) => x.P.map(p => ({ ...p, t: x.t, i }))).sort((a, b) => a.ini - b.ini);
    const vtrs = new Set(res.map(x => x.t.viatura)), tot = L2.reduce((s, p) => s + (p.fim - p.ini) / 6e4, 0);
    const hr = Array(24).fill(0); L2.forEach(p => hr[new Date(p.ini).getHours()]++); const mx = Math.max(1, ...hr);
    const porDia = {}; L2.forEach(p => { const k = dmy(p.ini); porDia[k] = (porDia[k] || 0) + 1; });
    out.innerHTML = `<div class="kpi"><div><b>${L2.length}</b><span>passagens a até ${r} m</span></div><div><b>${res.length}</b><span>guarnições (turnos) de ${nT}</span></div><div><b>${vtrs.size}</b><span>viaturas</span></div><div><b>${fmin(tot)}</b><span>tempo total no local</span></div></div>
      <p class="mut" style="font-size:12.5px;margin:4px 0">${C.dataBR(de)} a ${C.dataBR(ate)}. Passagem = trecho do trajeto dentro do raio; parada longa conta como uma passagem com mais tempo.</p>
      ${L2.length ? `<h3 style="margin:10px 0 4px">Por horário</h3><div class="hb">${hr.map((n, h) => `<i style="height:${Math.round(n / mx * 100)}%;background:#2563eb" title="${h}h: ${n}"></i>`).join("")}</div><div class="hbl">${hr.map((n, h) => `<span>${h % 3 === 0 ? h : ""}</span>`).join("")}</div>
      <h3 style="margin:10px 0 4px">Por dia</h3><p class="mut" style="margin:0">${Object.entries(porDia).map(([d, n]) => `${d}: <b style="color:var(--ink)">${n}</b>`).join(" • ")}</p>
      <h3 style="margin:10px 0 4px">Passagens</h3><table><thead><tr><th>Dia e hora</th><th>Viatura / guarnição</th><th>Tempo</th></tr></thead><tbody>${L2.map(p => `<tr><td>${dmy(p.ini)} ${hm(p.ini)}${p.fim - p.ini > 6e4 ? "–" + hm(p.fim) : ""}</td><td><span style="display:inline-block;width:10px;height:10px;border-radius:50%;background:${CORES[p.i % CORES.length]};margin-right:4px"></span><b>VTR ${esc(p.t.viatura || "—")}</b> <span class="mut">${esc(p.t.gms || p.t.comandante || "")}</span></td><td>${fmin((p.fim - p.ini) / 6e4)}${p.min < 30 ? "" : ` <span class="mut">(a ${Math.round(p.min)} m)</span>`}</td></tr>`).join("")}</tbody></table>` : '<p class="mut">Nenhuma viatura passou dentro do raio no período.</p>'}`;
  }
  function desenha() {
    camada.eachLayer(l => { if (l !== marca && l !== raio) camada.removeLayer(l); });
    const completa = C.el.querySelector("#pasCompleta").checked, bb = [];
    R.res.forEach((x, i) => { const cor = CORES[i % CORES.length];
      const seg = completa ? [x.pts] : x.P.map(p => x.pts.filter(q => q[2] >= p.ini - 15 * 6e4 && q[2] <= p.fim + 15 * 6e4));
      seg.forEach(s => { if (s.length > 1) { const ll = s.map(q => [q[0], q[1]]); L.polyline(ll, { color: cor, weight: 4, opacity: .8 }).bindTooltip(`VTR ${C.esc(x.t.viatura || "—")} · ${dmy(s[0][2])} ${hm(s[0][2])}–${hm(s[s.length - 1][2])}`).addTo(camada); bb.push(...ll); } });
    });
    if (bb.length) C.map.fitBounds(L.latLngBounds(bb.concat([[R.lat, R.lon]])).pad(0.15)); else C.map.setView([R.lat, R.lon], 16);
  }
  const esconde = () => { if (C && camada && C.map.hasLayer(camada)) C.map.removeLayer(camada); };
  const mostra = () => { if (C && camada && !C.map.hasLayer(camada)) camada.addTo(C.map); };
  return { iniciar, esconde, mostra, marcar: (lat, lon) => poeMarca(lat, lon) };
})();
