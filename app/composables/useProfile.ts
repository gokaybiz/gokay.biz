import type { ProfileCollectionItem } from "@nuxt/content";
import { useNuxtData } from "#imports";

export const PROFILE_DATA_KEY = "shared-profile-data";

// The default layout loads the profile once before its children render.
export const useProfile = () => useNuxtData<ProfileCollectionItem | null>(PROFILE_DATA_KEY).data;
