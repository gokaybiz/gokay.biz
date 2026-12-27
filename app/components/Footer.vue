<script setup lang="ts">
import { useState } from "#imports";
import { useProfile } from "~/composables/useProfile";
const profile = useProfile();
const year = useState("footer-year", () => new Date().getFullYear());
</script>

<template>
  <footer>
    <hr />
    <div class="base">
      <span class="legal">© {{ year }} {{ profile?.name ?? "" }} · <NuxtLink to="/about#reuse">Reuse with credit</NuxtLink></span>
      <span class="note">Thanks for stopping by! <svg class="mark mark-heart" viewBox="0 0 32 32" aria-hidden="true" focusable="false" xmlns="http://www.w3.org/2000/svg" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="M16.9 28.4Q1.5 18.3 2.6 11.4C3.9 2.9 12.6 3.9 16.3 11 22.1-2.2 32.1 5.3 29 13.9q-1 4.7-12.3 14.4" stroke-width="1.85"/><path d="M6.7 12.7q-.2-3.1 2.7-3.5M22.1 20.1l3.1-3.8" stroke-width="1.6"/></svg></span>
      <span class="end"><NuxtLink to="https://github.com/gokaybiz/gokay.biz" target="_blank" rel="noopener noreferrer">Site repo</NuxtLink><span aria-hidden="true">·</span><NuxtLink to="/contact">Contact</NuxtLink><span aria-hidden="true">·</span><a href="#top">Top ↑</a></span>
    </div>
  </footer>
</template>
