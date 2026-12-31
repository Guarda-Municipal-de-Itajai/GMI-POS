/* GMI – WhatsApp do guarda (30/12/2026). O GM informa o número com WhatsApp para receber as confirmações de hora extra e outros avisos
   que a Supervisão precise mandar pelo WhatsApp. Fica em users/{uid}.whats (só números, com DDD), que o próprio GM altera e os gestores leem.
   No app: cartão no Início enquanto não houver número (pode adiar por 7 dias) e "Meu WhatsApp" no menu Eu. */
window.GMI_WHATS = (function () {
  "use strict";
  const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const ADIA = "gmi_whats_adiado";
  const limpa = s => { let d = String(s || "").replace(/\D/g, ""); if (d.length >= 12 && d.startsWith("55")) d = d.slice(2); return d; };
  const valido = d => /^[1-9]{2}9?\d{8}$/.test(d);
  const mostra = d => d ? `(${d.slice(0, 2)}) ${d.length === 11 ? d.slice(2, 7) + "-" + d.slice(7) : d.slice(2, 6) + "-" + d.slice(6)}` : "";
  async function salvar(ctx, valor) {
    const d = limpa(valor); if (!valido(d)) throw new Error("Confira o número: DDD + número, ex.: (47) 99999-0000.");
    await ctx.db.collection("users").doc(ctx.uid).update({ whats: d, whatsEm: Date.now() });
    ctx.U.whats = d; return d;
  }
  function form(ctx, onOk, onLater) {
    const w = document.createElement("div");
    w.innerHTML = `<label style="display:block;font-size:13px;margin:8px 0 4px">Número com WhatsApp (com DDD)</label>
      <input type="tel" inputmode="tel" autocomplete="tel" data-wnum placeholder="(47) 99999-0000" value="${esc(mostra(ctx.U.whats || ""))}" style="width:100%">
      <div data-werr style="color:#DC2626;font-size:13px;margin-top:4px"></div>
      <div style="display:flex;gap:8px;margin-top:8px"><button type="button" class="ok" data-wok style="flex:1;min-height:46px">Salvar</button>${onLater ? `<button type="button" data-wlater style="flex:1;min-height:46px">Lembrar depois</button>` : ""}</div>`;
    w.querySelector("[data-wok]").onclick = async e => { e.target.disabled = true; try { const d = await salvar(ctx, w.querySelector("[data-wnum]").value); onOk && onOk(d); } catch (err) { w.querySelector("[data-werr]").textContent = err.code === "unavailable" ? "Sem internet. Tente de novo." : (err.message || err.code); e.target.disabled = false; } };
    if (onLater) w.querySelector("[data-wlater]").onclick = onLater;
    return w;
  }
  /* Início: pede o número enquanto não houver (pode adiar por 7 dias) */
  function naHome(el, ctx) {
    if (!el || !ctx.U || ctx.U.externo) return; const v = el.querySelector("#whatsCard"); if (v) v.remove();
    if (ctx.U.whats) return; try { if (Date.now() - (+localStorage.getItem(ADIA) || 0) < 7 * 864e5) return; } catch (_) { }
    const c = document.createElement("div"); c.id = "whatsCard"; c.className = "card"; c.style.cssText = "padding:14px;margin:0 0 12px;border:2px solid #16A34A";
    c.innerHTML = `<div style="font-size:12px;font-weight:800;letter-spacing:.04em;color:#15803D">WHATSAPP PARA AVISOS</div>
      <div style="font-size:15px;font-weight:700;margin:4px 0">Informe seu WhatsApp</div>
      <div class="mut" style="font-size:13.5px">Para receber as confirmações de hora extra e outros avisos da Supervisão. Só a Supervisão e o Comando veem o número.</div>`;
    c.appendChild(form(ctx, () => { c.innerHTML = `<b style="color:#15803D">✓ WhatsApp salvo.</b> <span class="mut" style="font-size:13px">Dá para trocar em Eu › Meu WhatsApp.</span>`; setTimeout(() => c.remove(), 4000); },
      () => { try { localStorage.setItem(ADIA, String(Date.now())); } catch (_) { } c.remove(); }));
    el.prepend(c);
  }
  /* Eu › Meu WhatsApp */
  function editar(ctx) {
    let m = document.getElementById("mWhats"); if (!m) { m = document.createElement("div"); m.className = "modal"; m.id = "mWhats"; document.body.appendChild(m); }
    m.innerHTML = `<div class="box" style="max-width:440px"><div style="display:flex;justify-content:space-between;align-items:center"><h2 style="margin:0">Meu WhatsApp</h2><button class="sec" data-wx style="width:auto">Fechar</button></div>
      <p class="mut" style="font-size:13.5px">Usado para as confirmações de hora extra e outros avisos da Supervisão. Só a Supervisão e o Comando veem.</p><div data-wf></div></div>`;
    m.querySelector("[data-wf]").appendChild(form(ctx, d => { m.querySelector("[data-wf]").innerHTML = `<p style="color:#15803D;font-weight:700">✓ Salvo: ${esc(mostra(d))}</p>`; ctx.onSalvo && ctx.onSalvo(d); setTimeout(() => m.classList.remove("on"), 1500); }));
    m.querySelector("[data-wx]").onclick = () => m.classList.remove("on");
    m.classList.add("on");
  }
  return { naHome, editar, mostra, limpa };
})();
