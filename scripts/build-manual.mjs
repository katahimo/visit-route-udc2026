// 取扱説明書の Web 版を作る（ADR-0128）。正は docs/manual/*.md。ここで HTML にして public/manual/<slug>/ に置き、
// vite build が dist/manual/ へ写す。出力は生成物なので git に入れない（.gitignore）。
// 使い方：node scripts/build-manual.mjs（npm run build の前にも走る）
import { copyFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Marked } from 'marked';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const srcDir = join(root, 'docs/manual');
const webDir = join(srcDir, 'web');
const outRoot = join(root, 'public/manual');

/** Web 版にする説明書。slug は公開先のパス（/manual/<slug>/）。アプリのメニューのリンク（src/lib/manual.ts）と同じ slug */
const MANUALS = [
  { slug: 'sitter', file: '取扱説明書_ベビーシッター.md' },
  { slug: 'housekeeping', file: '取扱説明書_家事代行.md' },
  { slug: 'care', file: '取扱説明書_訪問介護.md' },
  { slug: 'nursing', file: '取扱説明書_訪問看護.md' },
];

const escapeHtml = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** 先頭の --- で囲んだ title・subtitle・date を読み、本文と分ける */
function splitFrontMatter(md) {
  const m = /^---\n([\s\S]*?)\n---\n/.exec(md);
  if (!m) throw new Error('先頭に title などの --- の欄がありません');
  const meta = {};
  for (const line of m[1].split('\n')) {
    const i = line.indexOf(':');
    if (i > 0) meta[line.slice(0, i).trim()] = line.slice(i + 1).trim();
  }
  return { meta, body: md.slice(m[0].length) };
}

/** 見出しの文から id を作る。「# 2. …」→ s2、「## 2-1 …」→ s2-1。番号の無いものは null */
function sectionIdOf(text) {
  const chapter = /^(\d{1,2})\.\s/.exec(text);
  if (chapter) return `s${chapter[1]}`;
  const section = /^(\d{1,2}-\d{1,2})\s/.exec(text);
  return section ? `s${section[1]}` : null;
}

/** 本文の「12章」「（5-1）」「次の 7-2 の」を、その見出しへのリンクにする（ある見出しだけ） */
function linkRefs(escaped, ids) {
  return escaped.replace(/(\d{1,2}-\d{1,2}|\d{1,2}章)(?![\d:])/g, (ref, _m, offset, all) => {
    if (/[\d:/.]$/.test(all.slice(0, offset))) return ref;
    const id = `s${ref.replace('章', '')}`;
    return ids.has(id) ? `<a href="#${id}">${ref}</a>` : ref;
  });
}

function render(md) {
  const { meta, body } = splitFrontMatter(md);
  // 紙の改ページの印と、目次の節（左の目次に置き換える）を除く
  const text = body.replace(/^\\newpage\s*$/gm, '').replace(/^## 目次\n[\s\S]*?(?=^# )/m, '');
  const ids = new Set([...text.matchAll(/^#{1,2} (.+)$/gm)].map((m) => sectionIdOf(m[1])).filter(Boolean));
  const toc = [];
  const samples = new Set();
  const images = new Set();
  let plain = 0;

  const marked = new Marked({
    walkTokens(token) {
      // 地の文の参照をリンクにする（リンク・コードの中は text の印が付かないので触らない）
      if (token.type === 'text' && !token.tokens) {
        token.type = 'html';
        // md の改行は、全角の文字の前後なら詰める（日本語の文の途中に空白を出さない）
        const joined = token.text.replace(/\n(?=[^\n -~])|(?<=[^\n -~])\n/g, '');
        token.text = linkRefs(escapeHtml(joined), ids);
      }
    },
    renderer: {
      heading({ tokens, depth, text: raw }) {
        const id = sectionIdOf(raw) ?? `x${++plain}`;
        // 見出しの番号は自分への参照なのでリンクにしない
        const inner = this.parser.parseInline(tokens).replace(/<a href="#s[^"]*">([^<]*)<\/a>/g, '$1');
        if (depth <= 2) toc.push({ depth, id, title: raw });
        return `<h${depth} id="${id}"><a class="anchor" href="#${id}" aria-label="この見出しへのリンク">#</a>${inner}</h${depth}>\n`;
      },
      image({ href, text: alt }) {
        images.add(href);
        return `<figure><img src="${escapeHtml(href)}" alt="${escapeHtml(alt)}" loading="lazy" /><figcaption>${escapeHtml(alt)}</figcaption></figure>`;
      },
      codespan({ text: code }) {
        if (/^samples\/[^/]+\.csv$/.test(code)) {
          samples.add(code);
          return `<a class="file" href="${escapeHtml(code)}" download>${escapeHtml(code.slice('samples/'.length))}</a>`;
        }
        return `<code>${escapeHtml(code)}</code>`;
      },
    },
  });

  const html = marked
    .parse(text)
    // 図だけの段落は p で包まない。表は横に流せる枠で包む（スマホ）
    .replace(/<p>(<figure>[\s\S]*?<\/figure>)<\/p>/g, '$1')
    .replace(/<table>/g, '<div class="table-wrap"><table>')
    .replace(/<\/table>/g, '</table></div>');
  return { meta, html: linkNeeds(html), toc, samples, images };
}

/**
 * 1章の表（やりたいことと方法。場面ごとに分かれていてもすべて）の行に id（need-N）を付け、行から飛んだ先の見出しの下に「表へ戻る」を置く。
 * 同じ見出しを何行かが指すときは、最初の行へ戻す
 */
function linkNeeds(html) {
  const chapter = /<h1 id="s1">[\s\S]*?(?=<h1 |$)/.exec(html);
  if (!chapter || !/<tbody>/.test(chapter[0])) throw new Error('1章に「やりたいこと」の表がありません');
  // 1章の表（場面ごとに分かれていてもすべて）の行に通し番号の id を付け、行が指す節へ戻り先を覚える（同じ節は最初の行へ戻す）
  const backOf = new Map();
  let n = 0;
  const rows = chapter[0].replace(/<tbody>[\s\S]*?<\/tbody>/g, (table) =>
    table.replace(/<tr>([\s\S]*?)<\/tr>/g, (_row, cells) => {
      const rowId = `need-${++n}`;
      for (const [, target] of cells.matchAll(/href="#(s[^"]+)"/g)) if (!backOf.has(target)) backOf.set(target, rowId);
      return `<tr id="${rowId}">${cells}</tr>`;
    }),
  );
  const linked = html.slice(0, chapter.index) + rows + html.slice(chapter.index + chapter[0].length);
  return linked.replace(/(<h([12]) id="(s[^"]+)">[\s\S]*?<\/h\2>\n)/g, (head, _all, _d, id) =>
    backOf.has(id) ? `${head}<p class="back"><a href="#${backOf.get(id)}">↩ やりたいことの表に戻る</a></p>\n` : head,
  );
}

function tocHtml(toc) {
  const out = [];
  let open = false;
  for (const { depth, id, title } of toc) {
    const link = `<a href="#${id}">${escapeHtml(title)}</a>`;
    if (depth === 1) {
      if (open) out.push('</ul></li>');
      out.push(`<li>${link}<ul>`);
      open = true;
    } else if (open) {
      out.push(`<li>${link}</li>`);
    }
  }
  if (open) out.push('</ul></li>');
  return `<ul class="toc">${out.join('').replace(/<ul><\/ul>/g, '')}</ul>`;
}

function build({ slug, file }) {
  const { meta, html, toc, samples, images } = render(readFileSync(join(srcDir, file), 'utf8'));
  const outDir = join(outRoot, slug);
  rmSync(outDir, { recursive: true, force: true });
  mkdirSync(outDir, { recursive: true });
  for (const p of [...samples, ...images]) {
    mkdirSync(dirname(join(outDir, p)), { recursive: true });
    copyFileSync(join(srcDir, p), join(outDir, p));
  }
  const page = readFileSync(join(webDir, 'template.html'), 'utf8')
    .replaceAll('{{title}}', escapeHtml(meta.title ?? ''))
    .replaceAll('{{subtitle}}', escapeHtml(meta.subtitle ?? ''))
    .replaceAll('{{date}}', escapeHtml(meta.date ?? ''))
    .replaceAll('{{toc}}', () => tocHtml(toc))
    .replace('{{body}}', () => html);
  writeFileSync(join(outDir, 'index.html'), page);
  for (const f of ['manual.css', 'manual.js', 'samples.js']) copyFileSync(join(webDir, f), join(outRoot, f));
  console.log(`manual: ${slug}（見出し ${toc.length}・図 ${images.size}・サンプル ${samples.size}）`);
}

rmSync(outRoot, { recursive: true, force: true });
for (const m of MANUALS) build(m);
