<script setup lang="ts">
import { useSeo, useDayjs, useAsyncData } from "#imports";
import type { ProjectsCollectionItem } from "@nuxt/content";
import { useContentData } from "~/composables/useContentData";
import { useLiveFeed } from "~/composables/useLiveFeed";
import { computed, ref } from "vue";

interface Activity {
  readonly icon: string;
  readonly description: string;
}

const { setPageSeo, createHomepageSeo } = useSeo();
setPageSeo(createHomepageSeo());

const dayjs = useDayjs();
const activities: Activity[] = [
  { icon: "ph:code", description: "Working on refactoring old projects." },
  { icon: "ph:translate", description: "Learning Swedish." },
  { icon: "ph:music-note-simple", description: "Exploring new music tastes." },
];

const { data: homeIntro } = await useAsyncData("home-intro", () => queryCollection("home").first());
const { latestPosts: readLatestPosts } = useContentData();
const { data: latestPosts } = await useAsyncData("latest-posts", async (_nuxtApp, { signal }) => {
  try {
    return await readLatestPosts(5, signal);
  } catch (error) {
    console.error("Error fetching latest posts:", error);
    return [];
  }
});

const { projects: readProjects } = useContentData();
const { data: selectedProjects, status: projectStatus, error: projectError } = await useAsyncData(
  "home-selected-projects",
  (_nuxtApp, { signal }) => readProjects(signal),
);
const featuredProjects = computed(() => (selectedProjects.value ?? [])
  .filter((project) => typeof project.featured === "number")
  .sort((a, b) => (a.featured ?? 0) - (b.featured ?? 0))
  .slice(0, 5),
);
const selectedProjectIndex = ref(0);
const moveProject = (delta: number) => {
  const count = featuredProjects.value.length;
  if (count > 0) selectedProjectIndex.value = (selectedProjectIndex.value + delta + count) % count;
};
const onReelKeydown = (event: KeyboardEvent) => {
  if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
  event.preventDefault();
  const inPips = (event.target as Element).closest(".pips") !== null;
  const buttons = (event.currentTarget as HTMLElement).querySelectorAll<HTMLButtonElement>(".pips button");
  moveProject(event.key === "ArrowRight" ? 1 : -1);
  if (inPips) buttons[selectedProjectIndex.value]?.focus();
};
const projectAnchor = (id: string) => id.split("/").at(-1)?.replace(/\.yml$/, "") || "";
const projectLinkLabel = (type: string) => ({ github: "Source code", live: "Live site", demo: "Demo", paper: "Read the paper", "case-study": "Case study", docs: "Documentation" }[type] || type.replace("-", " "));
const projectSummary = (project: ProjectsCollectionItem) => project.summary || project.description.trim();
const musicFeed = useLiveFeed("/api/songs");
const latestTrack = computed(() => musicFeed.state.value.tag === "success" ? musicFeed.state.value.data.recentTracks[0] : undefined);
const latestArtist = computed(() => {
  const artist = latestTrack.value?.artist;
  return typeof artist === "string" ? artist : artist?.name ?? "Unknown";
});
const hasLatestPosts = computed(() => Boolean(latestPosts.value?.length));
const processedPosts = computed(() =>
  latestPosts.value?.map((post) => ({
    ...post,
    formattedDate: dayjs(post.createdAt).fromNow(true),
  })) ?? [],
);
</script>

<template>
  <div class="homepage home-page">
    <div class="central">
      <section class="intro" aria-labelledby="home-title">
        <h1 id="home-title">Hi, I’m <em>Gökay!</em><img class="star" src="/ink/star.svg" alt="" /></h1>
        <ContentRenderer v-if="homeIntro" :value="homeIntro" />
        <div class="quick">
          <NuxtLink to="/cv">View my résumé</NuxtLink>
          <i aria-hidden="true">/</i>
          <a href="/Gokay-Biz-CV.pdf" download="Gokay-Biz-CV.pdf"><Icon name="ph:floppy-disk" aria-hidden="true" /> CV (PDF)</a>
          <i aria-hidden="true">/</i>
          <NuxtLink to="/contact">Get in touch</NuxtLink>
        </div>
      </section>

      <section class="reel" aria-label="Selected work" @keydown="onReelKeydown">
        <h2>Selected work</h2>
        <p v-if="projectStatus === 'pending'" class="reel-state" role="status">Loading projects…</p>
        <p v-else-if="projectError" class="reel-state" role="status">Selected work is temporarily unavailable.</p>
        <p v-else-if="!featuredProjects.length" class="reel-state">No projects to show yet.</p>
        <div v-else class="viewer" aria-live="polite">
          <article v-for="(project, index) in featuredProjects" :key="project.id" class="slide"
            :class="{ active: selectedProjectIndex === index }" :aria-hidden="selectedProjectIndex !== index"
            :inert="selectedProjectIndex !== index">
            <h3><NuxtLink :to="`/projects#${projectAnchor(project.id)}`">{{ project.title }}</NuxtLink></h3>
            <div class="tools">{{ project.techs.join(" / ") }}</div>
            <p class="slide-description">{{ projectSummary(project) }}</p>
            <div class="jump">
              <template v-for="(link, linkIndex) in project.links" :key="`${link.type}-${linkIndex}`">
                <span v-if="linkIndex" aria-hidden="true"> · </span>
                <NuxtLink v-if="link.type === 'contact'" :to="`/projects#${projectAnchor(project.id)}`">How it works</NuxtLink>
                <UtilLink v-else :href="link.url">{{ projectLinkLabel(link.type) }}</UtilLink>
              </template>
            </div>
          </article>
        </div>
        <button v-if="featuredProjects.length > 1" class="prev" type="button" aria-label="Previous project" @click="moveProject(-1)">
          <svg aria-hidden="true" viewBox="0 0 23 38" class="tri"><path d="M3 2Q11 10 20 19L4 36Z M4 3L2 33 8 28M5 9V26" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" /></svg>
        </button>
        <button v-if="featuredProjects.length > 1" class="next" type="button" aria-label="Next project" @click="moveProject(1)">
          <svg aria-hidden="true" viewBox="0 0 23 38" class="tri"><path d="M3 2Q11 10 20 19L4 36Z M4 3L2 33 8 28M5 9V26" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" /></svg>
        </button>
        <div v-if="featuredProjects.length > 1" class="pips">
          <button v-for="(project, index) in featuredProjects" :key="project.id" type="button"
            :aria-label="`Show ${project.title}`" :aria-pressed="selectedProjectIndex === index"
            @click="selectedProjectIndex = index" />
        </div>
      </section>

      <section v-if="hasLatestPosts" class="newpost" aria-labelledby="latest-posts-title">
        <div class="row-title">
          <h2 id="latest-posts-title">Latest posts</h2>
          <hr />
          <NuxtLink to="/blog">Blog archive →</NuxtLink>
        </div>
        <article v-for="post in processedPosts" :key="post.path">
          <div class="entry">
            <img class="mark" src="/ink/marks/blog.svg" alt="" aria-hidden="true" />
            <NuxtLink :to="post.path">{{ post.title }}</NuxtLink>
            <time :datetime="post.createdAt">{{ post.formattedDate }} ago</time>
          </div>
          <p v-if="post.description">{{ post.description }}</p>
        </article>
      </section>
    </div>

    <aside class="rail" aria-label="Profile and current activities">
      <LazyHomeProfileCard />
      <section class="now" aria-labelledby="currently-title">
        <h2 id="currently-title"><span>Currently</span></h2>
        <ul>
          <li v-for="activity in activities" :key="activity.description"><span>{{ activity.description }}</span></li>
        </ul>
      </section>
      <section class="played" aria-labelledby="last-played-title">
        <h2 id="last-played-title"><img class="mark" src="/ink/marks/cassette.svg" alt="" aria-hidden="true">Last played</h2>
        <p v-if="musicFeed.state.value.tag === 'idle' || musicFeed.state.value.tag === 'pending'" class="played-state" role="status">Loading listening history…</p>
        <p v-else-if="musicFeed.state.value.tag === 'failure'" class="played-state" role="status">Listening history is temporarily unavailable.</p>
        <template v-else-if="latestTrack">
          <strong>{{ latestTrack.name }}</strong>
          <span>{{ latestArtist }}</span>
        </template>
        <p v-else class="played-state">No recent track is available.</p>
        <NuxtLink to="/songs">Listening history →</NuxtLink>
      </section>
    </aside>
  </div>
</template>
