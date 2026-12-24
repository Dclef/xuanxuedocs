<script setup lang="ts">
import { withBase } from 'vitepress';
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import catalogData from '../../catalog.json';
import { formatSearchTitle } from '../lib/book-utils';

interface BookEntry {
  title: string;
  dir: string;
  count: number;
}

interface SubCategory {
  name: string;
  books: BookEntry[];
}

interface Category {
  name: string;
  subs: SubCategory[];
}

interface RecentItem {
  title: string;
  book: string;
  href: string;
}

interface InlineHit {
  url: string;
  book: string;
  chapter: string;
  excerpt: string;
  exact: boolean;
}

interface PagefindResultData {
  url: string;
  excerpt: string;
  meta?: { title?: string };
}

interface PagefindResultItem {
  id: string;
  data: () => Promise<PagefindResultData>;
}

interface PagefindApi {
  init?: () => Promise<void>;
  search: (query: string) => Promise<{ results: PagefindResultItem[] }>;
}

const RECENT_KEY = 'xx_docs_recent_v1';
const categories = catalogData as Category[];

const CAT_DESC: Record<string, string> = {
  山: '修身养性 · 导引拳法',
  医: '岐黄本草 · 针灸方脉',
  命: '子平八字 · 紫微七政',
  相: '堪舆地理 · 相法星象',
  卜: '周易六爻 · 奇门六壬',
  经: '道释原典 · 诸子玄经',
};

const query = ref('');
const activeCat = ref<string>('全部');
const recent = ref<RecentItem[]>([]);
const searchEl = ref<HTMLInputElement | null>(null);

// Unified inline full-text preview right under homepage search bar
const inlineLoading = ref(false);
const inlineTotal = ref(0);
const inlineHits = ref<InlineHit[]>([]);
let pfApi: PagefindApi | null = null;
let inlineSeq = 0;
let inlineTimer: number | undefined;
let composing = false;

const totalBooks = computed(() =>
  categories.reduce((acc, c) => acc + c.subs.reduce((n, s) => n + s.books.length, 0), 0),
);

const totalChapters = computed(() =>
  categories.reduce(
    (acc, c) => acc + c.subs.reduce((n, s) => n + s.books.reduce((m, b) => m + b.count, 0), 0),
    0,
  ),
);

const filteredCategories = computed(() => {
  const q = query.value.trim().toLowerCase();
  return categories
    .filter((c) => activeCat.value === '全部' || c.name === activeCat.value)
    .map((c) => {
      const subs = c.subs
        .map((s) => ({
          ...s,
          books: s.books.filter(
            (b) =>
              !q ||
              b.title.toLowerCase().includes(q) ||
              b.dir.toLowerCase().includes(q) ||
              s.name.toLowerCase().includes(q),
          ),
        }))
        .filter((s) => s.books.length > 0);
      return {
        ...c,
        desc: CAT_DESC[c.name] || '',
        subs,
        count: subs.reduce((n, s) => n + s.books.length, 0),
      };
    })
    .filter((c) => c.subs.length > 0);
});

const matchedCount = computed(() =>
  filteredCategories.value.reduce((acc, c) => acc + c.count, 0),
);

function bookHref(dir: string): string {
  return withBase(`/${dir}/`);
}

const isUnifiedDocs = withBase('/') === '/docs/';
const paibanHref = isUnifiedDocs ? '/paiban' : 'https://xuanxue.dclef.com/paiban';
const guideHref = isUnifiedDocs ? '/' : 'https://xuanxue.dclef.com/';

function openFullSearch(initial?: string) {
  window.dispatchEvent(
    new CustomEvent('xd-open-search', { detail: { query: initial ?? query.value.trim() } }),
  );
}

async function runInlineFullText(raw: string) {
  const q = raw.trim();
  const seq = ++inlineSeq;
  if (q.length < 2) {
    inlineHits.value = [];
    inlineTotal.value = 0;
    inlineLoading.value = false;
    return;
  }

  inlineLoading.value = true;
  try {
    if (!pfApi) {
      const mod = (await import(/* @vite-ignore */ withBase('/pagefind/pagefind.js'))) as PagefindApi;
      if (typeof mod.init === 'function') await mod.init();
      pfApi = mod;
    }
    if (seq !== inlineSeq) return;

    const tryExact = !/[\s"“”]/.test(q) && /[\u4e00-\u9fff]/.test(q);
    const [exactRes, fuzzyRes] = await Promise.all([
      tryExact ? pfApi.search(`"${q}"`) : Promise.resolve({ results: [] }),
      pfApi.search(q),
    ]);
    if (seq !== inlineSeq) return;

    const seen = new Set<string>();
    const combined: Array<{ item: PagefindResultItem; exact: boolean }> = [];
    for (const r of exactRes.results || []) {
      if (!seen.has(r.id)) {
        seen.add(r.id);
        combined.push({ item: r, exact: true });
      }
    }
    for (const r of fuzzyRes.results || []) {
      if (!seen.has(r.id)) {
        seen.add(r.id);
        combined.push({ item: r, exact: false });
      }
    }

    inlineTotal.value = combined.length;
    const top = combined.slice(0, 6);
    const loaded = await Promise.all(
      top.map(async ({ item, exact }) => {
        const d = await item.data();
        const { book, chapter } = formatSearchTitle(d.meta?.title, d.url);
        return {
          url: d.url.replace(/\.html$/i, ''),
          book,
          chapter,
          excerpt: d.excerpt,
          exact,
        };
      }),
    );
    if (seq !== inlineSeq) return;
    inlineHits.value = loaded;
  } catch {
    if (seq === inlineSeq) {
      inlineHits.value = [];
      inlineTotal.value = 0;
    }
  } finally {
    if (seq === inlineSeq) inlineLoading.value = false;
  }
}

watch(query, (val) => {
  if (composing) return;
  window.clearTimeout(inlineTimer);
  inlineTimer = window.setTimeout(() => {
    runInlineFullText(val);
  }, 220);
});

function onCompositionStart() {
  composing = true;
}

function onCompositionEnd() {
  composing = false;
  window.clearTimeout(inlineTimer);
  inlineTimer = window.setTimeout(() => {
    runInlineFullText(query.value);
  }, 120);
}

function onKeyDown(e: KeyboardEvent) {
  if (
    e.key === '/' &&
    document.activeElement?.tagName !== 'INPUT' &&
    document.activeElement?.tagName !== 'TEXTAREA'
  ) {
    e.preventDefault();
    searchEl.value?.focus();
  }
}

onMounted(() => {
  try {
    const raw = localStorage.getItem(RECENT_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as RecentItem[];
      if (Array.isArray(parsed)) recent.value = parsed.slice(0, 6);
    }
  } catch {
    // ignore storage errors
  }
  const hash = decodeURIComponent(window.location.hash || '');
  const m = hash.match(/^#cat-(.+)$/);
  if (m && categories.some((c) => c.name === m[1])) {
    activeCat.value = m[1];
  }
  window.addEventListener('keydown', onKeyDown);
});

onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKeyDown);
  window.clearTimeout(inlineTimer);
});
</script>

<template>
  <main class="xd-home">
    <!-- Classical Library Masthead -->
    <header class="xd-masthead">
      <svg class="xd-masthead-art" viewBox="0 0 960 200" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
        <g fill="none" stroke="currentColor">
          <circle cx="480" cy="215" r="190" stroke-width="0.7" opacity="0.16" />
          <circle cx="480" cy="215" r="146" stroke-width="0.6" stroke-dasharray="3 5" opacity="0.18" />
          <circle cx="480" cy="215" r="102" stroke-width="0.6" opacity="0.12" />
          <path d="M40,175 Q170,138 300,168 T560,162 T820,170 T940,152" stroke-width="0.9" opacity="0.16" />
          <path d="M20,190 Q200,158 380,182 T740,176 T940,168" stroke-width="0.7" opacity="0.12" />
        </g>
        <path
          d="M0,185 C150,148 270,170 420,154 C570,138 710,168 850,146 C905,137 935,148 960,156 L960,200 L0,200 Z"
          fill="currentColor"
          opacity="0.06"
        />
      </svg>

      <div class="xd-masthead-inner">
        <div class="xd-title-row">
          <h1 class="xd-title">玄学原文</h1>
          <span class="xd-seal-vertical" aria-hidden="true">藏书</span>
        </div>
        <p class="xd-sub">
          山医命相卜经 · 典藏 {{ totalBooks }} 部 · 共 {{ totalChapters.toLocaleString('zh-CN') }} 篇原典
        </p>
      </div>
    </header>

    <div class="xd-ink-divider" aria-hidden="true">
      <span class="xd-diamond-hollow"></span>
    </div>

    <!-- Unified Library Search & Six-Department Ribbon -->
    <section class="xd-ribbon" aria-label="书目与全文检索">
      <div class="xd-ribbon-top">
        <div class="xd-filter-box">
          <svg class="xd-filter-icon" viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true">
            <circle cx="11" cy="11" r="7" />
            <path d="m20 20-3.5-3.5" stroke-linecap="round" />
          </svg>
          <input
            ref="searchEl"
            v-model="query"
            class="xd-search-input"
            type="search"
            placeholder="搜书名或古籍正文（按 / 聚焦，回车看全部）"
            aria-label="搜书名或古籍正文"
            @compositionstart="onCompositionStart"
            @compositionend="onCompositionEnd"
            @keydown.enter.prevent="openFullSearch(query)"
          />
          <button v-if="query" type="button" class="xd-clear-btn" @click="query = ''">清除</button>
        </div>

        <div class="xd-ribbon-actions">
          <button type="button" class="xd-btn is-navy" @click="openFullSearch()">
            全文检索
            <kbd>Ctrl K</kbd>
          </button>
          <a class="xd-btn is-primary" :href="paibanHref" target="_self">在线排盘</a>
          <a class="xd-btn" :href="guideHref" target="_self">玄学指南</a>
        </div>
      </div>

      <nav class="xd-cat-nav" aria-label="部类筛选">
        <button
          type="button"
          class="xd-cat-chip"
          :class="{ 'is-active': activeCat === '全部' }"
          @click="activeCat = '全部'"
        >
          <b>全部典籍</b>
          <span>{{ totalBooks }}</span>
        </button>
        <button
          v-for="cat in categories"
          :key="cat.name"
          type="button"
          class="xd-cat-chip"
          :class="{ 'is-active': activeCat === cat.name }"
          @click="activeCat = cat.name"
        >
          <b>{{ cat.name }}部</b>
          <span>{{ cat.subs.reduce((n, s) => n + s.books.length, 0) }}</span>
        </button>
      </nav>
    </section>

    <!-- Unified Live Full-Text Results Panel (appears automatically when typing >= 2 chars) -->
    <section v-if="query.trim().length >= 2 && (inlineLoading || inlineHits.length > 0)" class="xd-inline-search">
      <div class="xd-inline-search-head">
        <div>
          <span class="xd-inline-title">正文全文命中</span>
          <span v-if="!inlineLoading" class="xd-inline-meta">
            「{{ query.trim() }}」共命中 {{ inlineTotal }} 篇
          </span>
          <span v-else class="xd-inline-meta">正在检索全文分片…</span>
        </div>
        <button v-if="inlineTotal > 0" type="button" class="xd-reset-link" @click="openFullSearch(query)">
          查看全部 {{ inlineTotal }} 条 ›
        </button>
      </div>

      <div v-if="inlineHits.length > 0" class="xd-inline-grid">
        <a v-for="hit in inlineHits" :key="hit.url" class="xd-pf-item" :href="hit.url">
          <div class="xd-pf-item-head">
            <strong class="xd-pf-item-title">《{{ hit.book }}》· {{ hit.chapter }}</strong>
            <span v-if="hit.exact" class="xd-pf-exact-badge">精确</span>
          </div>
          <span class="xd-pf-item-excerpt" v-html="hit.excerpt"></span>
        </a>
      </div>
    </section>

    <!-- Recent Reading Bookmark Strip -->
    <div v-if="recent.length > 0 && !query" class="xd-recent">
      <span class="xd-recent-label">最近披阅</span>
      <div class="xd-recent-links">
        <a v-for="item in recent" :key="item.href" :href="item.href">
          <strong>{{ item.book }}</strong>
          <span>{{ item.title }}</span>
        </a>
      </div>
    </div>

    <p v-if="query || activeCat !== '全部'" class="xd-filter-status" aria-live="polite">
      匹配书目 <strong>{{ matchedCount }}</strong> 部
      <button type="button" class="xd-reset-link" @click="query = ''; activeCat = '全部'">
        查看全部
      </button>
    </p>

    <!-- Six-Department Parchment Shelf Cards -->
    <section
      v-for="cat in filteredCategories"
      :id="`cat-${cat.name}`"
      :key="cat.name"
      class="xd-cat-section"
    >
      <div class="xd-cat-head">
        <div class="xd-cat-title-wrap">
          <span class="xd-cat-badge">{{ cat.name }}</span>
          <div>
            <h2>{{ cat.name }}部典藏</h2>
            <p v-if="cat.desc" class="xd-cat-desc">{{ cat.desc }}</p>
          </div>
        </div>
        <span class="xd-cat-count">共 {{ cat.count }} 部</span>
      </div>

      <div class="xd-cat-rule" aria-hidden="true">
        <span class="xd-diamond-solid"></span>
      </div>

      <template v-for="sub in cat.subs" :key="sub.name">
        <h3 v-if="cat.subs.length > 1 || sub.name !== cat.name" class="xd-sub-title">
          <span class="xd-sub-dot" aria-hidden="true"></span>
          {{ sub.name }}
          <small>{{ sub.books.length }}</small>
        </h3>
        <div class="xd-book-grid">
          <a
            v-for="book in sub.books"
            :key="book.dir"
            class="xd-book-card"
            :href="bookHref(book.dir)"
          >
            <span class="xd-book-name">{{ book.title }}</span>
            <span class="xd-book-cnt">{{ book.count }} 篇</span>
          </a>
        </div>
      </template>
    </section>

    <div v-if="filteredCategories.length === 0 && !inlineLoading && inlineHits.length === 0" class="xd-empty">
      <p>书目与正文中均未匹配到「{{ query }}」</p>
      <button type="button" class="xd-btn is-navy" @click="openFullSearch(query)">打开高级全文检索</button>
    </div>
  </main>
</template>
