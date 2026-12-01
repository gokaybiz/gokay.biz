<script lang="ts" setup>
import { useDayjs, useRuntimeConfig, useState } from "#imports";
import { computed, onMounted, onScopeDispose } from "vue";
import type { TimeData } from "~/lib/profile/clock";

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
  readonly currentTime: TimeData;
}

const config = useRuntimeConfig();
const LOCATION = (config.public.location as string) || "Stockholm, Sweden";
const TIMEZONE = (config.public.timezone as string) || "UTC";
const AVATAR_URL = (config.public.avatarUrl as string) || "https://github.com/gokaybiz.png";
const dayjs = useDayjs();

const PERSONAL_IDENTIFIER: PersonalIdentifier = {
  emoji: "🌵",
  pronouns: "he/him",
  zodiacSignEmoji: "♐️",
  zodiacSign: "Sagittarius",
} as const;

const createTimeData = (localTime: string, gmtOffset: string): TimeData => ({
  localTime,
  gmtOffset,
});

const readTime = (): TimeData => {
  const datetime = dayjs().tz(TIMEZONE);
  const offsetStr = datetime.format("Z");
  const gmtOffsetHours = Number.parseInt(offsetStr.substring(0, 3));
  return createTimeData(
    datetime.format("HH:mm:ss"),
    `GMT${gmtOffsetHours >= 0 ? "+" : ""}${gmtOffsetHours}`,
  );
};

const createInitialTimeData = (): TimeData => {
  try {
    return readTime();
  } catch {
    return createTimeData("--:--:--", "GMT+0");
  }
};

// Reuse the server snapshot during hydration instead of reading a different second.
const timeData = useState<TimeData>(`profileTimeData:${TIMEZONE}`, createInitialTimeData);

const profileData = computed(
  (): ProfileData => ({
    identifier: PERSONAL_IDENTIFIER,
    location: LOCATION,
    avatarUrl: AVATAR_URL,
    currentTime: timeData.value,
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
    content: `${profileData.value.currentTime.localTime}${profileData.value.currentTime.gmtOffset ? ` (${profileData.value.currentTime.gmtOffset})` : ""}`,
  },
]);

let disposed = false;
let cancelUpdates: (() => void) | undefined;
onScopeDispose(() => {
  disposed = true;
  cancelUpdates?.();
});

onMounted(() => {
  void import("~/lib/profile/clock").then(({ startTimeUpdates }) => {
    if (disposed) return;
    cancelUpdates = startTimeUpdates(readTime, (time) => {
      if (!disposed) timeData.value = time;
    });
    if (disposed) cancelUpdates();
  }).catch((error: unknown) => {
    console.error("Unable to start profile clock", error);
  });
});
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
          <span v-html="item.content"></span>
        </p>
      </div>

      <!-- Social Links -->
      <SocialLinks class="justify-center mt-2" />
    </div>
  </div>
</template>
