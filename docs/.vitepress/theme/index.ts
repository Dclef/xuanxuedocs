import DefaultTheme from 'vitepress/theme';
import type { Theme } from 'vitepress';
import Layout from './Layout.vue';
import DocsHome from './components/DocsHome.vue';
import './styles/vars.css';

export default {
  extends: DefaultTheme,
  Layout,
  enhanceApp({ app }) {
    app.component('DocsHome', DocsHome);
  },
} satisfies Theme;
