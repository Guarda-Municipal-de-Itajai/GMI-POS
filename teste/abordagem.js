/* Registrar abordagem (29/12/2026) – botão do app: a abordagem feita na ronda, com local pelo GPS, motivo (fundada
   suspeita), resultado e, para quem tem acesso aos Abordados, a ligação com as fichas já cadastradas (a abordagem entra
   na ficha). Gera o relatório da abordagem. Grava em abordagens/{id} (regras: o GM grava a sua; ele e a Central,
   Supervisão e Comando leem). Sem nomes nem CPF no registro: as pessoas ficam só nos Abordados. Ver ABORDAGEM.md. */
window.GMI_ABG = (function () {
  "use strict";
  const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const semAc = s => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  const busca = s => semAc(s).toUpperCase().replace(/\s+/g, " ").trim();
  const MOTIVOS = ["Atitude suspeita", "Local de incidência de crimes", "Características compatíveis com ocorrência recente", "Denúncia ou solicitação", "Apoio a outra guarnição ou força", "Veículo em situação suspeita ou irregular", "Outro"];
  const RESULT = ["Liberado(s) sem alteração", "Orientado(s)", "Encaminhado(s) à delegacia", "Apreensão de objeto ou substância", "Mandado de prisão cumprido", "Veículo recolhido ou notificado", "Outro"];
  const TIPOS = [["pessoa", "Pessoa(s)"], ["veiculo", "Veículo"], ["pessoa_veiculo", "Pessoa(s) e veículo"]];
  const PESSOAL = /\b\d{3}\.?\d{3}\.?\d{3}-?\d{2}\b|\(?\d{2}\)?\s?9?\d{4}-?\d{4}/;
  const hoje = () => new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10);
  const hhmm = t => new Date(t).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
  let F = null;
  function modal() {
    let m = document.getElementById("mAbg"); if (m) return m;
    m = document.createElement("div"); m.className = "modal"; m.id = "mAbg"; m.innerHTML = `<div class="box" id="mAbgBox"></div>`; document.body.appendChild(m); return m;
  }
  async function endereco(la, lo) {
    try { const ctl = new AbortController(); setTimeout(() => ctl.abort(), 6000);
      const r = await fetch(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${la}&lon=${lo}&zoom=18&addressdetails=1&accept-language=pt-BR`, { signal: ctl.signal });
      const j = await r.json(), a = j.address || {}; return { rua: [a.road || a.pedestrian || a.footway || "", a.house_number || ""].filter(Boolean).join(", "), bairro: a.suburb || a.neighbourhood || a.city_district || "" };
    } catch (_) { return { rua: "", bairro: "" }; }
  }
  /* c = { db, U, S:{turnoId,viatura,setor}|null, pos:{lat,lon,acc}|null, feita(reg), abrirAbordados?() } */
  async function abrir(c) {
    const m = modal(), box = m.querySelector("#mAbgBox"), acesso = !!(window.GMI && GMI.pode(c.U, "abordados"));
    F = { t: Date.now(), pos: c.pos || null, rua: "", bairro: "", ids: [], nomes: {} };
    box.innerHTML = `<h2 style="margin:0 0 4px">Registrar abordagem</h2><p class="mut" style="margin:0 0 8px;font-size:13.5px">Local e hora são preenchidos pelo GPS. Não escreva nomes, CPF ou telefone aqui${acesso ? ": ligue a pessoa pela ficha dos Abordados, abaixo" : ""}.</p>
      <div style="background:#EEF2FA;border-radius:12px;padding:9px 11px;font-size:13.5px;color:#0b1b3f" id="abgLoc">${F.pos ? `📍 Buscando o endereço… (GPS ±${Math.round(F.pos.acc || 0)} m)` : "📍 Sem posição do GPS agora: escreva o local."}</div>
      <label for="abgLocal">Local</label><input id="abgLocal" placeholder="Rua e número ou referência">
      <label>O que foi abordado</label><div class="row" id="abgTipo" style="gap:6px">${TIPOS.map(([k, n], i) => `<button type="button" data-abgt="${k}" class="${i === 0 ? "pri" : ""}" style="flex:1;min-height:42px;font-size:13.5px">${n}</button>`).join("")}</div>
      <div style="display:flex;gap:8px"><div style="flex:1"><label for="abgQtd">Pessoas abordadas</label><input id="abgQtd" type="number" min="0" max="50" value="1" inputmode="numeric"></div>
        <div style="flex:1" id="abgPlacaW" hidden><label for="abgPlaca">Placa</label><input id="abgPlaca" maxlength="8" placeholder="AAA0A00" style="text-transform:uppercase"></div></div>
      <label for="abgMot">Motivo (fundada suspeita)</label><select id="abgMot">${MOTIVOS.map(x => `<option>${esc(x)}</option>`).join("")}</select>
      <label for="abgRes">Resultado</label><select id="abgRes">${RESULT.map(x => `<option>${esc(x)}</option>`).join("")}</select>
      <label style="display:flex;gap:8px;align-items:center;margin-top:10px"><input type="checkbox" id="abgBusca" checked style="width:auto;min-height:0"> Houve busca pessoal</label>
      <label for="abgObs">Observação (sem nomes, CPF ou telefone)</label><textarea id="abgObs" rows="2" maxlength="600" placeholder="Ex.: dois indivíduos em frente ao comércio, nada de ilícito encontrado"></textarea>
      ${acesso ? `<div style="border:1px solid #dde3ef;border-radius:12px;padding:10px;margin-top:10px"><b style="font-size:14px">Pessoas já cadastradas nos Abordados</b>
        <input id="abgQ" placeholder="Nome, alcunha ou CPF" style="margin-top:6px">${window.GMI_RECON && GMI.pode(c.U, "reconhecimento") ? `<button type="button" id="abgRf" style="width:100%;margin-top:6px;min-height:40px">Reconhecer pelo rosto</button>` : ""}<div id="abgR"></div><div id="abgSel" style="display:flex;gap:6px;flex-wrap:wrap;margin-top:6px"></div>
        <p class="mut" style="font-size:12.5px;margin:6px 0 0">A abordagem entra na ficha de cada pessoa ligada. Pessoa nova: salve esta abordagem e depois cadastre em Abordados.</p></div>` : ""}
      <div id="abgErr" class="err" style="margin-top:8px"></div>
      <div class="row" style="margin-top:10px"><button type="button" id="abgX">Cancelar</button><button type="button" class="pri" id="abgOk">Salvar abordagem</button></div>`;
    m.classList.add("on");
    const $ = s => box.querySelector(s);
    let tipo = "pessoa";
    box.querySelectorAll("[data-abgt]").forEach(b => b.onclick = () => { tipo = b.dataset.abgt; box.querySelectorAll("[data-abgt]").forEach(x => x.classList.toggle("pri", x === b)); $("#abgPlacaW").hidden = tipo === "pessoa"; if (tipo === "veiculo" && $("#abgQtd").value === "1") $("#abgQtd").value = "0"; });
    $("#abgX").onclick = () => m.classList.remove("on");
    if (F.pos) endereco(F.pos.lat, F.pos.lon).then(e => { F.rua = e.rua; F.bairro = e.bairro; if (!$("#abgLocal").value) $("#abgLocal").value = [e.rua, e.bairro].filter(Boolean).join(" – "); $("#abgLoc").textContent = `📍 ${[e.rua, e.bairro].filter(Boolean).join(" – ") || "endereço não encontrado"} · ${hhmm(F.t)} (GPS ±${Math.round(F.pos.acc || 0)} m)`; });
    if (acesso) {
      let tq = null;
      const desenhaSel = () => { $("#abgSel").innerHTML = F.ids.map(id => `<span style="background:#001A67;color:#fff;border-radius:999px;padding:5px 10px;font-size:13px">${esc(F.nomes[id] || "ficha")} <button type="button" data-abgx="${id}" style="background:none;border:0;color:#F2C200;min-height:0;padding:0 0 0 4px;font-weight:800">×</button></span>`).join("");
        $("#abgSel").querySelectorAll("[data-abgx]").forEach(b => b.onclick = () => { F.ids = F.ids.filter(x => x !== b.dataset.abgx); desenhaSel(); }); };
      const rf = $("#abgRf"); if (rf) rf.onclick = () => GMI_RECON.abrir({ db: c.db, ME: c.U, aoEscolher: (id, nome) => { if (!F.ids.includes(id) && F.ids.length < 20) { F.ids.push(id); F.nomes[id] = nome || ""; } desenhaSel(); } });
      $("#abgQ").oninput = () => { clearTimeout(tq); const v = $("#abgQ").value.trim(), d = v.replace(/\D/g, ""), t = busca(v); if (v.length < 3) { $("#abgR").innerHTML = ""; return; }
        tq = setTimeout(async () => { try { const L = [];
          if (d.length === 11) (await c.db.collection("abordados").where("cpf", "==", d).limit(5).get()).forEach(x => L.push({ id: x.id, ...x.data() }));
          else (await c.db.collection("abordados").where("nomeBusca", ">=", t).where("nomeBusca", "<=", t + "\uf8ff").limit(6).get()).forEach(x => L.push({ id: x.id, ...x.data() }));
          const vis = L.filter(x => !x.retirado);
          $("#abgR").innerHTML = vis.length ? vis.map(x => `<button type="button" data-abgp="${esc(x.id)}" style="display:block;width:100%;text-align:left;margin-top:4px;min-height:40px"><b>${esc(x.nome || "")}</b>${x.alcunha ? ` (${esc(x.alcunha)})` : ""}<span class="mut" style="font-size:12px"> · ${esc(x.nasc || "")}</span></button>`).join("") : `<p class="mut" style="font-size:13px;margin:6px 0 0">Ninguém encontrado.</p>`;
          $("#abgR").querySelectorAll("[data-abgp]").forEach(b => b.onclick = () => { const x = vis.find(y => y.id === b.dataset.abgp); if (x && !F.ids.includes(x.id) && F.ids.length < 20) { F.ids.push(x.id); F.nomes[x.id] = x.nome || ""; } $("#abgQ").value = ""; $("#abgR").innerHTML = ""; desenhaSel(); });
        } catch (e) { $("#abgR").innerHTML = `<p class="mut" style="font-size:13px">Sem acesso à busca agora.</p>`; } }, 350); };
    }
    $("#abgOk").onclick = async () => {
      const local = $("#abgLocal").value.trim(), obs = $("#abgObs").value.trim(), qtd = Math.max(0, Math.min(50, parseInt($("#abgQtd").value, 10) || 0)), E = $("#abgErr");
      if (!local && !F.pos) { E.textContent = "Informe o local."; return; }
      if (PESSOAL.test(local + " " + obs)) { E.textContent = "Parece haver CPF ou telefone no texto. Retire antes de salvar."; return; }
      if (tipo !== "veiculo" && !qtd) { E.textContent = "Informe quantas pessoas foram abordadas."; return; }
      const b = $("#abgOk"); b.disabled = true; b.textContent = "Salvando…";
      const S = c.S || {}, uid = firebase.auth().currentUser.uid, FV = firebase.firestore.FieldValue;
      const reg = { uid, gm: c.U.nome || "", turnoId: S.turnoId || "", vtr: String(S.viatura || ""), setor: String(S.setor || ""), data: hoje(), hora: hhmm(F.t), t: F.t,
        lat: F.pos ? +F.pos.lat.toFixed(6) : null, lon: F.pos ? +F.pos.lon.toFixed(6) : null, acc: F.pos ? Math.round(F.pos.acc || 0) : null, local: local.slice(0, 160), bairro: String(F.bairro || "").slice(0, 80),
        tipo, qtd, motivo: $("#abgMot").value, resultado: $("#abgRes").value, busca: $("#abgBusca").checked, placa: tipo === "pessoa" ? "" : $("#abgPlaca").value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 7), obs: obs.slice(0, 600), abordadoIds: F.ids.slice(), em: FV.serverTimestamp() };
      try {
        const ref = c.db.collection("abordagens").doc(); await ref.set(reg);
        for (const id of F.ids) {   // a abordagem entra na ficha de cada pessoa ligada
          const r = c.db.collection("abordados").doc(id);
          await r.collection("abordagens").add({ em: FV.serverTimestamp(), uid, gm: reg.gm, vtr: reg.vtr, turnoId: reg.turnoId, lat: reg.lat, lon: reg.lon, acc: reg.acc, local: reg.local, origem: "abordagem", abordagemId: ref.id, motivo: reg.motivo, resultado: reg.resultado }).catch(() => { });
          await r.update({ nAbordagens: FV.increment(1), ultima: { em: F.t, local: reg.local, lat: reg.lat, lon: reg.lon, vtr: reg.vtr, gm: reg.gm }, atualizadoPor: uid, atualizadoEm: FV.serverTimestamp() }).catch(() => { });
        }
        /* duas ou mais fichas na MESMA abordagem: aí sim estavam juntas (vínculo nas fichas, "mesma abordagem") */
        if (F.ids.length > 1 && window.GMI_ABORD && GMI_ABORD.ligaPar) { const u = { em: F.t, local: reg.local, lat: reg.lat, lon: reg.lon, vtr: reg.vtr };
          for (let i = 0; i < F.ids.length; i++) for (let j = i + 1; j < F.ids.length; j++) { try { await GMI_ABORD.ligaPar(c.db, F.ids[i], F.nomes[F.ids[i]] || "", u, { id: F.ids[j], nome: F.nomes[F.ids[j]] || "", ultima: u }, { abordagemId: ref.id }); } catch (_) { } } }
        const feito = { id: ref.id, ...reg, em: F.t, nomes: F.ids.map(id => F.nomes[id]) };
        try { c.feita && c.feita(feito); } catch (_) { }
        relatorio(feito, c);
      } catch (e) { E.textContent = "Não foi possível salvar: " + (e.code || e.message); b.disabled = false; b.textContent = "Salvar abordagem"; }
    };
  }
  function texto(a, comNomes) {
    const T = TIPOS.find(x => x[0] === a.tipo);
    return [`RELATÓRIO DE ABORDAGEM – GUARDA MUNICIPAL DE ITAJAÍ`, `Data: ${a.data.split("-").reverse().join("/")}  Hora: ${a.hora}`, `Local: ${a.local}${a.bairro && !String(a.local).includes(a.bairro) ? " – " + a.bairro : ""}${a.lat != null ? `\nCoordenadas: ${a.lat}, ${a.lon} (GPS ±${a.acc} m)` : ""}`,
      a.vtr ? `VTR: ${a.vtr}${a.setor ? "  Setor: " + a.setor : ""}` : "", `Guarda responsável: ${a.gm}`, `Abordado: ${T ? T[1] : a.tipo}${a.qtd ? ` – ${a.qtd} pessoa(s)` : ""}${a.placa ? ` – placa ${a.placa}` : ""}`,
      `Motivo (fundada suspeita): ${a.motivo}`, `Busca pessoal: ${a.busca ? "sim" : "não"}`, `Resultado: ${a.resultado}`, a.obs ? `Observação: ${a.obs}` : "",
      comNomes && a.nomes && a.nomes.length ? `Pessoas ligadas aos Abordados: ${a.nomes.join(", ")}` : (a.abordadoIds && a.abordadoIds.length ? `Pessoas ligadas aos Abordados: ${a.abordadoIds.length}` : "")].filter(Boolean).join("\n");
  }
  function relatorio(a, c) {
    const m = modal(), box = m.querySelector("#mAbgBox"), t = texto(a, true);
    box.innerHTML = `<h2 style="margin:0 0 4px">Abordagem registrada</h2><p class="mut" style="margin:0 0 8px;font-size:13.5px">Já está na Central${a.abordadoIds && a.abordadoIds.length ? " e na ficha das pessoas ligadas" : ""}. O relatório abaixo é o registro oficial: não envie por aplicativo de mensagem (NGA 002/2026, art. 90).</p>
      <pre style="white-space:pre-wrap;background:#EEF2FA;color:#0b1b3f;border-radius:12px;padding:10px;font-size:13px;margin:0">${esc(t)}</pre>
      <div class="row" style="margin-top:10px"><button type="button" id="abgPdf">Imprimir / PDF</button><button type="button" class="pri" id="abgFim">Fechar</button></div>`;
    box.querySelector("#abgFim").onclick = () => m.classList.remove("on");
    box.querySelector("#abgPdf").onclick = () => { const w = window.open("", "_blank"); if (!w) return; w.document.write(`<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8"><title>Relatório de abordagem</title><style>body{font-family:Arial,sans-serif;margin:24px;color:#0b1b3f}pre{white-space:pre-wrap;font:14px/1.5 Arial,sans-serif}.r{font-size:11px;color:#5b6884;border-top:1px solid #dde3ef;margin-top:16px;padding-top:6px}</style></head><body>${GMI.timbre("Relatório de abordagem")}<pre>${esc(t)}</pre><div class="r">Gerado pelo sistema da Guarda Municipal de Itajaí em ${new Date().toLocaleString("pt-BR")}. Uso restrito ao serviço.</div></body></html>`); w.document.close(); setTimeout(() => { try { w.print(); } catch (_) { } }, 400); };
  }
  return { abrir, texto, MOTIVOS, RESULT };
})();
