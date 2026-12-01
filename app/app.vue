<script setup lang="ts">
import { useNavbar } from "#imports";
import { computed, onMounted, watch } from "vue";
import { useShellState } from "~/composables/useShellState";
import { useRoute } from "#imports";

const route = useRoute();

const { setHideNavbar } = useNavbar();
const { syncThemeFromDocument } = useShellState();
onMounted(syncThemeFromDocument);

const isHomeRoute = computed(() => route.path === "/");

watch(isHomeRoute, setHideNavbar, { immediate: true });
</script>

<template>
    <div>
        <NuxtLayout>
            <NuxtPage />
        </NuxtLayout>
    </div>
</template>
