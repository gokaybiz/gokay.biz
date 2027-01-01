<script setup lang="ts">
import { useSeo, useRuntimeConfig } from "#imports";
import { useLiveFeed } from "~/composables/useLiveFeed";
import { groupRecentTracks } from "~/lib/feeds/song-groups";
import { computed } from "vue";

const config = useRuntimeConfig();
const timeZone = (config.public.timezone as string) || "UTC";
const { data: songData, pending, failed, refresh } = useLiveFeed("/api/songs");
const isLoading = computed(() => pending.value && !songData.value);
const recentGroups = computed(() => groupRecentTracks(songData.value?.recentTracks ?? [], timeZone));
const frequentTracks = computed(() => songData.value?.frequentRecent ?? []);
const monthlyTracks = computed(() => songData.value?.topMonthly ?? []);
const artistName = (artist: unknown): string => {
  if (typeof artist === "string") return artist;
  return artist && typeof artist === "object" && "name" in artist && typeof artist.name === "string" ? artist.name : "Unknown";
};
const playCount = (track: { readonly playcount?: number | string }) => Number(track.playcount ?? 0);
const { setPageSeo } = useSeo();
setPageSeo({
  type: "website",
  title: "Music Journey",
  description: "Discover my music taste and listening habits. Explore recently played tracks, top artists, and musical discoveries.",
  keywords: ["music", "lastfm", "listening", "tracks", "artists", "music taste", "discovery"],
  url: "https://gokay.biz/songs",
  canonical: "/songs",
  image: { url: "/og-music.png", alt: "Gökay's Music Journey - Live Listening Stats", width: 1200, height: 630 },
});
</script>

<template>
  <div class="route-page songs-page">
    <header class="title">
      <div class="row-title">
        <h1>Listening <em>history</em></h1>
        <FeedRefresh label="Refresh songs" :pending="pending" @refresh="refresh" />
      </div>
      <p>Recent tracks and monthly favorites</p>
    </header>
    <p v-if="failed" class="feed-error" role="status">{{ songData ? "Couldn’t refresh. Showing the last loaded songs." : "Failed to load songs. Try refreshing." }}</p>
    <div v-if="!failed || songData" class="music">
      <div class="music-column">
        <section class="tracklist">
          <div class="row-title"><img class="mark" src="/assets/marks/songs.svg" alt="" aria-hidden="true"><h2>Latest tracks</h2></div>
          <div v-if="isLoading" class="loading-rows" role="status" aria-label="Loading recent tracks">
            <div v-for="i in 12" :key="`recent-${i}`" class="track-skeleton" />
          </div>
          <table v-else-if="recentGroups.length">
            <tbody v-for="group in recentGroups" :key="group.key">
              <tr class="date-group"><th colspan="3">{{ group.label }}</th></tr>
              <tr v-for="row in group.rows" :key="`recent-${row.index}`">
                <td class="idx">{{ String(row.index + 1).padStart(2, "0") }}</td>
                <td class="track-copy"><strong>{{ row.track.name }}</strong><span>{{ artistName(row.track.artist) }}</span></td>
                <td class="track-time"><time :datetime="new Date(Number(row.track.date?.uts) * 1000).toISOString()">{{ row.time }}</time></td>
              </tr>
            </tbody>
          </table>
          <p v-else-if="!isLoading" class="empty-state">No recent tracks found.</p>
        </section>
        <section v-if="isLoading || frequentTracks.length" class="tracklist">
          <div class="row-title"><img class="mark" src="/assets/marks/songs.svg" alt="" aria-hidden="true"><h2>Recent obsessions</h2></div>
          <div v-if="isLoading" class="loading-rows" role="status" aria-label="Loading recent counts">
            <div v-for="i in 12" :key="`frequent-${i}`" class="track-skeleton" />
          </div>
          <table v-else-if="frequentTracks.length"><tbody>
            <tr v-for="(track, index) in frequentTracks" :key="`frequent-${index}`">
              <td class="idx">{{ String(index + 1).padStart(2, "0") }}</td>
              <td class="track-copy"><strong>{{ track.name }}</strong><span>{{ track.artist }}</span></td>
              <td class="track-count">{{ playCount(track) }} plays</td>
            </tr>
          </tbody></table>
          <p v-else class="empty-state">No recent counts found.</p>
        </section>
      </div>
      <section class="chart">
        <div class="row-title"><img class="mark" src="/assets/marks/cassette.svg" alt="" aria-hidden="true"><h2>Monthly favorites</h2></div>
        <div v-if="isLoading" class="loading-rows" role="status" aria-label="Loading monthly favorites">
          <div v-for="i in 5" :key="`monthly-${i}`" class="track-skeleton" />
        </div>
        <table v-else-if="monthlyTracks.length">
          <thead><tr><th colspan="2">Top tracks</th><th>Plays</th></tr></thead>
          <tbody><tr v-for="(track, index) in monthlyTracks" :key="`monthly-${index}`">
            <td class="idx">{{ index + 1 }}</td>
            <td class="track-copy"><strong>{{ track.name }}</strong><span>{{ artistName(track.artist) }}</span></td>
            <td class="track-count">{{ playCount(track) }}</td>
          </tr></tbody>
        </table>
        <p v-else class="empty-state">No monthly favorites found.</p>
      </section>
    </div>
  </div>
</template>
