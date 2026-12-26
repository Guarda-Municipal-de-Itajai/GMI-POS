/* GMI – Central: aba "ROMU" (guarnição da ROMU). Por enquanto só o Adm que é Diretor Operacional vê a aba
   (GMI.pode(ME, "romu"), em comum.js). As funcionalidades serão definidas pelo Diretor Operacional e entram aqui.
   Esconder a aba não protege dados: quando a ROMU passar a gravar no Firestore, a coleção precisa de regra própria. */
(function () {
  "use strict";
  const $ = s => document.querySelector(s);
  let ini = false;
  function iniciar(o) {
    const b = $("#tabRomu"); if (!b) return;
    b.hidden = !GMI.pode(o.ME, "romu"); if (b.hidden || ini) return; ini = true;
    render();
  }
  function render() {
    const el = $("#t-romu"); if (!el) return;
    el.innerHTML = '<p class="mut" style="margin:2px 0 2px;font-size:13px">ROMU</p><h2 style="margin:0 0 4px">ROMU</h2>' +
      '<p class="mut" style="margin:0 0 12px">Aba da guarnição da ROMU. Por enquanto, só o Diretor Operacional tem acesso.</p>' +
      '<div class="card" style="padding:14px;border:1px dashed #9aa6c4;border-radius:10px"><b>Em construção</b>' +
      '<p class="mut" style="margin:6px 0 0">As funcionalidades desta aba serão definidas pelo Diretor Operacional.</p></div>';
  }
  window.GMI_ROMU = { iniciar, render };
})();
