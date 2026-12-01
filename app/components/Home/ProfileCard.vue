<script lang="ts" setup>
import { useRuntimeConfig } from "#imports";
import { computed } from "vue";

interface PersonalIdentifier {
  readonly emoji: string;
  readonly pronouns: string;
  readonly zodiacSignEmoji: string;
  readonly zodiacSign: string;
}

interface ProfileData {
  readonly identifier: PersonalIdentifier;
  readonly location: string;
  readonly avatarUrl: string;
}

const config = useRuntimeConfig();
const LOCATION = (config.public.location as string) || "Stockholm, Sweden";
const TIMEZONE = (config.public.timezone as string) || "UTC";
const AVATAR_URL = (config.public.avatarUrl as string) || "https://github.com/gokaybiz.png";

const PERSONAL_IDENTIFIER: PersonalIdentifier = {
  emoji: "🌵",
  pronouns: "he/him",
  zodiacSignEmoji: "♐️",
  zodiacSign: "Sagittarius",
} as const;

const profileData = computed(
  (): ProfileData => ({
    identifier: PERSONAL_IDENTIFIER,
    location: LOCATION,
    avatarUrl: AVATAR_URL,
  }),
);

const profileItems = computed(() => [
  {
    id: "identity",
    icon: null,
    content: `${profileData.value.identifier.emoji} ${profileData.value.identifier.pronouns} • ${profileData.value.identifier.zodiacSignEmoji} ${profileData.value.identifier.zodiacSign}`,
  },
  {
    id: "location",
    icon: "📍",
    content: profileData.value.location,
  },
  {
    id: "time",
    icon: "⏲️",
    content: "",
  },
]);
</script>

<template>
  <div class="w-full flex justify-center md:justify-end md:pr-70 md:-mt-2">
    <div
      class="doodle-border-another p-4 bg-white dark:bg-slate-900 rounded-2xl shadow-lg space-y-6 text-center text-l"
    >
      <!-- Avatar -->
      <div
        class="w-31 h-31 mx-auto rounded-full bg-gray-800 dark:bg-gray-700 flex items-center justify-center text-3xl"
      >
        <UtilImg
          :src="profileData.avatarUrl"
          :optimize="true"
          width="120"
          height="120"
          alt="Photo of Gökay"
          class="rounded-full w-30 h-30 object-cover bg-cover bg-center bg-stone-600 grayscale-45"
        />
      </div>

      <!-- Profile Information -->
      <div class="space-y-2">
        <p
          v-for="item in profileItems"
          :key="item.id"
          class="text-gray-500 dark:text-gray-400"
        >
          <span class="pr-0.5" v-if="item.icon">{{ item.icon }} </span>
          <HomeProfileClock v-if="item.id === 'time'" :time-zone="TIMEZONE" />
          <span v-else v-html="item.content"></span>
        </p>
      </div>

      <!-- Social Links -->
      <SocialLinks class="justify-center mt-2" />
    </div>
  </div>
</template>
