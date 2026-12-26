/* GMI – Central: aba "ROMU" (guarnição da ROMU). Veem: Adm, Coordenação, Diretoria, Supervisão, NIC e os GMs marcados como ROMU
   (GMI.pode(ME, "romu"), em comum.js). Funcionalidades definidas pelo Diretor Operacional:
   1. Abordados (abordados.js; ver ABORDADOS.md). 2. Ocorrências (ocorrenciasromu.js; ver OCORRENCIAS_ROMU.md). Os dados ficam só no Firestore, protegidos pelas regras (abordVer). */
(function () {
  "use strict";
  const $ = s => document.querySelector(s);
  let ini = false, cx = null;
  function iniciar(o) {
    const b = $("#tabRomu"); if (!b) return;
    cx = o; b.hidden = !GMI.pode(o.ME, "romu") && !GMI.pode(o.ME, "abordados"); if (b.hidden || ini) return; ini = true;
    render();
  }
  let sub = "abd";
  function render() {
    const el = $("#t-romu"); if (!el) return;
    if (!el.dataset.ok) {
      el.dataset.ok = "1";
      el.innerHTML = '<p class="mut" style="margin:2px 0 2px;font-size:13px">ROMU</p><h2 style="margin:0 0 6px">ROMU</h2>' +
        '<div id="romuSub" style="display:flex;gap:6px;margin:0 0 4px"><button type="button" data-rs="abd">Abordados</button><button type="button" data-rs="oco">Ocorrências</button></div>' +
        '<div id="romuAb"></div><div id="romuOc" hidden></div>';
      if (!GMI.pode(cx.ME, "romu")) { const bo = el.querySelector('[data-rs="oco"]'); if (bo) bo.remove(); el.querySelector("h2").textContent = "Abordados"; }   // autorizado só nos Abordados: sem Ocorrências
      el.querySelector("#romuSub").onclick = e => { const b = e.target.closest("[data-rs]"); if (b) { sub = b.dataset.rs; mostra(); } };
      if (window.GMI_ABORD && cx) GMI_ABORD.central(cx, $("#romuAb")); else $("#romuAb").innerHTML = '<p class="mut">Atualize a página para carregar os Abordados.</p>';
      if (window.GMI_OCROMU && cx && GMI.pode(cx.ME, "romu")) GMI_OCROMU.central(cx, $("#romuOc")); else $("#romuOc").innerHTML = '<p class="mut">Atualize a página para carregar as Ocorrências.</p>';
    }
    mostra();
  }
  function mostra() {
    const el = $("#t-romu"); if (!el) return;
    el.querySelectorAll("[data-rs]").forEach(b => { const on = b.dataset.rs === sub; b.style.cssText = "border:0;border-radius:9px;padding:8px 14px;font-weight:700;cursor:pointer;" + (on ? "background:#f5c400;color:#111" : "background:rgba(127,141,179,.2);color:inherit"); });
    $("#romuAb").hidden = sub !== "abd"; $("#romuOc").hidden = sub !== "oco";
    if (sub === "oco" && window.GMI_OCROMU) GMI_OCROMU.mostrar();
  }
  window.GMI_ROMU = { iniciar, render };
})();
