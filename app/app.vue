<script setup lang="ts">
import { onMounted } from "vue";
import { useShellState } from "~/composables/useShellState";

const { syncThemeFromDocument } = useShellState();
onMounted(syncThemeFromDocument);
</script>

<template>
    <div>
        <NuxtLayout>
            <NuxtPage />
        </NuxtLayout>
    </div>
</template>
