<script setup lang="ts">
import { withBase } from 'vitepress';
import { nextTick, onBeforeUnmount, onMounted, ref } from 'vue';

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

const open = ref(false);
const query = ref('');
const loading = ref(false);
const errorMsg = ref('');
const results = ref<PagefindResultData[]>([]);
const total = ref(0);
const inputEl = ref<HTMLInputElement | null>(null);

let pf: PagefindApi | null = null;
let searchSeq = 0;
let debounceTimer: number | undefined;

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

async function runSearch(raw: string) {
  const q = raw.trim();
  const seq = ++searchSeq;
  if (!q) {
    results.value = [];
    total.value = 0;
    errorMsg.value = '';
    loading.value = false;
    return;
  }
  loading.value = true;
  errorMsg.value = '';
  const api = await ensurePagefind();
  if (!api || seq !== searchSeq) {
    loading.value = false;
    return;
  }
  try {
    const res = await api.search(q);
    if (seq !== searchSeq) return;
    total.value = res.results.length;
    const top = res.results.slice(0, 20);
    const items = await Promise.all(top.map((r) => r.data()));
    if (seq !== searchSeq) return;
    results.value = items;
  } catch {
    errorMsg.value = '检索失败，请刷新页面后重试。';
  } finally {
    if (seq === searchSeq) loading.value = false;
  }
}

function onInput() {
  window.clearTimeout(debounceTimer);
  debounceTimer = window.setTimeout(() => {
    runSearch(query.value);
  }, 180);
}

function openModal() {
  open.value = true;
  nextTick(() => {
    inputEl.value?.focus();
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

onMounted(() => {
  window.addEventListener('keydown', onKeyDown);
});

onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKeyDown);
  window.clearTimeout(debounceTimer);
});
</script>

<template>
  <button type="button" class="xd-nav-search-btn" aria-label="全文检索古籍" @click="openModal">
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
            placeholder="检索 160 部古籍正文（如：子平、羊刃、调候、黄帝）"
            @input="onInput"
          />
          <button type="button" class="xd-pf-close" @click="closeModal">ESC</button>
        </div>

        <div class="xd-pf-body">
          <p v-if="errorMsg" class="xd-pf-hint is-err">{{ errorMsg }}</p>
          <p v-else-if="loading" class="xd-pf-hint">正在检索古籍分片索引…</p>
          <p v-else-if="!query.trim()" class="xd-pf-hint">输入任意词句即可在 3,100 篇典籍中纯前端即时检索。</p>
          <p v-else-if="results.length === 0" class="xd-pf-hint">未找到包含「{{ query }}」的篇章。</p>
          <template v-else>
            <p class="xd-pf-count">共找到 {{ total }} 篇（展示前 {{ results.length }} 条）</p>
            <ul class="xd-pf-list">
              <li v-for="item in results" :key="item.url">
                <a class="xd-pf-item" :href="item.url.replace(/\.html$/, '')" @click="closeModal">
                  <strong class="xd-pf-item-title">{{ (item.meta?.title && item.meta.title !== '玄学原文') ? item.meta.title.replace(/\s*\|\s*玄学原文$/, '') : decodeURIComponent(item.url).replace(/^\/xuanxuedocs\//, '').replace(/\.html$/, '').replace(/\//g, ' · ') }}</strong>
                  <span class="xd-pf-item-excerpt" v-html="item.excerpt"></span>
                </a>
              </li>
            </ul>
          </template>
        </div>
      </div>
    </div>
  </Teleport>
</template>
