<script setup lang="ts">
import { computed, useRuntimeConfig } from "#imports";

const props = defineProps<{ href?: string }>();
defineOptions({ inheritAttrs: false });

const base = useRuntimeConfig().app.baseURL;
// The feed is a document, not a post with the slug "rss.xml".
const feedHref = computed(() => {
  const href = props.href ?? "";
  const [path = ""] = href.split(/[?#]/, 1);
  if (path === "/blog/rss.xml") return base + href.slice(1);
  if (path === `${base}blog/rss.xml` || /^(?:\.{1,2}\/)*(?:blog\/)?rss\.xml$/.test(path)) return href;
});
</script>

<template>
  <a v-if="feedHref" v-bind="$attrs" :href="feedHref"><slot /></a>
  <UtilLink v-else v-bind="$attrs" :href="href ?? ''"><slot /></UtilLink>
</template>
