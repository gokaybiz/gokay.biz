<script setup lang="ts">
import { computed, useRuntimeConfig } from "#imports";

const config = useRuntimeConfig();
const location = computed(() => String(config.public.location || "Stockholm, Sweden").split("<")[0]?.trim() || "Stockholm, Sweden");
</script>

<template><span>{{ location }}</span></template>
