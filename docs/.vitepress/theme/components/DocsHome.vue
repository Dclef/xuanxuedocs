<script setup lang="ts">
import { withBase } from 'vitepress';
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import catalogData from '../../catalog.json';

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

const RECENT_KEY = 'xx_docs_recent_v1';
const categories = catalogData as Category[];

const query = ref('');
const activeCat = ref<string>('全部');
const recent = ref<RecentItem[]>([]);
const searchEl = ref<HTMLInputElement | null>(null);

const totalBooks = computed(() =>
  categories.reduce((acc, c) => acc + c.subs.reduce((n, s) => n + s.books.length, 0), 0),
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
});
</script>

<template>
  <main class="xd-home">
    <section class="xd-hero">
      <div class="xd-hero-top">
        <div class="xd-hero-brand">
          <img class="xd-hero-emblem" :src="withBase('/assets/images/bagua.svg')" alt="八卦徽标" />
          <div>
            <div class="xd-title-row">
              <h1 class="xd-title">玄学原文</h1>
              <span class="xd-seal">典藏 {{ totalBooks }} 部</span>
            </div>
            <p class="xd-sub">山、医、命、相、卜、经六部传统古籍原文，宣纸墨韵排版，支持章节目录与快速筛选。</p>
          </div>
        </div>
        <div class="xd-hero-actions">
          <a class="xd-btn is-primary" href="https://xuanxue.dclef.com/paiban">在线排盘</a>
          <a class="xd-btn" href="https://xuanxue.dclef.com">玄学指南</a>
        </div>
      </div>

      <div class="xd-toolbar">
        <nav class="xd-cat-nav" aria-label="部类筛选">
          <button
            type="button"
            class="xd-cat-chip"
            :class="{ 'is-active': activeCat === '全部' }"
            @click="activeCat = '全部'"
          >
            <b>全部</b><span>{{ totalBooks }}</span>
          </button>
          <button
            v-for="cat in categories"
            :key="cat.name"
            type="button"
            class="xd-cat-chip"
            :class="{ 'is-active': activeCat === cat.name }"
            @click="activeCat = cat.name"
          >
            <b>{{ cat.name }}</b><span>{{ cat.subs.reduce((n, s) => n + s.books.length, 0) }}</span>
          </button>
        </nav>

        <input
          ref="searchEl"
          v-model="query"
          class="xd-search-input"
          type="search"
          placeholder="筛选书名（按 / 快速聚焦）"
          aria-label="筛选书名"
        />
      </div>
    </section>

    <div v-if="recent.length > 0 && !query" class="xd-recent">
      <span>最近阅读：</span>
      <a v-for="item in recent" :key="item.href" :href="item.href">
        {{ item.book }} · {{ item.title }}
      </a>
    </div>

    <p v-if="query || activeCat !== '全部'" class="xd-filter-status" aria-live="polite">
      共筛选出 {{ matchedCount }} 部典籍
    </p>

    <section
      v-for="cat in filteredCategories"
      :id="`cat-${cat.name}`"
      :key="cat.name"
      class="xd-cat-section"
    >
      <div class="xd-cat-head">
        <h2>{{ cat.name }}部</h2>
        <span>{{ cat.count }} 部</span>
      </div>

      <template v-for="sub in cat.subs" :key="sub.name">
        <h3 v-if="cat.subs.length > 1 || sub.name !== cat.name" class="xd-sub-title">
          {{ sub.name }}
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

    <p v-if="filteredCategories.length === 0" class="xd-filter-status">
      未找到匹配「{{ query }}」的典籍，请更换关键词重试。
    </p>
  </main>
</template>
