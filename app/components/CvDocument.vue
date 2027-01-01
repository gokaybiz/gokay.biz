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
const { data: projects, error: projectError } = await useAsyncData(
  "cv-projects",
  (_nuxtApp, { signal }) => readProjects(signal),
);

const selectedProjects = (slugs: string[] = []) => {
  const directory = projects.value;
  if (projectError.value || !directory) return [];
  return slugs.map((slug) => {
    const project = directory.find((item) => projectSlug(item.id) === slug);
    if (!project) throw new Error(`Résumé references missing project slug: ${slug}`);
    return {
      title: project.title,
      url: project.links.find((link) => link.type === "github")?.url,
      description: project.cvSummary ?? project.description,
      paper: project.links.find((link) => link.type === "paper"),
    };
  });
};

const experience = computed(() => props.cv.experience.map((entry) => {
  const research = selectedProjects(entry.researchIds);
  const papers = research.flatMap(({ title, paper }) => paper ? [{ title, ...paper }] : []);
  return { ...entry, research, papers };
}));
const workGroups = computed(() => props.cv.projectGroups.map((group) => ({
  ...group,
  projects: selectedProjects(group.projectIds),
})));

const config = useRuntimeConfig();
const location = computed(() =>
  String(config.public.location || "Stockholm, Sweden").split("<")[0]?.trim() || "Stockholm, Sweden",
);
const linkLabel = (url: string) => url.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "");
</script>

<template>
  <div class="cv-document">
    <header class="cv-heading">
      <h1>{{ profile?.name ?? "Résumé" }}</h1>
      <p class="cv-role">
        {{ profile?.role ?? "" }}
        <span class="cv-city">· <span>{{ location }}</span></span>
      </p>
    </header>
    <nav v-if="profile" class="cv-links" aria-label="Résumé contact">
      <UtilLink :href="profile.website" :internal="!config.public.siteUrl">{{ linkLabel(profile.website) }}</UtilLink>
      <UtilLink :href="profile.github">{{ linkLabel(profile.github) }}</UtilLink>
      <UtilLink :href="profile.linkedin">{{ linkLabel(profile.linkedin) }}</UtilLink>
      <NuxtLink to="/contact">{{ linkLabel(profile.website) }}/contact</NuxtLink>
    </nav>
    <p v-if="projectError" role="alert">Selected work is temporarily unavailable.</p>
    <div class="cv-summary"><slot /></div>

    <section class="cv-section">
      <h2>{{ cv.sections.experience }}</h2>
      <article v-for="entry in experience" :key="entry.title" class="cv-entry">
        <h3>{{ entry.title }} <time>{{ entry.dates }}</time></h3>
        <template v-if="entry.research.length">
          <p v-for="project in entry.research" :key="project.title">
            <UtilLink v-if="project.url" :href="project.url">{{ project.title }}</UtilLink>
            <strong v-else>{{ project.title }}</strong> · {{ project.description }}
          </p>
          <p v-if="entry.papers.length" class="cv-published">
            Co-authored papers&nbsp;
            <template v-for="(paper, index) in entry.papers" :key="paper.url">
              <span v-if="index"> · </span>
              <UtilLink :href="paper.url">{{ paper.title }}<template v-if="paper.year"> ({{ paper.year }})</template></UtilLink>
            </template>
          </p>
        </template>
        <p v-for="detail in entry.details" :key="detail">{{ detail }}</p>
      </article>
    </section>

    <section v-for="group in workGroups" :key="group.title" class="cv-section">
      <h2>{{ group.title }}</h2>
      <p v-for="project in group.projects" :key="project.title">
        <UtilLink v-if="project.url" :href="project.url">{{ project.title }}</UtilLink>
        <strong v-else>{{ project.title }}</strong> · {{ project.description }}
      </p>
      <p v-for="entry in group.entries" :key="entry.title">
        <strong>{{ entry.title }}</strong> · {{ entry.description }}
        <template v-for="(link, index) in entry.links" :key="link.url">
          {{ index ? " and " : " " }}<UtilLink :href="link.url">{{ link.title }}</UtilLink>
        </template><template v-if="entry.links?.length">.</template>
      </p>
    </section>

    <section class="cv-section">
      <h2>{{ cv.sections.tools }}</h2>
      <p>{{ cv.tools.join(", ") }}</p>
    </section>
    <section class="cv-section">
      <h2>{{ cv.sections.education }}</h2>
      <p><strong>{{ cv.education.institution }}</strong>, {{ cv.education.location }} · {{ cv.education.dates }}<br>{{ cv.education.program }}</p>
      <p>{{ cv.languages.join(" · ") }}</p>
    </section>
  </div>
</template>
