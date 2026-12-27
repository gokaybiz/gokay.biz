<script setup lang="ts">
import type { ProjectsCollectionItem } from "@nuxt/content";

import type { ProjectLink, ProjectStatus } from "@/../content.config.ts";
import { useSeo, useAsyncData } from "#imports";
import { useContentData } from "~/composables/useContentData";
import { computed, ref } from "vue";
interface ProjectWithComputedData
  extends Omit<ProjectsCollectionItem, "description"> {
  readonly description: readonly string[];
  readonly formattedLinks: readonly {
    readonly type: ProjectLink["type"];
    readonly url: string;
    readonly icon: string;
    readonly displayText: string;
  }[];
}

// --- functions ---

const getLinkIcon = (linkType: ProjectLink["type"]): string => {
  const iconMap: Record<ProjectLink["type"], string> = {
    github: "ph:github-logo",
    live: "ph:globe",
    demo: "ph:presentation-chart",
    "case-study": "ph:file-text",
    docs: "ph:file-text",
  };
  return iconMap[linkType];
};

const formatLinkText = (linkType: string): string => linkType.replace("-", " ");
const formatDescription = (description: string): string[] =>
  description
    .split("\\n")
    .map((line) => line.trim())
    .filter((line) => line.length > 0);

const transformProject = (
  project: ProjectsCollectionItem,
): ProjectWithComputedData => ({
  ...project,
  description: formatDescription(project.description || ""),
  formattedLinks: (project.links || []).map((link) => ({
    ...link,
    icon: getLinkIcon(link.type as ProjectLink["type"]),
    displayText: formatLinkText(link.type),
  })),
});

// --- data fetching ---
const { projects: readProjects } = useContentData();
const { data: projects, status } = await useAsyncData("projects", (_nuxtApp, { signal }) =>
  readProjects(signal),
);

// --- composables ---
const shouldShowSkeleton = computed(() => {
  if (status.value === "pending") return true;

  return false;
});

const { setPageSeo } = useSeo();

// SEO Setup
setPageSeo({
  type: "website",
  title: "Projects & Experiments",
  description:
    "Explore my portfolio of web development projects and experiments.",
  keywords: [
    "projects",
    "portfolio",
    "web development",
    "full-stack",
    "open source",
    "experiments",
    "nuxt",
    "typescript",
    "react",
    "vue",
  ],
  url: "https://gokay.biz/projects",
  canonical: "/projects",
  image: {
    url: "/og-projects.png",
    alt: "Gökay Biz Projects - Development Portfolio",
    width: 1200,
    height: 630,
  },
});

const projectsWithFormattedData = computed(() =>
  (projects.value || []).map(transformProject),
);
const selectedStatus = ref<ProjectStatus | "all">("all");
const statusFilters = computed(() => {
  const allProjects = projectsWithFormattedData.value;
  const statuses: readonly ProjectStatus[] = ["active", "maintained", "completed"];
  return [
    { status: "all" as const, count: allProjects.length },
    ...statuses
      .filter((status) => allProjects.some((project) => project.status === status))
      .map((status) => ({
        status,
        count: allProjects.filter((project) => project.status === status).length,
      })),
  ];
});
const visibleProjects = computed(() =>
  selectedStatus.value === "all"
    ? projectsWithFormattedData.value
    : projectsWithFormattedData.value.filter((project) => project.status === selectedStatus.value),
);
</script>

<template>
  <div class="route-page projects-page">
    <header class="title">
      <h1>Projects &amp; <em>experiments</em></h1>
    </header>
    <div class="filters" role="group" aria-label="Filter projects by status">
      <button
        v-for="filter in statusFilters"
        :key="filter.status"
        type="button"
        :aria-pressed="selectedStatus === filter.status"
        @click="selectedStatus = filter.status"
      >{{ filter.status === "all" ? "All" : filter.status }} ({{ filter.count }})</button>
    </div>
    <div class="directory">
      <div v-if="shouldShowSkeleton" class="directory-skeleton" role="status" aria-label="Loading projects">
        <div v-for="i in 4" :key="`project-skeleton-${i}`" class="project-skeleton" />
      </div>
      <article
        v-for="project in visibleProjects"
        v-else
        :key="project.id"
        :id="project.id.split('/').at(-1)?.replace(/\.yml$/, '')"
        class="project"
        :data-status="project.status"
      >
        <img class="prmark" src="/ink/marks/projects.svg" alt="" aria-hidden="true" />
        <div class="project-copy">
          <h2>{{ project.title }}</h2>
          <p class="tools">{{ project.techs.join(" · ") }}</p>
          <p v-for="(description, index) in project.description" :key="index">{{ description }}</p>
          <div class="prlinks">
            <UtilLink
              v-for="(link, linkIndex) in project.formattedLinks"
              :key="linkIndex"
              :href="link.url"
              class="project-link"
            >
              <Icon :name="link.icon" aria-hidden="true" />
              <span>{{ link.displayText }}</span>
              <span class="out" aria-hidden="true">↗</span>
            </UtilLink>
          </div>
        </div>
        <span class="state">{{ project.status }}</span>
      </article>
      <p v-if="!shouldShowSkeleton && visibleProjects.length === 0" class="empty-state">
        No projects found for this status.
      </p>
    </div>
  </div>
</template>
