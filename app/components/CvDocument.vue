<script setup lang="ts">
import type { PagesCollectionItem } from "@nuxt/content";
import { computed, useAsyncData, useRuntimeConfig } from "#imports";
import { useContentData } from "~/composables/useContentData";
import { projectSlug } from "~/lib/content/project-slug";
import { useProfile } from "~/composables/useProfile";

type CvData = NonNullable<PagesCollectionItem["cv"]>;

const props = defineProps<{ cv: CvData }>();
const profile = useProfile();
const { projects: readProjects } = useContentData();
const { data: projects, error: projectError } = await useAsyncData("cv-projects", (_nuxtApp, { signal }) => readProjects(signal));
const workGroups = computed(() => projectError.value || !projects.value ? [] : (props.cv.projectGroups ?? []).map((group) => ({
  title: group.title,
  entries: [
    ...(group.projectIds ?? []).map((slug) => {
      const project = projects.value?.find((item) => projectSlug(item.id) === slug);
      if (!project) throw new Error(`Résumé references missing project slug: ${slug}`);
      const github = project.links?.find((link) => link.type === "github")?.url;
      return { title: project.title, url: github, description: project.description };
    }),
    ...(group.entries ?? []).map((entry) => ({ ...entry, url: undefined })),
  ],
})));

const config = useRuntimeConfig();
const location = computed(() => String(config.public.location || "Stockholm, Sweden").split("<")[0]?.trim() || "Stockholm, Sweden");
</script>

<template>
  <div class="cv-document">
    <header class="cv-heading">
      <h1>{{ profile?.name ?? "Résumé" }}</h1>
      <p class="cv-role">{{ profile?.role ?? "" }} <span class="cv-city">· <span>{{ location }}</span></span></p>
    </header>
    <nav class="cv-links" aria-label="Résumé contact">
      <NuxtLink to="/contact">{{ cv.contactLabel }}</NuxtLink>
    </nav>
    <p v-if="projectError" role="alert">Selected work is temporarily unavailable.</p>
    <div class="cv-summary"><slot /></div>
    <section class="cv-section">
      <h2>{{ cv.sections.work }}</h2>
      <template v-for="group in workGroups" :key="group.title">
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
