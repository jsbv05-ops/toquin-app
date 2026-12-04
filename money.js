/* TOQUIN APP · Casillas de plata: muestran puntos de miles (1.500.000) mientras se escribe.
   El resto de la app sigue leyendo el número limpio (1500000) desde input.value. */
(() => {
  'use strict';
  const SEL = [
    '#cCash', '#cVenta', '#cCogs', '#cDom', '#qAmt', '#mAmt', '#fAmt', '#gAmt', '#nmPrice', '#nrPrice', '#rPrice',
    '[data-price]', '[data-ingprice]',
    'input[onchange*="setOwnRate"]', 'input[onchange*="editFixed"]', 'input[onchange*="editRate"]',
    'input[onchange*="setDadQ"]', 'input[onchange*="CJ.domiPrice"]', 'input[oninput*="CJ.setTr"]',
    'input[oninput*="CJ.setDay"]:not([oninput*="domis"])', 'input[placeholder="Valor"]'
  ].join(',');
  const D = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value');
  const group = d => d.replace(/^0+(?=\d)/, '').replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  // Valor que pone el código (número o texto tipo "35000" / "3500.5"): se redondea a pesos.
  const fromCode = v => {
    if (v == null || v === '') return '';
    const s = String(v).trim();
    if (/^-?\d+(\.\d+)?$/.test(s)) return group(String(Math.round(Math.abs(Number(s)))));
    return group(s.replace(/[^0-9]/g, ''));
  };
  // Lo que escribe la persona: los puntos son de miles, solo cuentan los dígitos.
  const fromUser = s => group(String(s).replace(/[^0-9]/g, ''));
  function attach(el) {
    if (el.dataset.money) return;
    el.dataset.money = '1';
    const start = D.get.call(el);
    try { el.type = 'text'; } catch (e) {}
    el.inputMode = 'numeric';
    el.autocomplete = 'off';
    Object.defineProperty(el, 'value', {
      configurable: true,
      get() { return D.get.call(this).replace(/[^0-9]/g, ''); },
      set(v) { D.set.call(this, fromCode(v)); }
    });
    D.set.call(el, fromCode(start));
    // En celulares, al poner los puntos mientras se escribe a veces no llega el aviso de cambio: se manda al salir de la casilla.
    let startV = '', fired = false;
    el.addEventListener('focus', () => { startV = D.get.call(el); fired = false; });
    el.addEventListener('change', () => { fired = true; }, true);
    el.addEventListener('blur', () => { if (!fired && D.get.call(el) !== startV) { fired = true; el.dispatchEvent(new Event('change', {bubbles: true})); } });
    el.addEventListener('keydown', e => { if (e.key === 'Enter' && el.tagName === 'INPUT') el.blur(); });
    el.addEventListener('input', () => {
      const s = D.get.call(el), pos = el.selectionStart ?? s.length;
      const before = s.slice(0, pos).replace(/[^0-9]/g, '').length, f = fromUser(s);
      if (f === s) return;
      D.set.call(el, f);
      let i = 0, c = 0;
      while (i < f.length && c < before) { if (f[i] !== '.') c++; i++; }
      try { el.setSelectionRange(i, i); } catch (e) {}
    }, true);
  }
  const scan = root => { if (root.querySelectorAll) root.querySelectorAll(SEL).forEach(el => { if (el.tagName === 'INPUT') attach(el); }); };
  const start = () => {
    scan(document);
    new MutationObserver(ms => ms.forEach(m => m.addedNodes.forEach(n => { if (n.nodeType === 1) { if (n.matches?.(SEL) && n.tagName === 'INPUT') attach(n); scan(n); } }))).observe(document.documentElement, {childList: true, subtree: true});
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
  window.TOQUIN_MONEY = {attach, scan};
})();
