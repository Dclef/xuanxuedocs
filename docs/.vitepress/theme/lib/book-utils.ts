import catalogData from '../../catalog.json';

export interface BookEntry {
  title: string;
  dir: string;
  count: number;
}

export interface SubCategory {
  name: string;
  books: BookEntry[];
}

export interface Category {
  name: string;
  subs: SubCategory[];
}

export interface FlatBookHit {
  title: string;
  dir: string;
  count: number;
  cat: string;
  sub: string;
}

const categories = catalogData as Category[];

export const ALL_BOOKS: FlatBookHit[] = categories.flatMap((c) =>
  c.subs.flatMap((s) =>
    s.books.map((b) => ({
      title: b.title,
      dir: b.dir,
      count: b.count,
      cat: c.name,
      sub: s.name,
    })),
  ),
);

/**
 * Strip numeric sorting prefixes (000/001) and redundant repeated book title prefixes
 * from chapter titles for crisp TOC and search result display.
 */
export function cleanChapterTitle(raw: string, bookTitle?: string): string {
  let s = (raw || '').trim();
  // Strip leading 3-digit sort prefix like "000" or "012" when followed by non-digit
  s = s.replace(/^\d{3}(?=\D)/, '').trim();

  if (bookTitle) {
    const cleanBook = bookTitle
      .replace(/[《》]/g, '')
      .replace(/（[^）]*）/g, '')
      .replace(/-原文$/, '')
      .trim();
    const esc = cleanBook.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    if (esc) {
      // Strip leading 《BookTitle》 or BookTitle： or BookTitle: or BookTitle- or BookTitle + space
      const re = new RegExp(`^(?:《${esc}》|${esc})\\s*[：:·\\-—]?\\s*`);
      const stripped = s.replace(re, '').trim();
      if (stripped.length >= 2) {
        s = stripped;
      }
    }
  }

  // Collapse awkward space inside "卷 一·" -> "卷一 · "
  s = s.replace(/^卷\s+([一二三四五六七八九十百千0-9]+)\s*[·．.]?\s*/, '卷$1 · ');
  return s || raw;
}

/**
 * Clean Pagefind title metadata like "穷通宝鉴 · 穷通宝鉴：论甲木 | 玄学原文"
 */
export function formatSearchTitle(rawTitle: string | undefined, url: string): { book: string; chapter: string } {
  const cleaned = (rawTitle || '').replace(/\s*\|\s*玄学原文$/, '').trim();
  if (cleaned && cleaned !== '玄学原文' && cleaned.includes(' · ')) {
    const idx = cleaned.indexOf(' · ');
    const book = cleaned.slice(0, idx).trim();
    const chap = cleanChapterTitle(cleaned.slice(idx + 3).trim(), book);
    return { book, chapter: chap };
  }
  const path = decodeURIComponent(url)
    .replace(/^\/(?:xuanxuedocs|docs)\//, '')
    .replace(/\.html$/i, '')
    .replace(/\/$/, '');
  const parts = path.split('/').filter(Boolean);
  const book = parts[0] || '玄学原文';
  const chapter = parts.length > 1 ? cleanChapterTitle(parts[parts.length - 1], book) : '全书目录';
  return { book, chapter };
}

/**
 * Search 160 books & subcategories instantaneously from catalog.json
 */
export function matchCatalogBooks(rawQuery: string, limit = 8): FlatBookHit[] {
  const q = rawQuery.trim().toLowerCase();
  if (!q) return [];
  const scored: Array<{ item: FlatBookHit; score: number }> = [];
  for (const b of ALL_BOOKS) {
    const t = b.title.toLowerCase();
    const d = b.dir.toLowerCase();
    const s = b.sub.toLowerCase();
    const c = b.cat.toLowerCase();
    let score = 0;
    if (t === q || d === q) score = 100;
    else if (t.startsWith(q)) score = 80;
    else if (t.includes(q) || d.includes(q)) score = 60;
    else if (s === q) score = 55;
    else if (s.includes(q)) score = 40;
    else if (c === q || `${c}部` === q) score = 20;
    if (score > 0) scored.push({ item: b, score });
  }
  scored.sort((a, b) => b.score - a.score || b.item.count - a.item.count);
  return scored.slice(0, limit).map((x) => x.item);
}

/**
 * Non-destructive client-side classical prose typographic enhancer.
 * Enhances raw ancient text <p> blocks inside .vp-doc:
 * - Hides duplicate first-line title that repeats the masthead
 * - Distinguishes 原文/经曰 vs 原注/徐注/任氏曰/象曰/彖曰/白话翻译 annotations
 * - Styles 易经 hexagram line labels (初九：/九二：/六三：/上九：/用九：)
 * - Styles classical subsection headers (第一章（...）, 一、天道, 卷下)
 */
const CANON_RE = /^(原文|经曰|经云|正文|古歌|赋曰|诗曰|诀曰)\s*[：:]/;
const NOTE_RE =
  /^(原注|徐注|任氏曰|任注|刘注|注曰|注|按|评注|评曰|集注|补注|释曰|解曰|疏|释|白话翻译|白话解|白话|译文|讲解|解析|象曰|彖曰|文言曰|系辞曰|正义曰)\s*[：:]/;
const YAO_RE = /^(初[六九]|(?:九|六)[二三四五]|上[六九]|用[六九])\s*[：:]/;
const GUA_RE =
  /^(乾|坤|屯|蒙|需|讼|师|比|小畜|履|泰|否|同人|大有|谦|豫|随|蛊|临|观|噬嗑|贲|剥|复|无妄|大畜|颐|大过|坎|离|咸|恒|遁|大壮|晋|明夷|家人|睽|蹇|解|损|益|夬|姤|萃|升|困|井|革|鼎|震|艮|渐|归妹|丰|旅|巽|兑|涣|节|中孚|小过|既济|未济)\s*[：:]/;
const SUBHEAD_RE =
  /^(?:第[一二三四五六七八九十百千万0-9]+[章卷回节篇卦部](?:[（(][^）)]{1,18}[）)]|\s+\S{1,16})?|[一二三四五六七八九十]+[、．.]\s*[^\s。！？；，]{1,16}|[上中下]卷|卷[一二三四五六七八九十0-9]+|《[^》]{2,18}》(?:诗诀|歌诀|总论|序)?|通神论|六亲论|体用论)$/;

function normalizeCmp(s: string): string {
  return s
    .replace(/[《》【】（）()：:·\s\-—、，。]/g, '')
    .replace(/评注|校注本|原文/g, '')
    .toLowerCase();
}

export function enhanceClassicalProse(
  docEl: HTMLElement | null,
  bookTitle: string,
  chapterTitle: string,
) {
  if (!docEl) return;
  const paragraphs = Array.from(docEl.querySelectorAll<HTMLParagraphElement>(':scope > p, :scope > div > p'));
  if (!paragraphs.length) return;

  const normBook = normalizeCmp(bookTitle);
  const normChap = normalizeCmp(chapterTitle);
  const isYiBook = bookTitle.includes('易');
  let inNoteBlock = false;
  let firstContentChecked = false;

  for (const p of paragraphs) {
    // Skip already enhanced paragraphs (idempotent on re-run)
    if (p.dataset.xdEnhanced === '1') continue;
    p.dataset.xdEnhanced = '1';

    const text = (p.textContent || '').trim();
    if (!text) continue;

    // Only enhance pure-text paragraphs (do not break paragraphs with nested HTML/links/images)
    const isPlainText = p.children.length === 0;

    // 1. Hide redundant first-line title that repeats book/chapter masthead
    if (!firstContentChecked) {
      firstContentChecked = true;
      if (isPlainText && text.length <= 48 && !/[。！？]$/.test(text)) {
        const nt = normalizeCmp(text);
        if (
          nt &&
          (nt === normChap ||
            nt === normBook ||
            nt === normBook + normChap ||
            (normChap.length >= 3 && nt.includes(normChap) && nt.length <= normChap.length + normBook.length + 6))
        ) {
          p.classList.add('xd-dup-title');
          continue;
        }
      }
    }

    if (!isPlainText) {
      inNoteBlock = false;
      continue;
    }

    // 2. Original canon vs commentary/annotation blocks
    const canonMatch = text.match(CANON_RE);
    if (canonMatch) {
      inNoteBlock = false;
      const label = canonMatch[1];
      const rest = text.slice(canonMatch[0].length).trim();
      p.classList.add('xd-prose-canon');
      p.innerHTML = '';
      const badge = document.createElement('span');
      badge.className = 'xd-tag is-canon';
      badge.textContent = label;
      p.appendChild(badge);
      if (rest) {
        p.appendChild(document.createTextNode(rest));
      }
      continue;
    }

    const noteMatch = text.match(NOTE_RE);
    if (noteMatch) {
      inNoteBlock = true;
      const label = noteMatch[1];
      const rest = text.slice(noteMatch[0].length).trim();
      p.classList.add('xd-prose-note');
      p.innerHTML = '';
      const badge = document.createElement('span');
      badge.className = 'xd-tag is-note';
      badge.textContent = label;
      p.appendChild(badge);
      if (rest) {
        p.appendChild(document.createTextNode(rest));
      }
      continue;
    }

    // 3. Classical subsection heading
    if (text.length <= 26 && !/[。！？；]$/.test(text) && SUBHEAD_RE.test(text)) {
      inNoteBlock = false;
      p.classList.add('xd-prose-subhead');
      continue;
    }

    // 4. I-Ching / hexagram Yao or Gua line (初九：/ 九二：/ 乾：)
    const yaoMatch = text.match(YAO_RE) || (isYiBook ? text.match(GUA_RE) : null);
    if (yaoMatch) {
      inNoteBlock = false;
      const label = yaoMatch[1];
      const rest = text.slice(yaoMatch[0].length).trim();
      p.classList.add('xd-prose-yao');
      p.innerHTML = '';
      const strong = document.createElement('strong');
      strong.className = 'xd-yao-label';
      strong.textContent = `${label}：`;
      p.appendChild(strong);
      p.appendChild(document.createTextNode(rest));
      continue;
    }

    // 5. Continuation paragraphs inside a note block vs normal prose
    if (inNoteBlock) {
      p.classList.add('xd-prose-note-cont');
    } else if (text.length >= 9 || /[，。！？；：]/.test(text)) {
      p.classList.add('xd-prose-body');
    } else {
      // Very short standalone line / label
      p.classList.add('xd-prose-verse');
    }
  }
}
