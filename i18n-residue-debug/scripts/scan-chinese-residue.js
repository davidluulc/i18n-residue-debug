/*
 * Scan all Chinese text residue on the current page.
 *
 * Usage:
 *   1. Open the affected page in English mode
 *   2. Open DevTools (F12) -> Console
 *   3. Paste this entire script and press Enter
 *   4. Copy everything under "--- copy below ---" and send it to your developer
 *
 * The script scans:
 *   - All visible text nodes in document.body
 *   - placeholder, aria-label, title, alt attributes
 *
 * It deduplicates and prints each item with its parent element's class
 * or data-testid for context.
 */
(() => {
  const HAN = /[\u4e00-\u9fff\u3400-\u4dbf]/;
  const out = [];
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, {
    acceptNode: (n) => {
      const t = n.nodeValue;
      if (!t || !t.trim()) return NodeFilter.FILTER_REJECT;
      if (!HAN.test(t)) return NodeFilter.FILTER_REJECT;
      const p = n.parentElement;
      if (!p) return NodeFilter.FILTER_REJECT;
      const tag = p.tagName.toLowerCase();
      if (tag === 'script' || tag === 'style' || tag === 'noscript') return NodeFilter.FILTER_REJECT;
      return NodeFilter.FILTER_ACCEPT;
    }
  });
  const seen = new Set();
  while (walker.nextNode()) {
    const node = walker.currentNode;
    const text = node.nodeValue.trim();
    if (seen.has(text)) continue;
    seen.add(text);
    let el = node.parentElement;
    let label = el ? (el.getAttribute('data-testid') || el.className || el.tagName.toLowerCase()) : '?';
    if (typeof label !== 'string') label = String(label);
    out.push({ text, ctx: label.toString().slice(0, 80) });
  }
  // Also scan input placeholders and aria-labels
  document.querySelectorAll('[placeholder],[aria-label],[title],[alt]').forEach(el => {
    ['placeholder','aria-label','title','alt'].forEach(attr => {
      const v = el.getAttribute(attr);
      if (v && HAN.test(v) && !seen.has(v.trim())) {
        seen.add(v.trim());
        out.push({ text: v.trim(), ctx: (el.getAttribute('data-testid')||el.className||el.tagName.toLowerCase()+'['+attr+']').toString().slice(0,80) });
      }
    });
  });
  console.log('=== Chinese text residue scan ===');
  console.log('Total unique items:', out.length);
  out.forEach((item, i) => {
    console.log(i+1 + '. [' + item.ctx + '] ' + item.text);
  });
  console.log('=== END ===');
  const compact = out.map((x,i)=> (i+1)+'. ['+x.ctx+'] '+x.text).join('\n');
  console.log('\n--- copy below ---\n' + compact);
  return out.length;
})();
