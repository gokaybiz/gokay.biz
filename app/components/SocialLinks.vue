<script setup lang="ts">
import { computed } from "#imports";
import { useProfile } from "~/composables/useProfile";

const profile = useProfile();
type SocialPlatform = "github" | "linkedin" | "email";

interface SocialLink {
    name: SocialPlatform;
    url: string;
    icon: string;
}

const socialLinks = computed<SocialLink[]>(() => profile.value ? [
    { name: "github", url: profile.value.github, icon: "ph-github-logo" },
    { name: "linkedin", url: profile.value.linkedin, icon: "ph-linkedin-logo" },
    { name: "email", url: profile.value.email, icon: "ph-envelope" },
] : []);

// Social icon color mapping
const socialColorMap: Record<SocialPlatform, string> = {
    github: "social-github",
    linkedin: "social-linkedin",
    email: "social-email",
};

// Get color for social icon
const getSocialIconColor = (name: SocialPlatform): string => {
    const defaultColor = "text-zinc-600";

    return socialColorMap[name] ?? defaultColor;
};
</script>

<template>
    <span class="social-links inline-flex gap-2 text-2xl">
        <template v-for="social in socialLinks" :key="social.name">
            <UtilLink
                :href="social.url"
                :blank="true"
                class="social-link"
                :class="getSocialIconColor(social.name)"
            >
                <Icon :name="social.icon" aria-hidden="true" />
                <span>{{ social.name }}</span>
            </UtilLink>
        </template>
    </span>
</template>
