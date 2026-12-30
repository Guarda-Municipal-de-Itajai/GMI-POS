/* GMI – Comunicados do Comando (30/12/2026). O Comando (Adm, Coordenação e Diretoria) publica avisos para a tropa: mudanças de função,
   orientações, datas. Na Central: Comando › Comunicados (escrever, ver quem já deu ciente, retirar). No app: cartão no Início até o GM
   tocar em "Ciente" (vale 30 dias). Aviso no celular ao publicar, ou no horário marcado (avisarEm), pela função do GMI-APP.
   Firestore: comunicados/{id}: { titulo, texto, por, porUid, em, avisarEm, retirado, ciente: {uid: ms} } – sem dados pessoais. */
window.GMI_COMUN = (function () {
  "use strict";
  const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const dh = t => t ? new Date(t).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "";
  const DIAS = 30 * 864e5;
  let L = [], off = null, cbs = [];
  function ouvir(db, cb) {
    if (cb) cbs.push(cb); if (off || !db) return;
    off = db.collection("comunicados").where("em", ">=", Date.now() - DIAS).onSnapshot(s => { L = s.docs.map(d => ({ id: d.id, ...d.data() })).filter(c => !c.retirado).sort((a, b) => b.em - a.em); cbs.forEach(f => { try { f(L); } catch (_) { } }); }, () => { });
  }
  /* app: cartão no Início com os comunicados sem ciente */
  function naHome(el, ctx) {
    if (!el) return; const v = el.querySelector("#comunCard"); if (v) v.remove();
    const uid = ctx.U.uid, P = L.filter(c => !(c.ciente || {})[uid]); if (!P.length) return;
    const d = document.createElement("div"); d.id = "comunCard";
    d.innerHTML = P.map(c => `<div class="card" style="padding:14px;margin:0 0 12px;border:2px solid #001A67">
      <div style="font-size:12px;font-weight:800;letter-spacing:.04em;color:#001A67">COMUNICADO DO COMANDO · ${esc(dh(c.em).slice(0, 10))}</div>
      <div style="font-size:16px;font-weight:800;margin:4px 0">${esc(c.titulo)}</div>
      <div style="font-size:14px;white-space:pre-wrap">${esc(c.texto)}</div>
      <div class="mut" style="font-size:12px;margin-top:6px">${esc(c.por || "")}</div>
      <button type="button" class="ok" data-comok="${esc(c.id)}" style="width:100%;margin-top:10px">Ciente</button></div>`).join("");
    el.prepend(d);
    d.querySelectorAll("[data-comok]").forEach(b => b.onclick = async () => { b.disabled = true;
      try { await ctx.db.collection("comunicados").doc(b.dataset.comok).update({ ["ciente." + uid]: Date.now() }); } catch (e) { b.disabled = false; alert("Não foi possível: " + (e.code === "unavailable" ? "sem internet." : (e.code || e.message))); } });
  }
  /* Central: escrever e acompanhar */
  function central(cx) {
    const { db, ME, el } = cx; if (!el) return null; let form = false, T = 0;
    db.collection("users").where("role", "in", ["guarnicao", "supervisao", "nic", "diretoria", "coordenacao", "comando", "central"]).get().then(s => { T = s.docs.filter(d => !d.data().externo).length; render(); }).catch(() => { });
    ouvir(db, () => { if (!form) render(); });
    function render() {
      el.innerHTML = `<h2>Comunicados</h2><p class="mut" style="margin-top:0">Avisos do Comando para a tropa (mudança de função, orientações, datas). Aparecem no Início do app até o GM tocar em "Ciente" e geram um aviso no celular. Não escreva dados pessoais nem de ocorrências.</p>
        <button class="ok" id="coN" style="width:auto">+ Novo comunicado</button>
        <div id="coF"></div>
        ${L.length ? L.map(c => { const n = Object.keys(c.ciente || {}).length; return `<div class="card" style="padding:12px;margin:10px 0"><b>${esc(c.titulo)}</b> <span class="mut" style="font-size:12.5px">· ${esc(dh(c.em))} · ${esc(c.por || "")}${c.avisarEm && c.avisarEm > Date.now() ? ` · aviso no celular em ${esc(dh(c.avisarEm))}` : ""}</span>
          <div style="white-space:pre-wrap;font-size:14px;margin:6px 0">${esc(c.texto)}</div>
          <div class="mut" style="font-size:12.5px">${n} ciente(s)${T ? ` de ${T}` : ""} <button class="sm no" data-coret="${esc(c.id)}" style="margin-left:8px">Retirar</button></div></div>`; }).join("") : '<p class="mut">Nenhum comunicado nos últimos 30 dias.</p>'}`;
      el.querySelector("#coN").onclick = () => { form = true; el.querySelector("#coF").innerHTML = `<div class="card" style="padding:12px;margin:10px 0">
        <label>Título</label><input id="coT" maxlength="120" placeholder="Ex.: Mudanças de função em janeiro">
        <label>Texto</label><textarea id="coX" rows="6" maxlength="2000"></textarea>
        <label>Aviso no celular</label><select id="coA"><option value="">Agora, ao publicar</option><option value="m">Marcar dia e hora</option></select><input type="datetime-local" id="coAD" hidden>
        <div class="err" id="coE"></div><div style="display:flex;gap:6px;margin-top:8px"><button class="pri" id="coS">Publicar</button><button id="coC">Cancelar</button></div></div>`;
        const q = s => el.querySelector(s); q("#coA").onchange = () => { q("#coAD").hidden = q("#coA").value !== "m"; };
        q("#coC").onclick = () => { form = false; render(); };
        q("#coS").onclick = async () => { const t = q("#coT").value.trim(), x = q("#coX").value.trim(), m = q("#coA").value === "m" ? new Date(q("#coAD").value).getTime() : 0;
          if (t.length < 3 || x.length < 3) { q("#coE").textContent = "Escreva o título e o texto."; return; } if (q("#coA").value === "m" && !(m > Date.now())) { q("#coE").textContent = "Escolha dia e hora no futuro."; return; }
          q("#coS").disabled = true; try { await db.collection("comunicados").add({ titulo: t, texto: x, por: ME.nome || "", porUid: ME.uid, em: Date.now(), avisarEm: m || Date.now(), retirado: false, ciente: {} }); form = false; render(); }
          catch (e) { q("#coS").disabled = false; q("#coE").textContent = "Não publicou: " + (e.code || e.message); } }; };
      el.querySelectorAll("[data-coret]").forEach(b => b.onclick = async () => { if (!confirm("Retirar este comunicado do app?")) return;
        try { await db.collection("comunicados").doc(b.dataset.coret).update({ retirado: true, retiradoPor: ME.nome || "", retiradoEm: Date.now() }); } catch (e) { alert("Não foi possível: " + (e.code || e.message)); } });
    }
    render(); return { recarregar: () => { form = false; render(); } };
  }
  return { ouvir, naHome, central };
})();
