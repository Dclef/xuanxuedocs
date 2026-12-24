<script setup lang="ts">
import DefaultTheme from 'vitepress/theme';
import { onContentUpdated, useRoute, withBase } from 'vitepress';
import { computed, nextTick, onMounted, ref, watch } from 'vue';
import PagefindSearch from './components/PagefindSearch.vue';
import { cleanChapterTitle, enhanceClassicalProse } from './lib/book-utils';

const { Layout } = DefaultTheme;
const route = useRoute();

interface ChapterNode {
  text: string;
  link?: string;
  items?: ChapterNode[];
}

interface BookData {
  cat: string;
  sub: string;
  title: string;
  dir: string;
  items: ChapterNode[];
}

interface FlatChapter {
  index: number;
  numLabel: string;
  text: string;
  link: string;
}

interface ChapterGroup {
  title?: string;
  items: FlatChapter[];
}

interface RecentItem {
  title: string;
  book: string;
  href: string;
}

type FontScale = 'sm' | 'md' | 'lg';

const RECENT_KEY = 'xx_docs_recent_v1';
const FONT_KEY = 'xx_docs_font_scale_v1';
const INDENT_KEY = 'xx_docs_indent_v1';
const SIDEBAR_KEY = 'xx_docs_sidebar_collapsed_v1';
const cache = new Map<string, BookData>();

const activeBook = ref<BookData | null>(null);
const drawerOpen = ref(false);
const drawerQuery = ref('');
const tocQuery = ref('');
const sideQuery = ref('');
const fontScale = ref<FontScale>('md');
const proseIndent = ref(true);
const sidebarCollapsed = ref(false);
const recentForBook = ref<RecentItem | null>(null);
const sideTocListEl = ref<HTMLElement | null>(null);

function currentRelPath(rawPath: string): string {
  const base = withBase('/');
  let p = decodeURIComponent(rawPath || '/');
  if (base !== '/' && p.startsWith(base)) {
    p = '/' + p.slice(base.length);
  }
  return p.replace(/\.html$/i, '');
}

const relPath = computed(() => currentRelPath(route.path));

const bookDir = computed(() => {
  const seg = relPath.value.split('/').filter(Boolean)[0];
  if (!seg || seg === 'index') return '';
  return seg;
});

function buildStructuredChapters(book: BookData): { flat: FlatChapter[]; groups: ChapterGroup[] } {
  const flat: FlatChapter[] = [];
  const groups: ChapterGroup[] = [];
  let loose: FlatChapter[] = [];

  const totalCount = (function countNodes(nodes: ChapterNode[]): number {
    let n = 0;
    for (const node of nodes) {
      if (node.link) n++;
      if (node.items) n += countNodes(node.items);
    }
    return n;
  })(book.items);

  const padLen = totalCount >= 100 ? 3 : 2;
  let idx = 0;

  const pushChapter = (rawText: string, link: string): FlatChapter => {
    idx += 1;
    const item: FlatChapter = {
      index: idx,
      numLabel: String(idx).padStart(padLen, '0'),
      text: cleanChapterTitle(rawText, book.title),
      link,
    };
    flat.push(item);
    return item;
  };

  for (const node of book.items) {
    if (node.items && node.items.length) {
      if (loose.length) {
        groups.push({ items: loose });
        loose = [];
      }
      const subItems: FlatChapter[] = [];
      for (const sub of node.items) {
        if (sub.link) {
          subItems.push(pushChapter(sub.text, sub.link));
        }
      }
      if (subItems.length) {
        groups.push({ title: cleanChapterTitle(node.text, book.title), items: subItems });
      }
    } else if (node.link) {
      loose.push(pushChapter(node.text, node.link));
    }
  }
  if (loose.length) {
    groups.push({ items: loose });
  }

  return { flat, groups };
}

const structuredBook = computed(() =>
  activeBook.value ? buildStructuredChapters(activeBook.value) : { flat: [], groups: [] },
);

const flatChapters = computed(() => structuredBook.value.flat);
const chapterGroups = computed(() => structuredBook.value.groups);

const currentIndex = computed(() => {
  const cur = relPath.value.replace(/\/$/, '');
  return flatChapters.value.findIndex((c) => c.link === cur);
});

const currentChapter = computed(() =>
  currentIndex.value >= 0 ? flatChapters.value[currentIndex.value] : null,
);

const isBookIndex = computed(() => Boolean(activeBook.value) && currentIndex.value === -1);
const showSideToc = computed(() => Boolean(activeBook.value) && !isBookIndex.value && !sidebarCollapsed.value);

const firstChapter = computed(() => (flatChapters.value.length > 0 ? flatChapters.value[0] : null));

const prevChapter = computed(() =>
  currentIndex.value > 0 ? flatChapters.value[currentIndex.value - 1] : null,
);

const nextChapter = computed(() =>
  currentIndex.value >= 0 && currentIndex.value < flatChapters.value.length - 1
    ? flatChapters.value[currentIndex.value + 1]
    : null,
);

function filterGroups(groups: ChapterGroup[], rawQuery: string): ChapterGroup[] {
  const q = rawQuery.trim().toLowerCase();
  if (!q) return groups;
  return groups
    .map((g) => ({
      title: g.title,
      items: g.items.filter(
        (c) => c.text.toLowerCase().includes(q) || c.numLabel.includes(q),
      ),
    }))
    .filter((g) => g.items.length > 0);
}

const filteredTocGroups = computed(() => filterGroups(chapterGroups.value, tocQuery.value));
const filteredSideGroups = computed(() => filterGroups(chapterGroups.value, sideQuery.value));
const filteredDrawerGroups = computed(() => filterGroups(chapterGroups.value, drawerQuery.value));

function applyFontScale(scale: FontScale) {
  fontScale.value = scale;
  if (typeof document !== 'undefined') {
    document.documentElement.dataset.xdFont = scale;
  }
  try {
    localStorage.setItem(FONT_KEY, scale);
  } catch {
    // ignore storage errors
  }
}

function applyProseIndent(enabled: boolean) {
  proseIndent.value = enabled;
  if (typeof document !== 'undefined') {
    document.documentElement.dataset.xdIndent = enabled ? 'on' : 'off';
  }
  try {
    localStorage.setItem(INDENT_KEY, enabled ? 'on' : 'off');
  } catch {
    // ignore storage errors
  }
}

function toggleSidebar() {
  sidebarCollapsed.value = !sidebarCollapsed.value;
  try {
    localStorage.setItem(SIDEBAR_KEY, sidebarCollapsed.value ? '1' : '0');
  } catch {
    // ignore storage errors
  }
  if (!sidebarCollapsed.value) {
    scrollActiveSideItemIntoView();
  }
}

function refreshRecentForBook(book: BookData | null) {
  if (typeof window === 'undefined' || !book) {
    recentForBook.value = null;
    return;
  }
  try {
    const raw = localStorage.getItem(RECENT_KEY);
    if (!raw) {
      recentForBook.value = null;
      return;
    }
    const list = JSON.parse(raw) as RecentItem[];
    recentForBook.value = list.find((i) => i.book === book.title) || null;
  } catch {
    recentForBook.value = null;
  }
}

function saveRecent(book: BookData) {
  if (typeof window === 'undefined') return;
  const cur = flatChapters.value[currentIndex.value];
  if (!cur) return;
  try {
    const raw = localStorage.getItem(RECENT_KEY);
    const prev = raw ? (JSON.parse(raw) as RecentItem[]) : [];
    const href = withBase(cur.link);
    const next = [
      { title: cur.text, book: book.title, href },
      ...prev.filter((i) => i.href !== href),
    ].slice(0, 6);
    localStorage.setItem(RECENT_KEY, JSON.stringify(next));
    recentForBook.value = next[0];
  } catch {
    // ignore storage errors
  }
}

function scrollActiveSideItemIntoView() {
  if (typeof window === 'undefined') return;
  nextTick(() => {
    const container = sideTocListEl.value;
    if (!container) return;
    const active = container.querySelector<HTMLElement>('.is-current');
    if (!active) return;
    const targetTop = active.offsetTop - container.clientHeight / 2 + active.clientHeight / 2;
    container.scrollTop = Math.max(0, targetTop);
  });
}

function runProseEnhancer() {
  if (typeof document === 'undefined') return;
  if (!activeBook.value || isBookIndex.value) return;
  nextTick(() => {
    const docEl = document.querySelector<HTMLElement>('.vp-doc');
    if (docEl && activeBook.value) {
      enhanceClassicalProse(
        docEl,
        activeBook.value.title,
        currentChapter.value?.text || '',
      );
    }
  });
}

async function loadBook(dir: string) {
  drawerOpen.value = false;
  drawerQuery.value = '';
  tocQuery.value = '';
  sideQuery.value = '';
  if (!dir || typeof window === 'undefined') {
    activeBook.value = null;
    recentForBook.value = null;
    return;
  }
  if (cache.has(dir)) {
    activeBook.value = cache.get(dir)!;
    refreshRecentForBook(activeBook.value);
    saveRecent(activeBook.value);
    runProseEnhancer();
    scrollActiveSideItemIntoView();
    return;
  }
  try {
    const res = await fetch(withBase(`/books/${encodeURIComponent(dir)}.json`));
    if (!res.ok) {
      activeBook.value = null;
      return;
    }
    const data = (await res.json()) as BookData;
    cache.set(dir, data);
    if (bookDir.value === dir) {
      activeBook.value = data;
      refreshRecentForBook(data);
      saveRecent(data);
      runProseEnhancer();
      scrollActiveSideItemIntoView();
    }
  } catch {
    activeBook.value = null;
  }
}

onMounted(() => {
  try {
    const savedFont = localStorage.getItem(FONT_KEY) as FontScale | null;
    if (savedFont === 'sm' || savedFont === 'md' || savedFont === 'lg') {
      applyFontScale(savedFont);
    }
    const savedIndent = localStorage.getItem(INDENT_KEY);
    applyProseIndent(savedIndent !== 'off');

    const savedSidebar = localStorage.getItem(SIDEBAR_KEY);
    sidebarCollapsed.value = savedSidebar === '1';
  } catch {
    applyProseIndent(true);
  }
  runProseEnhancer();
  scrollActiveSideItemIntoView();
});

onContentUpdated(() => {
  runProseEnhancer();
  scrollActiveSideItemIntoView();
});

watch(
  bookDir,
  (dir) => {
    loadBook(dir);
  },
  { immediate: true },
);

watch(currentIndex, () => {
  if (activeBook.value) {
    saveRecent(activeBook.value);
    runProseEnhancer();
    scrollActiveSideItemIntoView();
  }
});
</script>

<template>
  <Layout
    :class="{
      'xd-is-book-index': isBookIndex,
      'xd-has-toc': isBookIndex && Boolean(activeBook),
      'xd-has-side-toc': showSideToc,
    }"
  >
    <template #nav-bar-content-before>
      <PagefindSearch />
    </template>

    <!-- Persistent Collapsible Desktop Left Book TOC Sidebar -->
    <template #doc-top>
      <aside
        v-if="showSideToc && activeBook"
        class="xd-side-toc"
        aria-label="本书目录栏"
      >
        <div class="xd-side-toc-head">
          <div class="xd-side-toc-title-wrap">
            <a class="xd-side-toc-book" :href="withBase(`/${activeBook.dir}/`)">
              《{{ activeBook.title }}》
            </a>
            <span class="xd-side-toc-meta">
              {{ activeBook.cat }}部 · 共 {{ flatChapters.length }} 篇
            </span>
          </div>
          <button
            type="button"
            class="xd-side-collapse-btn"
            title="收起左侧目录栏"
            aria-label="收起左侧目录栏"
            @click="toggleSidebar"
          >
            ‹
          </button>
        </div>

        <div v-if="flatChapters.length > 12" class="xd-side-toc-filter">
          <input
            v-model="sideQuery"
            type="search"
            placeholder="筛选本书章节…"
            aria-label="筛选本书章节"
          />
        </div>

        <nav ref="sideTocListEl" class="xd-side-toc-list">
          <template v-for="(group, gi) in filteredSideGroups" :key="gi">
            <div v-if="group.title" class="xd-side-toc-group">{{ group.title }}</div>
            <ul>
              <li v-for="ch in group.items" :key="ch.link">
                <a
                  :href="withBase(ch.link)"
                  :class="{ 'is-current': relPath === ch.link }"
                  :title="ch.text"
                >
                  <span class="xd-side-num">{{ ch.numLabel }}</span>
                  <span class="xd-side-text">{{ ch.text }}</span>
                </a>
              </li>
            </ul>
          </template>
          <p v-if="filteredSideGroups.length === 0" class="xd-side-empty">
            未找到匹配章节
          </p>
        </nav>
      </aside>
    </template>

    <template #doc-before>
      <template v-if="activeBook">
        <div class="xd-book-bar">
          <div class="xd-book-crumb">
            <a class="xd-back-pill" :href="withBase('/')">‹ 六部书目</a>
            <span class="xd-sep">/</span>
            <a :href="withBase(`/#cat-${activeBook.cat}`)">{{ activeBook.cat }}部</a>
            <span class="xd-sep">/</span>
            <a :href="withBase(`/${activeBook.dir}/`)">{{ activeBook.title }}</a>
            <span v-if="currentIndex >= 0" class="xd-progress">
              第 {{ currentIndex + 1 }} / {{ flatChapters.length }} 篇
            </span>
          </div>

          <div class="xd-book-actions">
            <template v-if="!isBookIndex">
              <div class="xd-font-group" role="group" aria-label="字号调节">
                <button
                  type="button"
                  class="xd-font-btn"
                  :class="{ 'is-active': fontScale === 'sm' }"
                  title="小号字体"
                  @click="applyFontScale('sm')"
                >
                  小
                </button>
                <button
                  type="button"
                  class="xd-font-btn"
                  :class="{ 'is-active': fontScale === 'md' }"
                  title="标准字体"
                  @click="applyFontScale('md')"
                >
                  中
                </button>
                <button
                  type="button"
                  class="xd-font-btn"
                  :class="{ 'is-active': fontScale === 'lg' }"
                  title="大号字体"
                  @click="applyFontScale('lg')"
                >
                  大
                </button>
              </div>

              <button
                type="button"
                class="xd-chip-btn xd-indent-btn"
                :class="{ 'is-open': proseIndent }"
                title="切换正文段落首行缩进"
                @click="applyProseIndent(!proseIndent)"
              >
                缩进
              </button>

              <!-- Desktop sidebar toggle -->
              <button
                type="button"
                class="xd-chip-btn xd-desktop-toc-btn"
                :class="{ 'is-open': !sidebarCollapsed }"
                @click="toggleSidebar"
              >
                {{ sidebarCollapsed ? '展开目录栏' : '收起目录栏' }}
              </button>

              <!-- Mobile / tablet drawer toggle -->
              <button
                type="button"
                class="xd-chip-btn xd-mobile-toc-btn"
                :class="{ 'is-open': drawerOpen }"
                @click="drawerOpen = !drawerOpen"
              >
                {{ drawerOpen ? '收起章节' : `目录 (${flatChapters.length})` }}
              </button>
            </template>
          </div>
        </div>

        <!-- Mobile / Tablet Chapter Drawer -->
        <nav v-if="drawerOpen && !isBookIndex" class="xd-chapter-drawer" aria-label="本书章节">
          <div v-if="flatChapters.length > 12" class="xd-drawer-filter">
            <input
              v-model="drawerQuery"
              type="search"
              placeholder="筛选本书章节…"
              aria-label="筛选本书章节"
            />
          </div>
          <template v-for="(group, gi) in filteredDrawerGroups" :key="gi">
            <div v-if="group.title" class="xd-chapter-group-title">{{ group.title }}</div>
            <ul class="xd-chapter-list">
              <li v-for="ch in group.items" :key="ch.link">
                <a
                  :href="withBase(ch.link)"
                  :class="{ 'is-current': relPath === ch.link }"
                  @click="drawerOpen = false"
                >
                  <span class="xd-drawer-num">{{ ch.numLabel }}</span>
                  {{ ch.text }}
                </a>
              </li>
            </ul>
          </template>
        </nav>

        <!-- Classical Chapter or Book-Directory Masthead -->
        <header class="xd-doc-masthead">
          <div class="xd-doc-kicker">
            <span class="xd-doc-cat">{{ activeBook.cat }}部 · {{ activeBook.sub }}</span>
            <span v-if="currentChapter" class="xd-doc-book-tag">《{{ activeBook.title }}》</span>
          </div>
          <h1 class="xd-doc-heading">
            {{ currentChapter ? currentChapter.text : `《${activeBook.title}》` }}
          </h1>
          <p v-if="isBookIndex" class="xd-doc-meta">
            全书共收录 {{ flatChapters.length }} 篇原典
          </p>
          <div class="xd-cat-rule is-compact" aria-hidden="true">
            <span class="xd-diamond-solid"></span>
          </div>
        </header>

        <!-- Structured Clean Book Directory View (replaces raw 000/002 markdown list) -->
        <section v-if="isBookIndex" class="xd-toc-page" aria-label="全书目录">
          <div class="xd-toc-toolbar">
            <div class="xd-toc-actions">
              <a v-if="firstChapter" class="xd-btn is-primary" :href="withBase(firstChapter.link)">
                开始阅读 · 第一篇
              </a>
              <a v-if="recentForBook" class="xd-btn is-navy" :href="recentForBook.href">
                继续阅读：{{ recentForBook.title }}
              </a>
            </div>
            <div v-if="flatChapters.length > 12" class="xd-toc-filter">
              <input
                v-model="tocQuery"
                type="search"
                :placeholder="`在 ${flatChapters.length} 篇目录中筛选…`"
                aria-label="筛选全书目录"
              />
            </div>
          </div>

          <div v-for="(group, gi) in filteredTocGroups" :key="gi" class="xd-toc-group">
            <h2 v-if="group.title" class="xd-toc-group-title">
              <span class="xd-sub-dot" aria-hidden="true"></span>
              {{ group.title }}
              <small>{{ group.items.length }} 篇</small>
            </h2>
            <ol class="xd-toc-grid">
              <li v-for="ch in group.items" :key="ch.link">
                <a class="xd-toc-item" :href="withBase(ch.link)">
                  <span class="xd-toc-num">{{ ch.numLabel }}</span>
                  <span class="xd-toc-name">{{ ch.text }}</span>
                  <span class="xd-toc-arrow" aria-hidden="true">›</span>
                </a>
              </li>
            </ol>
          </div>

          <p v-if="filteredTocGroups.length === 0" class="xd-toc-empty">
            目录中未找到包含「{{ tocQuery }}」的篇章
          </p>
        </section>
      </template>
    </template>

    <template #doc-footer-before>
      <div v-if="activeBook && !isBookIndex" class="xd-chapter-end" aria-hidden="true">
        <span>— 本篇终 —</span>
      </div>
      <nav v-if="activeBook && !isBookIndex && (prevChapter || nextChapter)" class="xd-prev-next" aria-label="上下篇导航">
        <a v-if="prevChapter" class="xd-pn-link" :href="withBase(prevChapter.link)">
          <span class="xd-pn-label">‹ 上一篇</span>
          <span class="xd-pn-title">{{ prevChapter.text }}</span>
        </a>
        <a v-else class="xd-pn-link is-dir" :href="withBase(`/${activeBook.dir}/`)">
          <span class="xd-pn-label">本书总目</span>
          <span class="xd-pn-title">返回《{{ activeBook.title }}》目录</span>
        </a>

        <a
          v-if="nextChapter"
          class="xd-pn-link is-next"
          :href="withBase(nextChapter.link)"
        >
          <span class="xd-pn-label">下一篇 ›</span>
          <span class="xd-pn-title">{{ nextChapter.text }}</span>
        </a>
        <a v-else class="xd-pn-link is-next is-dir" :href="withBase(`/${activeBook.dir}/`)">
          <span class="xd-pn-label">全书阅毕</span>
          <span class="xd-pn-title">返回《{{ activeBook.title }}》目录</span>
        </a>
      </nav>
    </template>
  </Layout>
</template>
