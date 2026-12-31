<script setup lang="ts">
import type { ProjectsCollectionItem } from "@nuxt/content";

import type { ProjectCategory, ProjectLink, ProjectStatus } from "@/../content.config.ts";
import { useSeo, useAsyncData } from "#imports";
import { useContentData } from "~/composables/useContentData";
import { useFragmentTarget } from "~/composables/useFragmentTarget";
import { projectSlug } from "~/lib/content/project-slug";
import { computed, ref, watch } from "vue";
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
    paper: "ph:article",
    contact: "ph:envelope-simple",
    "case-study": "ph:file-text",
    docs: "ph:file-text",
  };
  return iconMap[linkType];
};

const formatLinkText = (linkType: string, projectTitle: string): string => ({ github: "Source code", live: "Live site", demo: "Demo", paper: "Paper", contact: `Ask me about ${projectTitle}` }[linkType] || linkType.replace("-", " "));
const formatDescription = (description: string): string[] =>
  description
    .split(/\n{2,}/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);

const transformProject = (
  project: ProjectsCollectionItem,
): ProjectWithComputedData => ({
  ...project,
  description: formatDescription(project.description || ""),
  formattedLinks: (project.links || []).map((link) => ({
    ...link,
    icon: getLinkIcon(link.type),
    displayText: formatLinkText(link.type, project.title),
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
  (projects.value ?? []).map(transformProject),
);
const selectedCategory = ref<ProjectCategory | null>(null);
const selectedStatus = ref<ProjectStatus | "all">("all");
const route = useRoute();
watch(() => route.hash, (hash) => {
  if (!hash) return;
  selectedCategory.value = null;
  selectedStatus.value = "all";
});
useFragmentTarget(".projects-page .project");
const categoryOrder = ["Tools", "Research", "Web"];
const categoryFilters = computed(() => {
  const discovered = [...new Set(projectsWithFormattedData.value.map((project) => project.category))];
  const categories = [...categoryOrder.filter((category) => discovered.includes(category)),
    ...discovered.filter((category) => !categoryOrder.includes(category)).sort((a, b) => a.localeCompare(b))];
  return [
    { category: null, count: projectsWithFormattedData.value.length },
    ...categories.map((category) => ({
      category: category as ProjectCategory,
      count: projectsWithFormattedData.value.filter((project) => project.category === category).length,
    })),
  ];
});
const statusFilters = computed(() => {
  const allProjects = projectsWithFormattedData.value;
  const statuses: readonly ProjectStatus[] = ["active", "maintained", "completed"];
  return statuses
    .map((status) => ({ status, count: allProjects.filter((project) => project.status === status).length }))
    .filter(({ count }) => count > 0);
});
const visibleProjects = computed(() => projectsWithFormattedData.value.filter((project) =>
  (selectedCategory.value === null || project.category === selectedCategory.value) &&
  (selectedStatus.value === "all" || project.status === selectedStatus.value),
));
const projectAnchor = (project: ProjectWithComputedData) => projectSlug(project.id);
// Keep the site's original article IDs and the alternate fragments from the references.
const referenceAnchors: Readonly<Record<string, string>> = {
  "php-frontend-obfuscator": "php-obfuscator",
  "cloudflare-analytics-proxy": "cloudflare-analytics-proxy-worker",
  "gokay-biz": "gokay.biz",
};
</script>

<template>
  <div class="route-page projects-page">
    <header class="title">
      <h1>Projects &amp; <em>experiments</em></h1>
    </header>
    <div class="filters" role="group" aria-label="Filter projects by category">
      <button v-for="filter in categoryFilters" :key="filter.category ?? ''" type="button"
        :aria-pressed="selectedCategory === filter.category" @click="selectedCategory = filter.category">
        {{ filter.category === null ? "All" : filter.category }} ({{ filter.count }})
      </button>
      <label class="status-filter">Status
        <select v-model="selectedStatus" aria-label="Filter projects by status">
          <option value="all">All statuses</option>
          <option v-for="filter in statusFilters" :key="filter.status" :value="filter.status">{{ filter.status }} ({{ filter.count }})</option>
        </select>
      </label>
    </div>
    <div class="directory">
      <div v-if="shouldShowSkeleton" class="directory-skeleton" role="status" aria-label="Loading projects">
        <div v-for="i in 4" :key="`project-skeleton-${i}`" class="project-skeleton" />
      </div>
      <article
        v-for="project in visibleProjects"
        v-else
        :key="project.id"
        :id="projectAnchor(project)"
        class="project"
        :data-status="project.status"
        :data-category="project.category"
      >
        <img class="prmark" src="/assets/marks/projects.svg" alt="" aria-hidden="true" />
        <div class="project-copy">
          <h2 :id="referenceAnchors[projectAnchor(project)]">{{ project.title }}</h2>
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
        <div class="project-meta">
          <span class="category">{{ project.category }}</span>
          <span v-if="project.status" class="state">{{ project.status }}</span>
        </div>
      </article>
      <p v-if="!shouldShowSkeleton && visibleProjects.length === 0" class="empty-state">
        No projects match these filters.
      </p>
    </div>
  </div>
</template>
