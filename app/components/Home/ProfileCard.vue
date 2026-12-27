<script lang="ts" setup>
import { useRuntimeConfig } from "#imports";
import { useProfile } from "~/composables/useProfile";
import { computed } from "vue";

interface ProfileData {
  readonly location: string;
  readonly avatarUrl: string;
}

const props = withDefaults(defineProps<{ showLanguages?: boolean }>(), { showLanguages: true });
const config = useRuntimeConfig();
const profile = useProfile();
const LOCATION = (config.public.location as string) || "Stockholm, Sweden";
const AVATAR_URL = (config.public.avatarUrl as string) || "https://github.com/gokaybiz.png";

const profileData = computed(
  (): ProfileData => ({
    location: LOCATION,
    avatarUrl: AVATAR_URL,
  }),
);

</script>

<template>
  <div class="identity" role="group" aria-label="Profile">
    <div class="face">
      <HomeProfileAvatar :key="profileData.avatarUrl" :src="profileData.avatarUrl" />
    </div>
    <div class="who">
      <b>{{ profile?.name ?? "" }}</b>
      <p>he/him · Sagittarius</p>
      <p v-if="props.showLanguages" class="profile-languages"><span lang="tr">Türkçe</span> · English · <span lang="sv">lite svenska</span></p>
      <p class="profile-location">{{ profileData.location.split("<")[0]?.trim() || profileData.location }}</p>
    </div>
  </div>
</template>
