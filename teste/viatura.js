/* GMI – Modo "celular da viatura" (jan/2027). O uso obrigatório do app fica no celular da viatura (o mesmo dos autos de infração),
   compartilhado pelas guarnições; o celular particular é opcional. Ligado neste aparelho por Supervisão ou acima (Eu › Celular da viatura):
   - cada GM entra com a PRÓPRIA conta; o aviso aparece na tela de login;
   - a entrada com a digital fica desligada (ela ficaria presa à conta de quem ligou);
   - ao encerrar o turno, o app sai da conta sozinho em 5 min (dá para continuar, se ainda for usar);
   - sem turno aberto, sai da conta depois de 30 min sem uso;
   - nomes recentes digitados ficam de fora do aparelho.
   Guarda só no aparelho: localStorage gmi_vtrcel = "1". */
(function () {
  "use strict";
  const CH = "gmi_vtrcel", OCIOSO = 30 * 60e3;
  const ativo = () => { try { return localStorage.getItem(CH) === "1"; } catch (_) { return false; } };
  function ligar(v) {
    try {
      if (v) { localStorage.setItem(CH, "1"); localStorage.removeItem("gmi_desb"); localStorage.removeItem("gmi_nomes"); }
      else localStorage.removeItem(CH);
    } catch (_) { }
    aviso();
  }
  /* aviso na tela de login */
  function aviso() {
    const L = document.getElementById("aLogin"); if (!L) return;
    let a = document.getElementById("vtrAviso");
    if (!ativo()) { if (a) a.remove(); return; }
    if (!a) { a = document.createElement("div"); a.id = "vtrAviso"; L.insertBefore(a, L.firstChild); }
    a.style.cssText = "background:#FEF3C7;color:#78350F;border-radius:12px;padding:10px 12px;margin:0 0 12px;font-size:14px;line-height:1.4";
    a.innerHTML = "<b>Celular da viatura.</b> Entre com a <b>sua</b> conta. Ao encerrar o turno, o app sai da conta sozinho.";
  }
  /* depois de encerrar o turno: sai da conta em 60 s */
  function aposEncerrar(sair, filaPendente) {
    if (!ativo()) return;
    let m = document.getElementById("mVtrSai"); if (!m) { m = document.createElement("div"); m.className = "modal"; m.id = "mVtrSai"; document.body.appendChild(m); }
    let n = 300, t = null;   // 5 min: dá tempo de enviar o relatório
    const desenha = () => {
      const fila = filaPendente && filaPendente();
      m.innerHTML = `<div class="box" style="max-width:420px;text-align:center">
        <h2 style="margin:0 0 6px">Turno encerrado</h2>
        <p class="mut" style="margin:0 0 14px">Este é o celular da viatura: ${fila ? "há dados aguardando internet. O app sai da conta assim que forem enviados." : `o app sai da sua conta em <b>${Math.floor(n / 60)}:${String(n % 60).padStart(2, "0")}</b>, para a próxima guarnição entrar com a dela. Envie o relatório antes.`}</p>
        <button class="pri" id="vsSai" style="width:100%">Sair da conta agora</button>
        <button id="vsFica" style="width:100%;margin-top:8px">Continuar conectado</button></div>`;
      m.querySelector("#vsSai").onclick = () => { clearInterval(t); if (filaPendente && filaPendente()) { alert("Ainda há dados aguardando internet. Espere enviar ou confira a conexão."); return; } m.classList.remove("on"); sair(); };
      m.querySelector("#vsFica").onclick = () => { clearInterval(t); m.classList.remove("on"); };
    };
    desenha(); m.classList.add("on");
    t = setInterval(() => { if (!(filaPendente && filaPendente())) n--; if (n <= 0) { clearInterval(t); m.classList.remove("on"); sair(); return; } desenha(); }, 1000);
  }
  /* sem turno: sai da conta depois de 30 min sem uso */
  let ult = Date.now();
  ["pointerdown", "keydown", "touchstart"].forEach(e => document.addEventListener(e, () => { ult = Date.now(); }, { passive: true, capture: true }));
  function vigiar(temTurno, logado, sair, filaPendente) {
    const confere = () => { if (!ativo() || !logado() || temTurno()) { ult = Date.now(); return; } if (Date.now() - ult > OCIOSO && !(filaPendente && filaPendente())) sair(); };
    setInterval(confere, 60e3); document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") confere(); });
  }
  window.GMI_VTRCEL = { ativo, ligar, aviso, aposEncerrar, vigiar };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", aviso); else aviso();
})();
