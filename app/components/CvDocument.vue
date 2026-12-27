<script setup lang="ts">
import type { PagesCollectionItem } from "@nuxt/content";
import { computed, useRuntimeConfig } from "#imports";

type CvData = NonNullable<PagesCollectionItem["cv"]>;

defineProps<{ cv: CvData }>();

const config = useRuntimeConfig();
const location = computed(() => String(config.public.location || "Stockholm, Sweden").split("<")[0]?.trim() || "Stockholm, Sweden");
</script>

<template>
  <div class="cv-document">
    <header class="cv-heading">
      <div>
        <h1>{{ cv.name }}</h1>
        <p class="cv-role">{{ cv.role }} <span class="cv-city">· <span>{{ location }}</span></span></p>
      </div>
      <a class="cv-pdf" :href="cv.pdf.href" :download="cv.pdf.download">{{ cv.pdf.label }}</a>
    </header>
    <nav class="cv-links" aria-label="Résumé contact links">
      <a v-for="link in cv.links" :key="link.url" :href="link.url">{{ link.label }}</a>
    </nav>
    <div class="cv-summary"><slot /></div>
    <section class="cv-section">
      <h2>{{ cv.sections.work }}</h2>
      <template v-for="group in cv.workGroups" :key="group.title">
        <h3>{{ group.title }}</h3>
        <p v-for="entry in group.entries" :key="entry.title">
          <a v-if="entry.url" :href="entry.url">{{ entry.title }}</a>
          <strong v-else>{{ entry.title }}</strong> — {{ entry.description }}
        </p>
      </template>
    </section>
    <section class="cv-section">
      <h2>{{ cv.sections.tools }}</h2>
      <p>{{ cv.tools.join(", ") }}</p>
    </section>
    <section class="cv-section">
      <h2>{{ cv.sections.education }}</h2>
      <p><strong>{{ cv.education.institution }}</strong>, {{ cv.education.location }}<br>{{ cv.education.program }}</p>
    </section>
  </div>
</template>
