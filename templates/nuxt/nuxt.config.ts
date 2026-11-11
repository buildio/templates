export default defineNuxtConfig({
  compatibilityDate: '2026-11-11',
  devtools: { enabled: false },
  css: ['~/assets/theme.css', '~/assets/task-board.css'],
  app: {
    head: {
      title: 'Nuxt task board | Build examples',
      htmlAttrs: { lang: 'en' },
      meta: [{ name: 'description', content: 'An independent Nuxt task board template for Build.io.' }],
    },
  },
  nitro: { prerender: { routes: ['/', '/about'] } },
})
