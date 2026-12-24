<script setup lang="ts">
import { withBase } from 'vitepress';
import { nextTick, onBeforeUnmount, onMounted, ref } from 'vue';
import { formatSearchTitle, matchCatalogBooks, type FlatBookHit } from '../lib/book-utils';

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

interface DisplayHit {
  url: string;
  book: string;
  chapter: string;
  excerpt: string;
  exact: boolean;
}

const PAGE_SIZE = 20;

const open = ref(false);
const query = ref('');
const loading = ref(false);
const loadingMore = ref(false);
const exactOnly = ref(false);
const errorMsg = ref('');
const bookHits = ref<FlatBookHit[]>([]);
const hits = ref<DisplayHit[]>([]);
const total = ref(0);
const exactCount = ref(0);
const inputEl = ref<HTMLInputElement | null>(null);

let pf: PagefindApi | null = null;
let searchSeq = 0;
let debounceTimer: number | undefined;
let composing = false;
let mergedQueue: Array<{ item: PagefindResultItem; exact: boolean }> = [];
let loadedCount = 0;

async function ensurePagefind(): Promise<PagefindApi | null> {
  if (pf) return pf;
  try {
    const mod = (await import(/* @vite-ignore */ withBase('/pagefind/pagefind.js'))) as PagefindApi;
    if (typeof mod.init === 'function') await mod.init();
    pf = mod;
    return pf;
  } catch {
    errorMsg.value = '全文索引仅在构建后的静态站点可用，请先运行 npm run docs:build。';
    return null;
  }
}

async function loadNextPage(seq: number) {
  const slice = mergedQueue.slice(loadedCount, loadedCount + PAGE_SIZE);
  if (!slice.length) return;
  const dataList = await Promise.all(
    slice.map(async ({ item, exact }) => {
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
  if (seq !== searchSeq) return;
  loadedCount += slice.length;
  hits.value = [...hits.value, ...dataList];
}

async function runSearch(raw: string) {
  const q = raw.trim();
  const seq = ++searchSeq;
  mergedQueue = [];
  loadedCount = 0;

  if (!q) {
    bookHits.value = [];
    hits.value = [];
    total.value = 0;
    exactCount.value = 0;
    errorMsg.value = '';
    loading.value = false;
    return;
  }

  // 1. Instant catalog book & subcategory matches
  bookHits.value = matchCatalogBooks(q, 8);

  // 2. Pagefind full-text search (exact phrase prioritized for multi-char CJK queries)
  loading.value = true;
  errorMsg.value = '';
  const api = await ensurePagefind();
  if (!api || seq !== searchSeq) {
    loading.value = false;
    return;
  }

  try {
    const shouldTryExact =
      q.length >= 2 && !/[\s"“”]/.test(q) && /[\u4e00-\u9fff]/.test(q);

    let exactItems: PagefindResultItem[] = [];
    let fuzzyItems: PagefindResultItem[] = [];

    if (shouldTryExact) {
      const [exactRes, fuzzyRes] = await Promise.all([
        api.search(`"${q}"`),
        exactOnly.value ? Promise.resolve({ results: [] }) : api.search(q),
      ]);
      if (seq !== searchSeq) return;
      exactItems = exactRes.results || [];
      fuzzyItems = fuzzyRes.results || [];
    } else {
      const res = await api.search(q);
      if (seq !== searchSeq) return;
      fuzzyItems = res.results || [];
    }

    exactCount.value = exactItems.length;

    const seen = new Set<string>();
    const combined: Array<{ item: PagefindResultItem; exact: boolean }> = [];
    for (const item of exactItems) {
      if (!seen.has(item.id)) {
        seen.add(item.id);
        combined.push({ item, exact: true });
      }
    }
    if (!exactOnly.value) {
      for (const item of fuzzyItems) {
        if (!seen.has(item.id)) {
          seen.add(item.id);
          combined.push({ item, exact: false });
        }
      }
    }

    mergedQueue = combined;
    total.value = combined.length;
    hits.value = [];
    await loadNextPage(seq);
  } catch {
    if (seq === searchSeq) {
      errorMsg.value = '检索失败，请刷新页面后重试。';
    }
  } finally {
    if (seq === searchSeq) loading.value = false;
  }
}

async function handleLoadMore() {
  if (loadingMore.value || loadedCount >= mergedQueue.length) return;
  loadingMore.value = true;
  try {
    await loadNextPage(searchSeq);
  } finally {
    loadingMore.value = false;
  }
}

function onInput() {
  if (composing) return;
  window.clearTimeout(debounceTimer);
  debounceTimer = window.setTimeout(() => {
    runSearch(query.value);
  }, 180);
}

function onCompositionStart() {
  composing = true;
}

function onCompositionEnd() {
  composing = false;
  onInput();
}

function toggleExactMode() {
  exactOnly.value = !exactOnly.value;
  if (query.value.trim()) {
    runSearch(query.value);
  }
}

function openModal(initialQuery?: string) {
  open.value = true;
  if (typeof initialQuery === 'string' && initialQuery.trim()) {
    query.value = initialQuery.trim();
    runSearch(query.value);
  }
  nextTick(() => {
    inputEl.value?.focus();
    inputEl.value?.select();
  });
}

function closeModal() {
  open.value = false;
}

function onKeyDown(e: KeyboardEvent) {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
    e.preventDefault();
    if (open.value) closeModal();
    else openModal();
  } else if (e.key === 'Escape' && open.value) {
    closeModal();
  }
}

function onCustomOpen(e: Event) {
  const detail = (e as CustomEvent<{ query?: string }>).detail;
  openModal(detail?.query);
}

onMounted(() => {
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('xd-open-search', onCustomOpen);
});

onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKeyDown);
  window.removeEventListener('xd-open-search', onCustomOpen);
  window.clearTimeout(debounceTimer);
});
</script>

<template>
  <button type="button" class="xd-nav-search-btn" aria-label="全文检索古籍" @click="openModal()">
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <circle cx="11" cy="11" r="8"></circle>
      <path d="m21 21-4.3-4.3"></path>
    </svg>
    <span class="xd-nav-search-label">全文搜索</span>
    <kbd class="xd-nav-search-kbd">Ctrl K</kbd>
  </button>

  <Teleport to="body">
    <div v-if="open" class="xd-pf-backdrop" role="dialog" aria-modal="true" aria-label="古籍全文检索" @click.self="closeModal">
      <div class="xd-pf-modal">
        <div class="xd-pf-head">
          <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <circle cx="11" cy="11" r="8"></circle>
            <path d="m21 21-4.3-4.3"></path>
          </svg>
          <input
            ref="inputEl"
            v-model="query"
            type="search"
            class="xd-pf-input"
            placeholder="搜书名或正文词句（如：道可道、羊刃、伤官见官、紫微斗数）"
            @input="onInput"
            @compositionstart="onCompositionStart"
            @compositionend="onCompositionEnd"
          />
          <button
            type="button"
            class="xd-pf-mode"
            :class="{ 'is-active': exactOnly }"
            title="仅显示完整连续词句命中"
            @click="toggleExactMode"
          >
            仅精确词
          </button>
          <button type="button" class="xd-pf-close" @click="closeModal">ESC</button>
        </div>

        <div class="xd-pf-body">
          <!-- Instant Book / Category Direct Hits -->
          <div v-if="bookHits.length > 0" class="xd-pf-books">
            <div class="xd-pf-sec-label">典籍直达（{{ bookHits.length }}）</div>
            <div class="xd-pf-book-pills">
              <a
                v-for="b in bookHits"
                :key="b.dir"
                class="xd-pf-book-pill"
                :href="withBase(`/${b.dir}/`)"
                @click="closeModal"
              >
                <strong>{{ b.title }}</strong>
                <span>{{ b.cat }}部 · {{ b.count }} 篇</span>
              </a>
            </div>
          </div>

          <p v-if="errorMsg" class="xd-pf-hint is-err">{{ errorMsg }}</p>
          <p v-else-if="loading" class="xd-pf-hint">正在检索 3,100 篇典籍分片索引…</p>
          <p v-else-if="!query.trim()" class="xd-pf-hint">
            支持书名、子部与 3,100 篇古籍正文即时检索；多字词句自动优先展示<strong>精确连词</strong>命中。
          </p>
          <p v-else-if="hits.length === 0 && bookHits.length === 0" class="xd-pf-hint">
            未找到包含「{{ query }}」的典籍或篇章，可尝试缩短关键词或关闭「仅精确词」。
          </p>
          <template v-else-if="hits.length > 0">
            <p class="xd-pf-count">
              正文共命中 <strong>{{ total }}</strong> 篇
              <span v-if="exactCount > 0">（其中精确词句 {{ exactCount }} 篇，已置顶）</span>
            </p>
            <ul class="xd-pf-list">
              <li v-for="item in hits" :key="item.url">
                <a class="xd-pf-item" :href="item.url" @click="closeModal">
                  <div class="xd-pf-item-head">
                    <strong class="xd-pf-item-title">《{{ item.book }}》· {{ item.chapter }}</strong>
                    <span v-if="item.exact" class="xd-pf-exact-badge">精确</span>
                  </div>
                  <span class="xd-pf-item-excerpt" v-html="item.excerpt"></span>
                </a>
              </li>
            </ul>
            <div v-if="hits.length < total" class="xd-pf-more">
              <button type="button" class="xd-btn" :disabled="loadingMore" @click="handleLoadMore">
                {{ loadingMore ? '正在加载…' : `加载更多（剩余 ${total - hits.length} 篇）` }}
              </button>
            </div>
          </template>
        </div>
      </div>
    </div>
  </Teleport>
</template>
