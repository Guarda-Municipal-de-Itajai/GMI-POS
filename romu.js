/* GMI – Central: aba "ROMU" (guarnição da ROMU). Veem: Adm, Coordenação, Diretoria, Supervisão e os GMs marcados como ROMU
   (GMI.pode(ME, "romu"), em comum.js). Funcionalidades definidas pelo Diretor Operacional:
   1. Abordados (abordados.js; ver ABORDADOS.md). Os dados ficam só no Firestore, protegidos pelas regras (abordVer). */
(function () {
  "use strict";
  const $ = s => document.querySelector(s);
  let ini = false, cx = null;
  function iniciar(o) {
    const b = $("#tabRomu"); if (!b) return;
    cx = o; b.hidden = !GMI.pode(o.ME, "romu"); if (b.hidden || ini) return; ini = true;
    render();
  }
  function render() {
    const el = $("#t-romu"); if (!el) return;
    el.innerHTML = '<p class="mut" style="margin:2px 0 2px;font-size:13px">ROMU</p><h2 style="margin:0 0 4px">ROMU</h2>' +
      '<p class="mut" style="margin:0 0 8px">Aba da guarnição da ROMU.</p><div id="romuAb"></div>';
    if (window.GMI_ABORD && cx) GMI_ABORD.central(cx, $("#romuAb"));
    else $("#romuAb").innerHTML = '<p class="mut">Atualize a página para carregar os Abordados.</p>';
  }
  window.GMI_ROMU = { iniciar, render };
})();
