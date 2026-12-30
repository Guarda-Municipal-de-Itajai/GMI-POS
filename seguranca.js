/* GMI – segurança das contas (ver SEGURANCA.md)
   1) Login em duas etapas do Adm (perfil "comando"): senha + código de 6 dígitos de um aplicativo autenticador
      (Google Authenticator, Microsoft Authenticator…). O segredo fica só no servidor (funções do Firebase, GMI-APP);
      o navegador nunca o guarda. Depois de ativado, as REGRAS do Firestore só tratam a conta como Adm na sessão
      em que o código foi conferido (sessao2fa/{uid}, presa ao momento do login) e por até 12 h.
      Perdeu o celular? O dono do Firebase apaga mfa2/{uid} no console e o Adm ativa de novo.
   2) Saída automática por inatividade na Central e nas páginas de gestão (não no app da viatura):
      24 h sem uso para todos (um plantão inteiro). Aviso 60 s antes, com "Continuar".
   Nenhum dado pessoal neste arquivo. */
window.GMI_SEG = (function () {
  "use strict";
  const REGIAO = "southamerica-east1", HORAS_SESSAO = 12;
  const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const url = n => `https://${REGIAO}-${(window.GMI_FIREBASE || {}).projectId}.cloudfunctions.net/${n}`;
  async function chamar(user, nome, data) {
    const r = await fetch(url(nome), { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + await user.getIdToken() }, body: JSON.stringify({ data: data || {} }) });
    let j = {}; try { j = await r.json(); } catch (e) { }
    if (!r.ok || j.error) throw new Error((j.error && j.error.message) || ("HTTP " + r.status));
    return j.result || {};
  }
  function estilo() {
    if (document.getElementById("segCss")) return;
    const s = document.createElement("style"); s.id = "segCss";
    s.textContent = `.segM{position:fixed;inset:0;background:rgba(0,10,40,.72);display:flex;align-items:center;justify-content:center;z-index:10000;padding:16px}
      .segM .bx{background:#fff;color:#0b1b3f;border-radius:14px;max-width:440px;width:100%;padding:20px;box-shadow:0 10px 40px rgba(0,0,0,.35);font:15px/1.45 system-ui,sans-serif}
      .segM h2{margin:0 0 8px;font-size:20px;color:#001A67}.segM input{width:100%;font-size:26px;letter-spacing:8px;text-align:center;padding:10px;border:2px solid #c9d2e6;border-radius:10px;margin:10px 0}
      .segM button{width:100%;min-height:46px;margin-top:8px;border-radius:10px;border:0;font-weight:700;font-size:16px;cursor:pointer;background:#e8edf7;color:#001A67}
      .segM button.pri{background:#001A67;color:#fff}.segM .err{color:#b91c1c;min-height:20px;font-size:14px}.segM .mut{color:#5b6884;font-size:13.5px}
      .segM .chave{font:600 15px/1.6 ui-monospace,monospace;background:#f2f5fb;border-radius:8px;padding:8px;word-break:break-all;text-align:center}
      #segQr{display:flex;justify-content:center;margin:10px 0}#segQr img,#segQr canvas{width:190px;height:190px}`;
    document.head.appendChild(s);
  }
  function modal(html) { estilo(); let m = document.getElementById("segM"); if (!m) { m = document.createElement("div"); m.id = "segM"; m.className = "segM"; document.body.appendChild(m); } m.innerHTML = `<div class="bx">${html}</div>`; m.hidden = false; return m; }
  const fecha = () => { const m = document.getElementById("segM"); if (m) m.remove(); };
  async function sair(auth) { try { localStorage.removeItem("gmi_login_dia"); } catch (e) { } try { await auth.signOut(); } catch (e) { } location.reload(); }

  /* ---------- 1) duas etapas ---------- */
  async function sessaoOk(db, user) {
    try {
      const s = await db.collection("sessao2fa").doc(user.uid).get({ source: "server" }); if (!s.exists) return false;
      const d = s.data(), at = +(await user.getIdTokenResult()).claims.auth_time;
      // uma sessão por login (mapa "s"): outra tela ou aparelho não derruba esta
      const v = (d.s || {})[String(at)], resta = v && v.toMillis ? v.toMillis() - Date.now() : (+d.authTime === at && d.ate ? d.ate.toMillis() - Date.now() : 0);
      if (!(resta > 0)) return false;
      recarregarEm(resta); return true;
    } catch (e) { return false; }
  }
  /* quando a sessão de 12 h vence, recarrega a página para pedir o código de novo (as regras já deixam de aceitar) */
  let tRec = 0; const recarregarEm = ms => { clearTimeout(tRec); tRec = setTimeout(() => location.reload(), Math.max(5000, ms - 30000)); };
  /* vigia do Adm: a cada minuto e ao voltar para a página (computador que dormiu, celular que ficou aberto), confere se a sessão
     das duas etapas ainda vale; se venceu ou se as duas etapas foram ativadas em outro aparelho, pede o código e recarrega a página
     (sem isso, as consultas passam a ser recusadas pelas regras com "permission-denied") */
  let vigiando = false;
  function vigiar(db, user) {
    if (vigiando) return; vigiando = true; let pedindo = false;
    const confere = async () => {
      if (pedindo || document.getElementById("segM")) return;
      let ativo = false; try { ativo = (await db.collection("mfa2").doc(user.uid).get({ source: "server" })).exists; } catch (e) { return; }
      if (!ativo || await sessaoOk(db, user)) return;
      if (await peloAparelho(user)) {   // reabre a sessão sem código; recarrega no máximo 1 vez a cada 10 min (as escutas recusadas voltam)
        let u0 = 0; try { u0 = +sessionStorage.getItem("gmi2faRec") || 0; sessionStorage.setItem("gmi2faRec", String(Date.now())); } catch (e) { }
        if (Date.now() - u0 > 600e3) location.reload(); return; }
      pedindo = true; const ok = await pedeCodigo(user); pedindo = false; if (ok) location.reload();
    };
    setInterval(confere, 60000); document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") confere(); });
  }
  /* aparelho lembrado por 24 h (o Adm marca ao digitar o código): o token fica só neste aparelho; o servidor guarda o hash */
  const AP_K = uid => "gmi2faAp_" + uid;
  const lembrado = uid => { try { const x = JSON.parse(localStorage.getItem(AP_K(uid)) || "null"); return x && x.ate > Date.now() ? x : null; } catch (e) { return null; } };
  async function peloAparelho(user) {
    const x = lembrado(user.uid); if (!x) return false;
    try { const r = await chamar(user, "adm2faAparelho", { token: x.tk }); recarregarEm((r.ate || x.ate) - Date.now()); return true; }
    catch (e) { if (/vencido|lembrado/i.test(e.message)) try { localStorage.removeItem(AP_K(user.uid)); } catch (_) { } return false; }
  }
  /* chamado depois de ler o perfil: para o Adm com duas etapas ativadas, só segue com o código conferido */
  async function garantir(db, user, ME) {
    if (!ME || ME.role !== "comando") return true;
    vigiar(db, user);
    let ativo = false; try { ativo = (await db.collection("mfa2").doc(user.uid).get()).exists; } catch (e) { ativo = false; }
    if (!ativo) return true;
    if (await sessaoOk(db, user)) return true;
    if (await peloAparelho(user)) return true;
    return pedeCodigo(user);
  }
  function pedeCodigo(user) {
    return new Promise(res => {
      const m = modal(`<h2>Login em duas etapas</h2><p>Digite o código de 6 dígitos do aplicativo autenticador do seu celular (GMI – Adm).</p>
        <input id="segCod" inputmode="numeric" autocomplete="one-time-code" maxlength="6" placeholder="000000"><label style="display:flex;gap:8px;align-items:flex-start;font-size:14px;margin:8px 0;color:#0b1b3f"><input type="checkbox" id="segLem" style="width:20px;height:20px;flex:none"> Lembrar este aparelho por 24 horas (só no seu celular ou computador pessoal: nesse prazo, não pede o código nem sai por inatividade)</label><div class="err" id="segErr"></div>
        <button class="pri" id="segOk">Entrar</button><button id="segSair">Sair</button>
        <p class="mut">Perdeu o celular? O dono do Firebase desativa as duas etapas no console (mfa2) e você ativa de novo.</p>`);
      const inp = m.querySelector("#segCod"); setTimeout(() => inp.focus(), 50);
      const ir = async () => {
        const c = inp.value.replace(/\D/g, ""); if (c.length !== 6) { m.querySelector("#segErr").textContent = "São 6 dígitos."; return; }
        m.querySelector("#segErr").textContent = "Conferindo…";
        const lem = !!(m.querySelector("#segLem") || {}).checked;
        try { const r = await chamar(user, "adm2faEntrar", { codigo: c, lembrar: lem });
          if (lem && r.aparelho) { try { localStorage.setItem(AP_K(user.uid), JSON.stringify({ tk: r.aparelho, ate: r.ate })); } catch (e) { } recarregarEm(r.ate - Date.now()); }
          else recarregarEm(HORAS_SESSAO * 3600e3);
          fecha(); res(true); }
        catch (e) { m.querySelector("#segErr").textContent = /bloque/i.test(e.message) ? e.message : "Código não confere. " + (e.message && !/HTTP/.test(e.message) ? e.message : ""); inp.value = ""; inp.focus(); }
      };
      m.querySelector("#segOk").onclick = ir; inp.onkeydown = e => { if (e.key === "Enter") ir(); };
      m.querySelector("#segSair").onclick = () => sair(firebase.auth());
    });
  }
  async function situacao(db, user) { try { return (await db.collection("mfa2").doc(user.uid).get()).exists; } catch (e) { return null; } }
  function qr(texto) {
    const el = document.getElementById("segQr"); if (!el) return;
    const desenha = () => { try { el.innerHTML = ""; new QRCode(el, { text: texto, width: 190, height: 190, correctLevel: QRCode.CorrectLevel.M }); } catch (e) { el.textContent = ""; } };
    if (window.QRCode) return desenha();
    const s = document.createElement("script"); s.src = "https://cdnjs.cloudflare.com/ajax/libs/qrcodejs/1.0.0/qrcode.min.js"; s.onload = desenha; s.onerror = () => { el.innerHTML = '<p class="mut">Não consegui desenhar o QR Code. Digite a chave abaixo no aplicativo.</p>'; }; document.head.appendChild(s);
  }
  /* ativação (só o Adm): mostra o QR Code e confere o primeiro código */
  async function ativar(db, user, aoTerminar) {
    const ja = await situacao(db, user);
    const m = modal(`<h2>Ativar o login em duas etapas</h2>
      <p>1. Instale no seu celular um aplicativo autenticador: <b>Google Authenticator</b> ou <b>Microsoft Authenticator</b>.</p>
      ${ja ? `<p>As duas etapas já estão ativas. Para trocar de celular, digite primeiro o código atual:</p><input id="segAtual" inputmode="numeric" maxlength="6" placeholder="código atual">` : ""}
      <button class="pri" id="segGerar">${ja ? "Trocar de celular" : "Gerar o QR Code"}</button><div class="err" id="segErr"></div><button id="segX">Agora não</button>`);
    m.querySelector("#segX").onclick = fecha;
    m.querySelector("#segGerar").onclick = async () => {
      const e = m.querySelector("#segErr"); e.textContent = "Gerando…";
      let r; try { r = await chamar(user, "adm2faAtivar", ja ? { codigo: (m.querySelector("#segAtual").value || "").replace(/\D/g, "") } : {}); } catch (x) { e.textContent = x.message; return; }
      const grupo = String(r.segredo).replace(/(.{4})/g, "$1 ").trim();
      const m2 = modal(`<h2>Ativar o login em duas etapas</h2>
        <p>2. No aplicativo, toque em <b>+</b> e <b>Ler código QR</b>, e aponte para a tela:</p><div id="segQr"></div>
        <p class="mut">Sem câmera? Escolha “Inserir chave de configuração” e digite:</p><div class="chave">${esc(grupo)}</div>
        <p>3. Digite o código de 6 dígitos que aparece no aplicativo:</p>
        <input id="segCod" inputmode="numeric" maxlength="6" placeholder="000000"><div class="err" id="segErr2"></div>
        <button class="pri" id="segConf">Confirmar e ativar</button><button id="segX2">Cancelar</button>`);
      qr(r.url);
      m2.querySelector("#segX2").onclick = fecha;
      m2.querySelector("#segConf").onclick = async () => {
        const c = m2.querySelector("#segCod").value.replace(/\D/g, ""), e2 = m2.querySelector("#segErr2");
        if (c.length !== 6) { e2.textContent = "São 6 dígitos."; return; }
        e2.textContent = "Conferindo…";
        try { await chamar(user, "adm2faConfirmar", { codigo: c }); } catch (x) { e2.textContent = "Código não confere: " + x.message; return; }
        modal(`<h2>Pronto!</h2><p>O login em duas etapas está ativo. A partir de agora, sempre que entrar como Adm (aqui ou em outro computador), o sistema vai pedir o código do aplicativo.</p><button class="pri" id="segFim">OK</button>`).querySelector("#segFim").onclick = () => { fecha(); aoTerminar && aoTerminar(true); };
      };
    };
  }

  /* ---------- 2) inatividade ---------- */
  const CHAVE = "gmi_ultima_atividade";
  function inatividade(auth, ME) {
    if (!ME) return;
    const min = 24 * 60, lim = min * 6e4, AV = 60e3;   // 29/12/2026 (Diretor Operacional): ninguém sai antes de um plantão inteiro (24 h), para não atrapalhar o serviço
    const uid = (firebase.auth().currentUser || {}).uid, confiavel = () => ME.role === "comando" && uid && !!lembrado(uid);   // aparelho lembrado: não sai por inatividade
    const marca = () => { try { localStorage.setItem(CHAVE, String(Date.now())); } catch (e) { } };
    const ultima = () => { let t = 0; try { t = +localStorage.getItem(CHAVE) || 0; } catch (e) { } return t || Date.now(); };
    let avisando = false, ult = 0;
    const mexeu = () => { const a = Date.now(); if (a - ult > 5000) { ult = a; marca(); } if (avisando) { avisando = false; fecha(); } };
    ["mousemove", "mousedown", "keydown", "touchstart", "scroll", "wheel"].forEach(ev => document.addEventListener(ev, mexeu, { passive: true, capture: true }));
    marca();
    /* Ao vivo na tela (Central, aba Ao vivo aberta e janela visível) é acompanhamento: não conta como parado */
    const aoVivo = () => { try { const v = document.getElementById("t-vivo"); return document.visibilityState === "visible" && !!v && v.getClientRects().length > 0 && !v.closest("[hidden]"); } catch (e) { return false; } };
    setInterval(() => {
      if (aoVivo()) { if (Date.now() - ult > 30000) { ult = Date.now(); marca(); } if (avisando) { avisando = false; fecha(); } return; }
      if (confiavel()) { if (avisando) { avisando = false; fecha(); } return; }
      const parado = Date.now() - ultima();   // vale para todas as abas abertas deste computador
      if (parado >= lim) { sair(auth); return; }
      if (parado >= lim - AV && !avisando) {
        avisando = true;
        const m = modal(`<h2>Sair por inatividade?</h2><p>Por segurança, a sessão vai encerrar em <b id="segSeg">60</b> s, porque este computador está sem uso há ${min >= 60 ? Math.round(min / 60) + " h" : min + " min"}.</p><button class="pri" id="segCont">Continuar conectado</button><button id="segSaiJa">Sair agora</button>`);
        m.querySelector("#segCont").onclick = () => { avisando = false; marca(); fecha(); };
        m.querySelector("#segSaiJa").onclick = () => sair(auth);
      }
      if (avisando) { const s = document.getElementById("segSeg"); if (s) s.textContent = Math.max(0, Math.ceil((lim - parado) / 1000)); }
    }, 1000);
  }
  return { garantir, ativar, situacao, inatividade, sair };
})();
