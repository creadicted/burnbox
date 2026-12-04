import { defineConfig } from 'vitepress'

// GitHub Pages serves the project at /<repo>/. Override with DOCS_BASE for other hosts.
export default defineConfig({
  title: 'Burnbox',
  description: 'Web control for an Ortur R2 (GRBL) laser',
  base: process.env.DOCS_BASE ?? '/burnbox/',
  cleanUrls: true,
  appearance: 'dark',
  themeConfig: {
    nav: [{ text: 'Install', link: '/install' }, { text: 'Guide', link: '/getting-started' }, { text: 'GitHub', link: 'https://github.com/creadicted/burnbox' }],
    sidebar: [
      { text: 'Start', items: [
        { text: 'Install', link: '/install' },
        { text: 'Getting started', link: '/getting-started' },
        { text: 'Safety', link: '/safety' },
      ] },
      { text: 'Making a burn', items: [
        { text: '1 Place', link: '/place' },
        { text: '2 Frame', link: '/frame' },
        { text: '3 Burn', link: '/burn' },
      ] },
      { text: 'Setup', items: [
        { text: 'Machine', link: '/machine' },
        { text: 'Camera calibration', link: '/calibration' },
        { text: 'Materials', link: '/materials' },
        { text: 'Settings guide and test grid', link: '/settings-guide' },
      ] },
    ],
    search: { provider: 'local' },
    outline: [2, 3],
  },
})
