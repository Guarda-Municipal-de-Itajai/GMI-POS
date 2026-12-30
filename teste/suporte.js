/* GMI – "Sobre o aplicativo" e "Relatar problema" (30/12/2026).
   Sobre: versão, órgão, base legal, responsável técnico, suporte e política de privacidade.
   Relatar problema: o usuário descreve, anexa um print (opcional) e o diagnóstico do aparelho vai junto
   (versão, APK, Android, GPS, bateria, internet: nada de nomes de terceiros). O Adm responde pela Central
   (Comando › Erros do sistema › Problemas relatados) e a resposta aparece no app. Dados só no Firestore (suporte). */
(function () {
  "use strict";
  const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const dh = t => t ? new Date(t).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "";
  const TIPOS = ["GPS / localização", "Entrar no app / senha", "App lento ou travando", "Atualização", "Mapa", "Status (J)", "Outro"];
  const ST = { aberto: ["Aguardando resposta", "#8a6d00"], respondido: ["Respondido", "#1d4ed8"], resolvido: ["Resolvido", "#15803d"] };
  const VISTO = "gmi_sup_visto";

  /* ---------- Sobre ---------- */
  function sobre(el, info) {
    info = info || {};
    el.innerHTML = `<div style="text-align:center;margin:4px 0 12px"><img src="img/brasao_gm.png" alt="" style="width:72px;height:72px;object-fit:contain" onerror="this.remove()">
      <h2 style="margin:6px 0 2px">GMI – Guarda Municipal de Itajaí</h2><div class="mut">Secretaria Municipal de Segurança Pública · Itajaí/SC</div></div>
      <table style="width:100%;border-collapse:collapse;font-size:14px">
        <tr><td class="mut" style="padding:6px 0;width:42%">Versão do sistema</td><td><b>${esc(info.versao || "—")}</b></td></tr>
        ${info.apk ? `<tr><td class="mut" style="padding:6px 0">Aplicativo Android</td><td><b>${esc(info.apk)}</b></td></tr>` : ""}
        <tr><td class="mut" style="padding:6px 0">Uso</td><td>Exclusivo dos servidores da GMI, em serviço</td></tr>
        <tr><td class="mut" style="padding:6px 0;vertical-align:top">Base legal</td><td>Lei nº 13.022/2014 (Estatuto Geral das Guardas Municipais) e NGA 002/2026 da GMI, Capítulo XV (uso do aplicativo e da localização)</td></tr>
        <tr><td class="mut" style="padding:6px 0;vertical-align:top">Responsável técnico</td><td>Diretoria Operacional da GMI</td></tr>
        <tr><td class="mut" style="padding:6px 0;vertical-align:top">Suporte</td><td>No próprio app: Eu › Relatar problema. Urgente em serviço: avise a Central</td></tr>
        <tr><td class="mut" style="padding:6px 0;vertical-align:top">Privacidade</td><td>A localização é registrada só durante o turno. <a href="privacidade.html" target="_blank" rel="noopener">Política de privacidade</a></td></tr>
      </table>
      <p class="mut" style="font-size:12.5px;margin-top:12px">Os dados ficam em servidor protegido por login e por regras de acesso: cada pessoa vê só o que a função dela permite, e as consultas à localização ficam registradas.</p>`;
  }

  /* ---------- foto do print: reduz para caber no registro ---------- */
  function reduzir(arq) {
    return new Promise((ok, erro) => {
      const fr = new FileReader();
      fr.onerror = () => erro(new Error("não foi possível ler a imagem"));
      fr.onload = () => { const im = new Image(); im.onerror = () => erro(new Error("imagem inválida")); im.onload = () => {
        let q = 0.7, lado = 1100, url = "";
        for (let i = 0; i < 6; i++) {
          const k = Math.min(1, lado / Math.max(im.width, im.height)), c = document.createElement("canvas");
          c.width = Math.round(im.width * k); c.height = Math.round(im.height * k);
          c.getContext("2d").drawImage(im, 0, 0, c.width, c.height); url = c.toDataURL("image/jpeg", q);
          if (url.length <= 380000) break; q -= 0.1; lado -= 150;
        }
        url.length <= 390000 ? ok(url) : erro(new Error("imagem grande demais"));
      }; im.src = fr.result; };
      fr.readAsDataURL(arq);
    });
  }

  /* ---------- app: relatar e ver as respostas ---------- */
  let subMeus = null, MEUS = [], ctxR = null, img = "";
  function ouvirMeus(o) {
    if (subMeus || !o.db || !o.U) return;
    subMeus = o.db.collection("suporte").where("uid", "==", o.U.uid).onSnapshot(q => {
      MEUS = q.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => b.t - a.t);
      if (o.aoMudar) try { o.aoMudar(novas()); } catch (_) { }
      if (ctxR && ctxR.el && document.body.contains(ctxR.el)) lista();
    }, () => { });
  }
  function novas() { let v = 0; try { v = +localStorage.getItem(VISTO) || 0; } catch (_) { } return MEUS.filter(x => x.status !== "aberto" && (x.respondidoEm || 0) > v).length; }
  function marcarVisto() { try { localStorage.setItem(VISTO, String(Date.now())); } catch (_) { } }
  function lista() {
    const box = ctxR.el.querySelector("#supMeus"); if (!box) return;
    box.innerHTML = MEUS.length ? `<h3 style="margin:16px 0 6px">Meus relatos</h3>` + MEUS.slice(0, 20).map(x => { const s = ST[x.status] || ST.aberto; return `<div style="border:1px solid #0002;border-radius:10px;padding:10px;margin:6px 0">
        <div style="display:flex;justify-content:space-between;gap:8px"><b>${esc(x.tipo)}</b><span style="background:${s[1]};color:#fff;border-radius:8px;padding:1px 8px;font-size:12px">${s[0]}</span></div>
        <div class="mut" style="font-size:12px">${esc(dh(x.t))}</div><div style="margin-top:4px;white-space:pre-wrap">${esc(x.texto)}</div>
        ${x.resposta ? `<div style="margin-top:8px;padding:8px;border-radius:8px;background:#dbeafe;color:#0b2a6b"><b>Resposta:</b> <span style="white-space:pre-wrap">${esc(x.resposta)}</span><div style="font-size:12px;opacity:.75">${esc(dh(x.respondidoEm))}</div></div>` : ""}</div>`; }).join("") : "";
    marcarVisto(); if (ctxR.aoMudar) try { ctxR.aoMudar(0); } catch (_) { }
  }
  function relatar(el, o) {
    ctxR = { ...o, el }; img = ""; ouvirMeus(o);
    el.innerHTML = `<h2>Relatar problema</h2>
      <p class="mut" style="margin-top:0">Conte o que aconteceu. O diagnóstico do celular vai junto, para a equipe técnica entender sem precisar ligar para você. A resposta aparece aqui.</p>
      <label>Assunto<select id="supTipo">${TIPOS.map(t => `<option>${esc(t)}</option>`).join("")}</select></label>
      <label>O que aconteceu<textarea id="supTx" rows="4" maxlength="2000" placeholder="Ex.: ao tocar em J4 o botão não confirmou; o GPS ficou ±130 m na Rua…"></textarea></label>
      <label>Print da tela (opcional)<input type="file" id="supImg" accept="image/*"></label><div id="supPrev"></div>
      <label style="display:flex;gap:8px;align-items:center;margin:8px 0"><input type="checkbox" id="supDiag" checked style="width:auto"> Enviar o diagnóstico do celular</label>
      <details style="margin:0 0 8px"><summary class="mut" style="font-size:13px">O que vai no diagnóstico</summary><pre id="supDiagTx" style="white-space:pre-wrap;font-size:12px;margin:6px 0"></pre></details>
      <div id="supErr" class="err"></div><button class="ok" id="supEnv" style="width:100%">Enviar</button><div id="supMeus"></div>`;
    const dg = () => { try { return o.diag ? o.diag() : {}; } catch (_) { return {}; } };
    el.querySelector("#supDiagTx").textContent = Object.entries(dg()).map(([k, v]) => k + ": " + v).join("\n") || "—";
    el.querySelector("#supImg").onchange = async e => {
      const f = e.target.files && e.target.files[0], pv = el.querySelector("#supPrev"); img = ""; pv.innerHTML = "";
      if (!f) return; pv.textContent = "Preparando a imagem…";
      try { img = await reduzir(f); pv.innerHTML = `<img src="${img}" alt="print" style="max-width:100%;max-height:220px;border-radius:8px;margin:6px 0">`; }
      catch (er) { pv.innerHTML = `<span class="err">${esc(er.message)}</span>`; }
    };
    el.querySelector("#supEnv").onclick = async () => {
      const b = el.querySelector("#supEnv"), er = el.querySelector("#supErr"), tx = el.querySelector("#supTx").value.trim();
      er.textContent = ""; if (tx.length < 5) { er.textContent = "Escreva o que aconteceu."; return; }
      const d = { uid: o.U.uid, nome: String(o.U.nome || "").slice(0, 80), t: Date.now(), tipo: el.querySelector("#supTipo").value, texto: tx.slice(0, 2000), status: "aberto" };
      if (el.querySelector("#supDiag").checked) d.diag = dg();
      if (img) d.img = img;
      b.disabled = true; b.textContent = "Enviando…";
      try { await o.db.collection("suporte").add(d); el.querySelector("#supTx").value = ""; el.querySelector("#supImg").value = ""; el.querySelector("#supPrev").innerHTML = ""; img = "";
        er.innerHTML = '<span style="color:#15803d">Enviado. Você recebe a resposta aqui.</span>'; }
      catch (e) { er.textContent = "Não foi possível enviar (" + (e.code || e.message) + "). Tente de novo com internet."; }
      b.disabled = false; b.textContent = "Enviar";
    };
    lista();
  }

  /* ---------- Central: painel do Adm ---------- */
  let subP = null, TODOS = [], ctxP = null, verRes = false;
  function painel(o) {
    ctxP = o; if (!o.ME || o.ME.role !== "comando") return;
    if (!subP) subP = o.db.collection("suporte").orderBy("t", "desc").limit(150).onSnapshot(q => { TODOS = q.docs.map(d => ({ id: d.id, ...d.data() })); desenha(); }, e => { TODOS = []; desenha("Sem acesso: " + (e.code || e.message)); });
    desenha();
  }
  function desenha(erro) {
    const ab = TODOS.filter(x => x.status === "aberto").length, tb = document.querySelector("#tabErr span");
    if (tb) tb.textContent = "Erros do sistema" + (ab ? " · " + ab + " relato(s)" : "");
    const el = document.getElementById("supBox"); if (!el || !ctxP) return;
    const L = TODOS.filter(x => verRes || x.status !== "resolvido");
    el.innerHTML = `<h2>Problemas relatados <span class="mut" style="font-size:14px">${ab ? ab + " aguardando resposta" : "nenhum aguardando"}</span></h2>
      ${erro ? `<p class="err">${esc(erro)}</p>` : ""}<label style="display:flex;gap:6px;align-items:center;margin:0 0 6px"><input type="checkbox" id="supRes" ${verRes ? "checked" : ""} style="width:auto"> mostrar os resolvidos</label>
      ${L.length ? L.map(x => { const s = ST[x.status] || ST.aberto, dg = x.diag || {}; return `<div class="card" style="padding:12px 14px;margin:8px 0">
        <div style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap"><div><b>${esc(x.tipo)}</b> · ${esc(x.nome || "")} <span class="mut" style="font-size:12.5px">${esc(dh(x.t))}</span></div><span class="badge" style="background:${s[1]}">${s[0]}</span></div>
        <div style="margin:6px 0;white-space:pre-wrap">${esc(x.texto)}</div>
        ${x.img ? `<details><summary class="mut">Ver o print</summary><img src="${esc(x.img)}" alt="print" style="max-width:100%;max-height:420px;margin-top:6px;border-radius:8px"></details>` : ""}
        ${Object.keys(dg).length ? `<details><summary class="mut">Diagnóstico do aparelho</summary><pre style="white-space:pre-wrap;font-size:12px">${esc(Object.entries(dg).map(([k, v]) => k + ": " + v).join("\n"))}</pre></details>` : ""}
        ${x.resposta ? `<div class="mut" style="margin-top:6px"><b>Resposta (${esc(dh(x.respondidoEm))}):</b> ${esc(x.resposta)}</div>` : ""}
        <textarea data-supr="${esc(x.id)}" rows="2" maxlength="1500" placeholder="Responder ao usuário…" style="margin-top:8px">${esc(x.resposta || "")}</textarea>
        <div class="row" style="gap:8px;margin-top:6px"><button class="ok" data-supok="${esc(x.id)}" style="width:auto">Enviar resposta</button>${x.status !== "resolvido" ? `<button class="sec" data-supfim="${esc(x.id)}" style="width:auto">Marcar resolvido</button>` : ""}</div></div>`; }).join("") : '<p class="mut">Nenhum problema relatado.</p>'}<hr style="margin:18px 0;opacity:.3">`;
    el.querySelector("#supRes").onchange = e => { verRes = e.target.checked; desenha(); };
    el.onclick = async e => {
      const ok = e.target.closest("[data-supok]"), fim = e.target.closest("[data-supfim]"); if (!ok && !fim) return;
      const id = (ok || fim).dataset[ok ? "supok" : "supfim"], ta = el.querySelector(`[data-supr="${CSS.escape(id)}"]`), r = ta ? ta.value.trim() : "";
      const u = fim ? { status: "resolvido" } : { status: "respondido", resposta: r.slice(0, 1500), respondidoPor: ctxP.ME.uid, respondidoEm: Date.now() };
      if (fim && r && !(TODOS.find(x => x.id === id) || {}).resposta) Object.assign(u, { resposta: r.slice(0, 1500), respondidoPor: ctxP.ME.uid, respondidoEm: Date.now() });
      if (ok && !r) { alert("Escreva a resposta."); return; }
      try { await ctxP.db.collection("suporte").doc(id).update(u); } catch (er) { alert("Não foi possível salvar: " + (er.code || er.message)); }
    };
  }

  window.GMI_SUP = { sobre, relatar, painel, ouvirMeus, novas };
})();
