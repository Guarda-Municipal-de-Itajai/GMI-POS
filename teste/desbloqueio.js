/* GMI – Desbloqueio com a digital ou o rosto do celular (jan/2027).
   O app pede login todo dia ("login diário"). Com o desbloqueio ligado, a partir do 2º dia o guarda abre o app e só toca na digital
   (ou usa o rosto / a senha de tela do celular); a senha da conta volta a ser pedida a cada 7 dias, depois de "Sair da conta" e
   se a digital falhar. A digital nunca sai do celular: o app só recebe "conferiu" ou "não conferiu" do próprio aparelho.
   - No aplicativo GMI (Android, a partir do APK 1.0.26): plugin nativo BiometricAuthNative (@aparajita/capacitor-biometric-auth).
   - No navegador (iPhone, computador): WebAuthn com o autenticador do aparelho (Face ID, Touch ID, Windows Hello), só como trava local.
   Guarda no aparelho (localStorage gmi_desb): { uid, modo: "nativo"|"web", cred (id da credencial, web), senhaEm (último login com senha) }. */
(function () {
  "use strict";
  const CH = "gmi_desb", RECUSA = "gmi_desb_nao", DIAS = 7;
  const ler = () => { try { return JSON.parse(localStorage.getItem(CH) || "null"); } catch (_) { return null; } };
  const grava = v => { try { if (v) localStorage.setItem(CH, JSON.stringify(v)); else localStorage.removeItem(CH); } catch (_) { } };
  /* o plugin nativo da versão do APK expõe internalAuthenticate (o authenticate é do pacote JS, que o app não carrega) – 28/12 */
  const autentica = (N, o) => { const f = N.authenticate || N.internalAuthenticate; if (typeof f !== "function") throw new Error("plugin da digital sem a função de autenticar"); return f.call(N, o); };
  const nativo = () => { const C = window.Capacitor || {}; if (!(C.isNativePlatform && C.isNativePlatform())) return null; return (C.Plugins && C.Plugins.BiometricAuthNative) || null; };
  const b64 = buf => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  const deB64 = s => { s = s.replace(/-/g, "+").replace(/_/g, "/"); while (s.length % 4) s += "="; return Uint8Array.from(atob(s), c => c.charCodeAt(0)); };
  const aleat = n => crypto.getRandomValues(new Uint8Array(n));

  async function disponivel() {
    const N = nativo();
    if (N) { try { const r = await N.checkBiometry(); return !!(r && (r.isAvailable || r.deviceIsSecure)); } catch (_) { return false; } }
    const C = window.Capacitor || {}; if (C.isNativePlatform && C.isNativePlatform()) return false;   // APK antigo: a página dentro do app não tem WebAuthn
    try { return !!(window.PublicKeyCredential && await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable()); } catch (_) { return false; }
  }
  const ativo = uid => { const d = ler(); return !!d && d.uid === uid; };
  const vencido = d => !d || !d.senhaEm || Date.now() - d.senhaEm > DIAS * 864e5;
  const vtr = () => { try { return localStorage.getItem("gmi_vtrcel") === "1"; } catch (_) { return false; } };   // celular da viatura (viatura.js): sem digital
  const podeUsar = uid => { const d = ler(); return !vtr() && !!d && d.uid === uid && !vencido(d); };

  let ultimoErro = "";
  async function conferir() {
    ultimoErro = "";
    const d = ler(); if (!d) return false;
    if (d.modo === "nativo") {
      const N = nativo(); if (!N) return false;
      try { await autentica(N, { reason: "Desbloquear o GMI", cancelTitle: "Usar a senha", allowDeviceCredential: true, androidTitle: "GMI – Guarda Municipal de Itajaí", androidSubtitle: "Confirme que é você", androidConfirmationRequired: false }); return true; }
      catch (e) { ultimoErro = String((e && (e.code || e.message)) || e || "").slice(0, 120); try { window.GMI_ERR && GMI_ERR.registra(e, "digital (nativo)"); } catch (_) { } return false; }
    }
    try {
      const r = await navigator.credentials.get({ publicKey: { challenge: aleat(32), allowCredentials: [{ type: "public-key", id: deB64(d.cred) }], userVerification: "required", timeout: 60000 } });
      return !!r;
    } catch (_) { return false; }
  }
  /* motivo da última falha ao ligar (28/12): sai junto da mensagem, para saber o que houve em cada aparelho */
  let motivoErro = "";
  const explica = e => { const n = (e && (e.name || e.code)) || "", m = String((e && e.message) || "");
    if (/NotAllowed|cancel/i.test(n + m)) return "cancelado ou o tempo acabou";
    if (/NotSupported|not supported|indispon|unavailable|no biometr|not enrolled|none enrolled/i.test(n + m)) return "o celular não tem digital ou rosto cadastrado, ou o navegador não aceita";
    if (/Security/i.test(n)) return "o navegador bloqueou (abra pelo endereço oficial do GMI)";
    if (/InvalidState/i.test(n)) return "já existe uma digital ligada para esta conta neste aparelho";
    return (n || "erro") + (m ? ": " + m.slice(0, 80) : ""); };
  async function ativar(user, nome) {
    motivoErro = "";
    const N = nativo();
    if (N) {
      try { await autentica(N, { reason: "Ligar o desbloqueio com a digital no GMI", cancelTitle: "Cancelar", allowDeviceCredential: true, androidTitle: "Desbloqueio com a digital", androidSubtitle: "Confirme que é você" }); }
      catch (e) { motivoErro = explica(e); return false; }
      grava({ uid: user.uid, modo: "nativo", senhaEm: Date.now() }); return true;
    }
    try {
      const c = await navigator.credentials.create({ publicKey: {
        challenge: aleat(32), rp: { name: "GMI – Guarda Municipal de Itajaí" },
        user: { id: new TextEncoder().encode(user.uid).slice(0, 64), name: user.email || nome || "GMI", displayName: nome || "GMI" },
        pubKeyCredParams: [{ type: "public-key", alg: -7 }, { type: "public-key", alg: -257 }],
        authenticatorSelection: { authenticatorAttachment: "platform", userVerification: "required", residentKey: "discouraged" }, timeout: 60000, attestation: "none" } });
      if (!c) { motivoErro = "o aparelho não respondeu"; return false; }
      grava({ uid: user.uid, modo: "web", cred: b64(c.rawId), senhaEm: Date.now() }); return true;
    } catch (e) { motivoErro = explica(e); return false; }
  }
  const desligar = () => grava(null);
  /* login com senha deu certo: renova os 7 dias */
  function senhaOk(uid) { const d = ler(); if (d && d.uid === uid) { d.senhaEm = Date.now(); grava(d); } else if (d && d.uid !== uid) grava(null); }

  const BRASAO = "img/brasao_gm.png";
  function tela(user, nome, fim) {
    let el = document.getElementById("desbTela");
    if (!el) { el = document.createElement("div"); el.id = "desbTela"; document.body.appendChild(el); }
    el.style.cssText = "position:fixed;inset:0;z-index:5000;background:#001A67;color:#fff;display:flex;flex-direction:column;align-items:center;padding:calc(56px + env(safe-area-inset-top)) 28px calc(28px + env(safe-area-inset-bottom));gap:14px;text-align:center;overflow:auto";
    el.innerHTML = `<img src="${BRASAO}" alt="Brasão da Guarda Municipal de Itajaí" style="width:112px;height:112px;object-fit:contain">
      <div><div style="font-size:22px;font-weight:800">Guarda Municipal de Itajaí</div><div style="font-size:13px;color:#C9D3F0">Prefeitura de Itajaí · Secretaria Municipal de Segurança Pública</div></div>
      <div style="width:60px;height:3px;background:#F2C200;border-radius:2px"></div>
      <div style="font-size:17px;font-weight:700;margin-top:18px">Olá${nome ? ", " + String(nome).replace(/[<>&"]/g, "") : ""}</div>
      <div style="font-size:14px;color:#C9D3F0;line-height:1.5;max-width:320px">Toque para desbloquear com a digital ou o rosto do seu celular.</div>
      <button type="button" id="desbBt" aria-label="Desbloquear com a digital" style="margin-top:16px;width:132px;height:132px;min-height:0;padding:0;border-radius:50%;border:3px solid #F2C200;background:rgba(242,194,0,.1);color:#F2C200;display:flex;align-items:center;justify-content:center">
        <svg width="64" height="64" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 10a2 2 0 0 0-2 2c0 1.02-.1 2.51-.26 4"></path><path d="M14 13.12c0 2.38 0 6.38-1 8.88"></path><path d="M17.29 21.02c.12-.6.43-2.3.5-3.02"></path><path d="M2 12a10 10 0 0 1 18-6"></path><path d="M2 16h.01"></path><path d="M21.8 16c.2-2 .131-5.354 0-6"></path><path d="M5 19.5C5.5 18 6 15 6 12a6 6 0 0 1 .34-2"></path><path d="M8.65 22c.21-.66.45-1.32.57-2"></path><path d="M9 6.8a6 6 0 0 1 9 5.2v2"></path></svg></button>
      <div id="desbMsg" style="min-height:22px;font-size:14px;color:#FDE68A"></div>
      <div style="flex:1"></div>
      <button type="button" id="desbSenha" style="background:none;color:#C9D3F0;text-decoration:underline;font-weight:600;min-height:44px">Entrar com e-mail e senha</button>
      <div style="font-size:12px;color:#9AA6C2;line-height:1.5;max-width:320px">A senha continua sendo pedida a cada ${DIAS} dias. A digital fica só no seu celular.</div>`;
    let falhas = 0, ocupado = false;
    const sai = ok => { el.remove(); fim(ok); };
    const tenta = async () => {
      if (ocupado) return; ocupado = true; el.querySelector("#desbMsg").textContent = "";
      const ok = await conferir(); ocupado = false;
      if (ok) { sai(true); return; }
      falhas++; el.querySelector("#desbMsg").textContent = falhas >= 3 ? "Não conferiu. Entre com o e-mail e a senha." : "Não conferiu. Toque para tentar de novo." + (ultimoErro ? " (" + ultimoErro.replace(/[<>&]/g, "") + ")" : "");
      if (falhas >= 3) setTimeout(() => sai(false), 1500);
    };
    el.querySelector("#desbBt").onclick = tenta;
    el.querySelector("#desbSenha").onclick = () => sai(false);
    setTimeout(tenta, 350);
  }
  /* depois do login com senha: oferece uma vez (se o aparelho tiver digital/rosto) */
  async function oferecer(user, nome, toast) {
    try { if (vtr() || ativo(user.uid) || localStorage.getItem(RECUSA) === user.uid) return; } catch (_) { }
    if (!(await disponivel())) return;
    let m = document.getElementById("mDesbOf"); if (!m) { m = document.createElement("div"); m.className = "modal"; m.id = "mDesbOf"; document.body.appendChild(m); }
    m.innerHTML = `<div class="box" style="max-width:420px;text-align:center">
      <svg width="56" height="56" viewBox="0 0 24 24" fill="none" stroke="#001A67" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="display:block;margin:0 auto"><path d="M12 10a2 2 0 0 0-2 2c0 1.02-.1 2.51-.26 4"></path><path d="M14 13.12c0 2.38 0 6.38-1 8.88"></path><path d="M17.29 21.02c.12-.6.43-2.3.5-3.02"></path><path d="M2 12a10 10 0 0 1 18-6"></path><path d="M21.8 16c.2-2 .131-5.354 0-6"></path><path d="M5 19.5C5.5 18 6 15 6 12a6 6 0 0 1 .34-2"></path><path d="M8.65 22c.21-.66.45-1.32.57-2"></path><path d="M9 6.8a6 6 0 0 1 9 5.2v2"></path></svg>
      <h2 style="margin:4px 0">Entrar com a digital?</h2>
      <p class="mut" style="margin:6px 0 14px">Nos próximos dias, em vez de digitar a senha, você abre o app e toca na digital (ou usa o rosto do celular). A senha volta a ser pedida a cada ${DIAS} dias. A digital fica só no seu celular.</p>
      <button class="pri" id="dOfS" style="width:100%">Usar a digital</button><button id="dOfN" style="width:100%;margin-top:8px">Agora não</button>
      <p class="mut" style="font-size:12px;margin:10px 0 0">Dá para ligar ou desligar depois em Eu › Entrar com a digital.</p></div>`;
    m.classList.add("on");
    m.querySelector("#dOfN").onclick = () => { try { localStorage.setItem(RECUSA, user.uid); } catch (_) { } m.classList.remove("on"); };
    m.querySelector("#dOfS").onclick = async () => { const ok = await ativar(user, nome); m.classList.remove("on"); if (toast) toast(ok ? "Pronto: amanhã é só tocar na digital." : "Não foi possível ligar a digital neste aparelho" + (motivoErro ? " (" + motivoErro + ")." : ".")); };
  }
  window.GMI_DESB = { motivo: () => motivoErro, disponivel, ativo, podeUsar, conferir, ativar, desligar, senhaOk, tela, oferecer };
})();
