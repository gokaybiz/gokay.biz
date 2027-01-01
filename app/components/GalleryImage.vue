<script setup lang="ts">
import { onScopeDispose, ref } from "vue";

// The parent keys each frame/preview by URL. Retrying replaces only its
// image node, keeping the direct URL and the browser's normal cache policy.
defineProps<{ src: string; alt: string }>();
const emit = defineEmits<{ load: []; error: [] }>();
const retryDelays = [1_000, 3_000];
const attempt = ref(0);
let retryTimer: ReturnType<typeof setTimeout> | undefined;
let settled = false;

function finish() {
    settled = true;
    clearTimeout(retryTimer);
}

function onLoad() {
    if (settled) return;
    finish();
    emit("load");
}

function onError() {
    // An img error doesn't expose the HTTP status. Keep retries bounded
    // and report a failure only after the last attempt.
    if (settled || retryTimer !== undefined) return;
    const delay = retryDelays[attempt.value];
    if (delay === undefined) {
        finish();
        emit("error");
        return;
    }
    retryTimer = setTimeout(() => {
        retryTimer = undefined;
        attempt.value++;
    }, delay);
}

onScopeDispose(finish);
</script>

<template>
    <NuxtImg :key="attempt" :src="src" :alt="alt" @load="onLoad" @error="onError" />
</template>
