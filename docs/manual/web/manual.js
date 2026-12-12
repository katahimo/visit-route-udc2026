// 取扱説明書の Web 版（docs/manual/web/）。依存なし。
// ・URL の ?to=名前 のときだけ、表紙に「〇〇様向け」を出す（textContent で入れる）
// ・読んでいる章を左の目次で示す。スマホの目次は項目を押したら閉じる
// ・［印刷］で印刷の画面を開く
// ・予約・記録のサンプル CSV を今日から作るのは samples.js
(() => {
  const to = Array.from((new URLSearchParams(location.search).get('to') ?? '').trim())
    .slice(0, 40)
    .join('');
  if (to !== '') {
    const el = document.getElementById('cover-to');
    el.textContent = `${to}様向け`;
    el.hidden = false;
    document.title = `${to}様向け ${document.title}`;
  }

  document.getElementById('print').addEventListener('click', () => window.print());

  const menu = document.querySelector('.toc-menu');
  menu.addEventListener('click', (e) => {
    if (e.target.closest('a')) menu.open = false;
  });

  const links = new Map(
    Array.from(document.querySelectorAll('.side a')).map((a) => [a.getAttribute('href').slice(1), a]),
  );
  const heads = Array.from(document.querySelectorAll('article h1[id], article h2[id]')).filter((h) => links.has(h.id));
  let current = null;
  function mark() {
    const y = 80;
    let found = heads[0];
    for (const h of heads) {
      if (h.getBoundingClientRect().top <= y) found = h;
      else break;
    }
    const a = found ? links.get(found.id) : null;
    if (a === current) return;
    current?.classList.remove('here');
    a?.classList.add('here');
    a?.scrollIntoView({ block: 'nearest' });
    current = a;
  }
  addEventListener('scroll', mark, { passive: true });
  mark();
})();
