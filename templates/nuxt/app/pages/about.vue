<template>
  <main class="app-shell nuxt-example">
    <header class="app-header"><div><p class="framework-label"><span class="framework-swatch" aria-hidden="true" />Nuxt / static generation</p><h1>About this example</h1><p class="muted">Nuxt pre-renders each page at build time, then Vue hydrates the task board in your browser.</p></div></header>
    <p class="footer-note">Tasks live in browser memory. Reloading or leaving the board restores the sample tasks. No database or task API is required.</p>
    <NuxtLink to="/">Back to task board</NuxtLink>
  </main>
</template>
