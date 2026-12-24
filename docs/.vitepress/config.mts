import { defineConfig } from 'vitepress';
import catalog from './catalog.json' with { type: 'json' };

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

const typedCatalog = catalog as Category[];
const bookTitleMap = new Map<string, string>();
for (const c of typedCatalog) {
  for (const s of c.subs) {
    for (const b of s.books) {
      bookTitleMap.set(b.dir, b.title);
    }
  }
}

const rawBase = (process.env.DOCS_BASE || '/xuanxuedocs/').trim();
const siteBase = `${rawBase.startsWith('/') ? '' : '/'}${rawBase}${rawBase.endsWith('/') ? '' : '/'}`;

export default defineConfig({
  lang: 'zh-CN',
  title: '玄学原文',
  description: '汇聚山、医、命、相、卜、经 160 部传统古籍原文，宣纸墨韵排版与纯前端检索',
  base: siteBase,
  cleanUrls: true,
  metaChunk: true,
  ignoreDeadLinks: true,
  router: {
    prefetchLinks: false,
  },
  transformPageData(pageData) {
    const rel = pageData.relativePath;
    if (rel === 'index.md') return;
    const parts = rel.replace(/\.md$/i, '').split('/');
    const dir = parts[0];
    const bookTitle = bookTitleMap.get(dir) ?? dir;
    const last = parts[parts.length - 1];
    if (parts.length === 2 && last === 'index') {
      pageData.title = `${bookTitle} · 目录`;
    } else if (last === 'index' && parts.length > 2) {
      pageData.title = `${bookTitle} · ${parts.slice(1, -1).join(' / ')}`;
    } else {
      const chap = last.replace(/^\d{3}(?=\D)/, '').trim() || last;
      pageData.title = `${bookTitle} · ${chap}`;
    }
  },
  head: [
    ['link', { rel: 'icon', href: `${siteBase}assets/images/favicon.png` }],
    ['link', { rel: 'preconnect', href: 'https://fonts.googleapis.com' }],
    ['link', { rel: 'preconnect', href: 'https://fonts.gstatic.com', crossorigin: '' }],
    [
      'link',
      {
        rel: 'stylesheet',
        href: 'https://fonts.googleapis.com/css2?family=Noto+Sans+SC:wght@400;500;600;700&family=Noto+Serif+SC:wght@500;600;700&display=swap',
      },
    ],
    [
      'script',
      {},
      `(() => {
  const k = 'vitepress-theme-appearance';
  if (!localStorage.getItem(k)) {
    localStorage.setItem(k, 'light');
  }
})();`,
    ],
  ],
  appearance: true,
  themeConfig: {
    logo: '/assets/images/bagua.svg',
    siteTitle: '玄学原文',
    nav: [
      { text: '书目', link: '/' },
      {
        text: '六部分类',
        items: typedCatalog.map((c) => ({
          text: `${c.name}部（${c.subs.reduce((n, s) => n + s.books.length, 0)}）`,
          link: `/#cat-${c.name}`,
        })),
      },
      { text: '玄学指南', link: 'https://xuanxue.dclef.com/', target: '_self', noIcon: true },
      { text: '在线排盘', link: 'https://xuanxue.dclef.com/paiban', target: '_self', noIcon: true },
    ],
    sidebar: false,
    socialLinks: [{ icon: 'github', link: 'https://github.com/Dclef/xuanxuedocs' }],
    editLink: {
      pattern: 'https://github.com/Dclef/xuanxuedocs/edit/main/docs/:path',
      text: '在 GitHub 上校对本页',
    },
    outline: { level: [2, 3], label: '本页目录' },
    docFooter: { prev: '上一篇', next: '下一篇' },
    darkModeSwitchLabel: '外观主题',
    lightModeSwitchTitle: '切换到宣纸浅色',
    darkModeSwitchTitle: '切换到墨黑暗色',
    sidebarMenuLabel: '目录',
    returnToTopLabel: '返回顶部',
    notFound: {
      title: '页面未找到',
      quote: '当前典籍地址不存在或已调整，请返回六部书目重新检索。',
      linkLabel: '返回书目',
      linkText: '返回书目',
    },
    footer: {
      message: '汇聚山、医、命、相、卜、经古籍典藏 · 内容仅供传统文化学习研究参考',
      copyright: 'MIT Licensed · Dclef',
    },
  },
  vite: {
    build: {
      chunkSizeWarningLimit: 2000,
    },
  },
  markdown: {
    container: {
      tipLabel: '提示',
      warningLabel: '注意',
      dangerLabel: '警示',
      infoLabel: '说明',
      detailsLabel: '展开详情',
    },
  },
});
