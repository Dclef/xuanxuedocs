<script setup lang="ts">
import DefaultTheme from 'vitepress/theme';
import { useRoute, withBase } from 'vitepress';
import { computed, onMounted, ref, watch } from 'vue';
import PagefindSearch from './components/PagefindSearch.vue';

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
  text: string;
  link: string;
}

type FontScale = 'sm' | 'md' | 'lg';

const RECENT_KEY = 'xx_docs_recent_v1';
const FONT_KEY = 'xx_docs_font_scale_v1';
const cache = new Map<string, BookData>();

const activeBook = ref<BookData | null>(null);
const drawerOpen = ref(false);
const drawerQuery = ref('');
const fontScale = ref<FontScale>('md');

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

function flattenChapters(nodes: ChapterNode[]): FlatChapter[] {
  const out: FlatChapter[] = [];
  for (const n of nodes) {
    if (n.link) out.push({ text: n.text, link: n.link });
    if (n.items) out.push(...flattenChapters(n.items));
  }
  return out;
}

const flatChapters = computed(() =>
  activeBook.value ? flattenChapters(activeBook.value.items) : [],
);

const currentIndex = computed(() => {
  const cur = relPath.value.replace(/\/$/, '');
  return flatChapters.value.findIndex((c) => c.link === cur);
});

const currentChapter = computed(() =>
  currentIndex.value >= 0 ? flatChapters.value[currentIndex.value] : null,
);

const isBookIndex = computed(() => Boolean(activeBook.value) && currentIndex.value === -1);

const prevChapter = computed(() =>
  currentIndex.value > 0 ? flatChapters.value[currentIndex.value - 1] : null,
);

const nextChapter = computed(() =>
  currentIndex.value >= 0 && currentIndex.value < flatChapters.value.length - 1
    ? flatChapters.value[currentIndex.value + 1]
    : null,
);

const filteredDrawerItems = computed(() => {
  if (!activeBook.value) return [];
  const q = drawerQuery.value.trim().toLowerCase();
  if (!q) return activeBook.value.items;
  return activeBook.value.items
    .map((node) => {
      if (node.items && node.items.length) {
        const sub = node.items.filter((c) => c.text.toLowerCase().includes(q));
        return sub.length ? { ...node, items: sub } : null;
      }
      return node.text.toLowerCase().includes(q) ? node : null;
    })
    .filter((n): n is ChapterNode => n !== null);
});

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

function saveRecent(book: BookData) {
  if (typeof window === 'undefined') return;
  const cur = flatChapters.value[currentIndex.value];
  if (!cur) return;
  try {
    const raw = localStorage.getItem(RECENT_KEY);
    const prev = raw ? (JSON.parse(raw) as Array<{ title: string; book: string; href: string }>) : [];
    const href = withBase(cur.link);
    const next = [
      { title: cur.text, book: book.title, href },
      ...prev.filter((i) => i.href !== href),
    ].slice(0, 6);
    localStorage.setItem(RECENT_KEY, JSON.stringify(next));
  } catch {
    // ignore storage errors
  }
}

async function loadBook(dir: string) {
  drawerOpen.value = false;
  drawerQuery.value = '';
  if (!dir || typeof window === 'undefined') {
    activeBook.value = null;
    return;
  }
  if (cache.has(dir)) {
    activeBook.value = cache.get(dir)!;
    saveRecent(activeBook.value);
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
      saveRecent(data);
    }
  } catch {
    activeBook.value = null;
  }
}

onMounted(() => {
  try {
    const saved = localStorage.getItem(FONT_KEY) as FontScale | null;
    if (saved === 'sm' || saved === 'md' || saved === 'lg') {
      applyFontScale(saved);
    }
  } catch {
    // ignore
  }
});

watch(
  bookDir,
  (dir) => {
    loadBook(dir);
  },
  { immediate: true },
);

watch(currentIndex, () => {
  if (activeBook.value) saveRecent(activeBook.value);
});
</script>

<template>
  <Layout :class="{ 'xd-is-book-index': isBookIndex }">
    <template #nav-bar-content-before>
      <PagefindSearch />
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
              class="xd-chip-btn"
              :class="{ 'is-open': drawerOpen }"
              @click="drawerOpen = !drawerOpen"
            >
              {{ drawerOpen ? '收起章节' : `目录 (${flatChapters.length})` }}
            </button>
          </div>
        </div>

        <nav v-if="drawerOpen" class="xd-chapter-drawer" aria-label="本书章节">
          <div v-if="flatChapters.length > 16" class="xd-drawer-filter">
            <input
              v-model="drawerQuery"
              type="search"
              placeholder="筛选本书章节..."
              aria-label="筛选本书章节"
            />
          </div>
          <template v-for="(node, idx) in filteredDrawerItems" :key="idx">
            <template v-if="node.items && node.items.length">
              <div class="xd-chapter-group-title">{{ node.text }}</div>
              <ul class="xd-chapter-list">
                <li v-for="sub in node.items" :key="sub.link || sub.text">
                  <a
                    v-if="sub.link"
                    :href="withBase(sub.link)"
                    :class="{ 'is-current': relPath === sub.link }"
                    @click="drawerOpen = false"
                  >
                    {{ sub.text }}
                  </a>
                </li>
              </ul>
            </template>
          </template>
          <ul
            v-if="filteredDrawerItems.some((n) => n.link)"
            class="xd-chapter-list"
          >
            <li v-for="node in filteredDrawerItems.filter((n) => n.link)" :key="node.link">
              <a
                :href="withBase(node.link!)"
                :class="{ 'is-current': relPath === node.link }"
                @click="drawerOpen = false"
              >
                {{ node.text }}
              </a>
            </li>
          </ul>
        </nav>

        <!-- Classical Chapter or Book-Directory Masthead -->
        <header class="xd-doc-masthead">
          <div class="xd-doc-kicker">
            <span class="xd-doc-cat">{{ activeBook.cat }}部 · {{ activeBook.sub }}</span>
            <span v-if="currentChapter" class="xd-doc-book-tag">《{{ activeBook.title }}》</span>
          </div>
          <h1 class="xd-doc-heading">
            {{ currentChapter ? currentChapter.text : `《${activeBook.title}》目录` }}
          </h1>
          <p v-if="isBookIndex" class="xd-doc-meta">
            全书共收录 {{ flatChapters.length }} 篇，点击下方篇目即可阅读
          </p>
          <div class="xd-cat-rule is-compact" aria-hidden="true">
            <span class="xd-diamond-solid"></span>
          </div>
        </header>
      </template>
    </template>

    <template #doc-footer-before>
      <nav v-if="activeBook && (prevChapter || nextChapter)" class="xd-prev-next" aria-label="上下篇导航">
        <a v-if="prevChapter" class="xd-pn-link" :href="withBase(prevChapter.link)">
          <span class="xd-pn-label">‹ 上一篇</span>
          <span class="xd-pn-title">{{ prevChapter.text }}</span>
        </a>
        <a
          v-if="nextChapter"
          class="xd-pn-link is-next"
          :href="withBase(nextChapter.link)"
        >
          <span class="xd-pn-label">下一篇 ›</span>
          <span class="xd-pn-title">{{ nextChapter.text }}</span>
        </a>
      </nav>
    </template>
  </Layout>
</template>
