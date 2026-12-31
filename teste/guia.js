/* GMI – Primeiro acesso guiado (31/12/2026): quatro telas curtas explicando para que serve o app, o que é gravado
   (localização só no turno), o que o guarda ganha e onde pedir ajuda. Aparece uma vez por pessoa neste aparelho e pode
   ser revista em Eu › Ajuda e conta › Como funciona o app. Não grava nada no servidor.
   Nos testes automáticos (navigator.webdriver) não abre sozinha. */
(function () {
  "use strict";
  const CHAVE = "gmi_guia_v1_";
  const ICO = {
    app: '<path d="M12 2 4 5v6c0 5 3.4 9.4 8 11 4.6-1.6 8-6 8-11V5z"></path><path d="M9 12l2 2 4-4"></path>',
    loc: '<path d="M12 22s7-6.2 7-12a7 7 0 0 0-14 0c0 5.8 7 12 7 12z"></path><circle cx="12" cy="10" r="2.5"></circle>',
    res: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"></path>',
    aj: '<circle cx="12" cy="12" r="9"></circle><path d="M9.5 9a2.5 2.5 0 1 1 3.5 2.3c-.7.3-1 1-1 1.7M12 17h.01"></path>'
  };
  const TELAS = [
    { i: "app", t: "Feito para o seu serviço", p: "O aplicativo da Guarda Municipal de Itajaí reúne o que você usa no dia a dia:",
      l: ["Escala, troca de plantão e horas extras", "Pontos de observação, rondas e missões do turno", "Registrar abordagem, legislação e normas, mesmo sem internet", "Atestados, audiências, boletim e sua ficha"] },
    { i: "loc", t: "Localização só em serviço", p: "O app só registra onde a viatura está enquanto o turno estiver aberto. Ao encerrar o turno, a localização para.",
      l: ["Na folga, ninguém vê onde você está", "Toda consulta ao seu trajeto fica registrada, e você vê quem consultou em Eu › Sua privacidade", "O trajeto fica guardado por 6 meses", "O app não acessa suas conversas, contatos nem a galeria de fotos (só o que você mesmo anexar)"] },
    { i: "res", t: "Seu trabalho aparece", p: "Os registros do turno mostram o resultado do patrulhamento e ajudam o Comando a direcionar as viaturas para onde os furtos acontecem.",
      l: ["Meu serviço no mês: seus turnos, POs, rondas e abordagens (só você vê)", "Resultados do mês: o que a Guarda fez, todos juntos, sem nomes", "O efeito do patrulhamento em cada setor"] },
    { i: "aj", t: "Precisa de ajuda?", p: "Se algo não funcionar ou você tiver uma dúvida:",
      l: ["Eu › Ajuda e conta › Relatar problema (pode mandar print)", "Fale com a Supervisão do seu turno", "Sugestões anônimas em Eu › Caixa de sugestões", "Para rever estas telas: Eu › Ajuda e conta › Como funciona o app"] }
  ];
  function css() {
    if (document.getElementById("guiaCss")) return; const s = document.createElement("style"); s.id = "guiaCss";
    s.textContent = "#guiaOv{position:fixed;inset:0;z-index:4800;background:rgba(0,18,64,.72);display:flex;align-items:flex-end;justify-content:center;padding:12px}"
      + "@media(min-width:560px){#guiaOv{align-items:center}}"
      + "#guiaOv .gbx{background:var(--card,#fff);color:var(--ink,#0b1b3f);width:100%;max-width:460px;border-radius:22px;padding:22px 20px calc(18px + env(safe-area-inset-bottom));box-shadow:0 18px 50px rgba(0,0,0,.35);max-height:92vh;overflow:auto}"
      + "#guiaOv .gtp{display:flex;align-items:center;gap:10px;margin-bottom:14px}#guiaOv .gtp img{width:38px;height:38px;object-fit:contain}#guiaOv .gtp small{display:block;font-size:11.5px;opacity:.7;line-height:1.3}"
      + "#guiaOv .gic{width:58px;height:58px;border-radius:16px;background:#001A67;color:#F2C200;display:flex;align-items:center;justify-content:center;margin:4px 0 12px}"
      + "#guiaOv h2{margin:0 0 6px;font-size:21px;line-height:1.2}#guiaOv p{margin:0 0 10px;font-size:15px;line-height:1.45;opacity:.9}"
      + "#guiaOv ul{margin:0 0 14px;padding:0;list-style:none}#guiaOv li{position:relative;padding:7px 0 7px 26px;font-size:14.5px;line-height:1.4;border-bottom:1px solid rgba(128,128,128,.16)}"
      + "#guiaOv li:before{content:'';position:absolute;left:4px;top:13px;width:9px;height:9px;border-radius:50%;background:#F2C200;box-shadow:0 0 0 2px #001A67}"
      + "#guiaOv .gdots{display:flex;gap:6px;justify-content:center;margin:4px 0 14px}#guiaOv .gdots i{width:8px;height:8px;border-radius:50%;background:rgba(128,128,128,.35)}#guiaOv .gdots i.on{background:#001A67;width:22px;border-radius:5px}"
      + "#guiaOv .gbt{display:flex;gap:8px}#guiaOv .gbt button{flex:1;min-height:48px;border-radius:14px;font-weight:800;font-size:15.5px;cursor:pointer;margin:0}"
      + "#guiaOv .gpri{background:#001A67;color:#fff;border:0}#guiaOv .gsec{background:transparent;color:inherit;border:1px solid rgba(128,128,128,.4)}"
      + "body.noturno #guiaOv .gpri{background:#F2C200;color:#001A67}";
    document.head.appendChild(s);
  }
  function abrir(o) {
    o = o || {}; css(); const velho = document.getElementById("guiaOv"); if (velho) velho.remove();
    const ov = document.createElement("div"); ov.id = "guiaOv"; ov.setAttribute("role", "dialog"); ov.setAttribute("aria-modal", "true"); ov.setAttribute("aria-label", "Como funciona o aplicativo");
    let i = 0;
    const fim = () => { try { if (o.uid) localStorage.setItem(CHAVE + o.uid, String(Date.now())); } catch (_) { } ov.remove(); if (typeof o.aoFechar === "function") try { o.aoFechar(); } catch (_) { } };
    const desenha = () => {
      const T = TELAS[i], ult = i === TELAS.length - 1;
      ov.innerHTML = `<div class="gbx"><div class="gtp"><img src="img/brasao_gm.png" alt=""><div><b>Guarda Municipal de Itajaí</b><small>Prefeitura de Itajaí · Secretaria Municipal de Segurança Pública</small></div></div>
        <div class="gic"><svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICO[T.i]}</svg></div>
        <h2>${T.t}</h2><p>${T.p}</p><ul>${T.l.map(x => `<li>${x}</li>`).join("")}</ul>
        <div class="gdots">${TELAS.map((_, k) => `<i${k === i ? ' class="on"' : ""}></i>`).join("")}</div>
        <div class="gbt">${i ? '<button type="button" class="gsec" data-g="v">Voltar</button>' : '<button type="button" class="gsec" data-g="p">Pular</button>'}<button type="button" class="gpri" data-g="a">${ult ? "Começar" : "Próximo"}</button></div></div>`;
    };
    ov.addEventListener("click", e => { const b = e.target.closest("[data-g]"); if (!b) return; const g = b.dataset.g;
      if (g === "p") fim(); else if (g === "v") { i = Math.max(0, i - 1); desenha(); } else if (i >= TELAS.length - 1) fim(); else { i++; desenha(); } });
    desenha(); document.body.appendChild(ov);
  }
  /* primeira vez desta pessoa neste aparelho */
  function talvez(o) {
    o = o || {}; if (!o.uid || navigator.webdriver) return false;
    try { if (localStorage.getItem(CHAVE + o.uid)) return false; } catch (_) { return false; }
    setTimeout(() => { if (!document.getElementById("guiaOv")) abrir(o); }, o.espera || 900); return true;
  }
  window.GMI_GUIA = { abrir, talvez, TELAS };
})();
