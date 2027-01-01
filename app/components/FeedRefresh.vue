<script setup lang="ts">
defineProps<{ label: string; pending: boolean }>();
defineEmits<{ refresh: [] }>();
</script>

<template>
    <button class="feed-refresh" type="button" :aria-label="label" :title="label"
        :disabled="pending" :aria-busy="pending" @click="$emit('refresh')">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"
            stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M20 10C18 3 10 2 5 7S3 20 11 20q6 1 9-5M20.5 4l-.3 6.5-6-1" />
        </svg>
    </button>
</template>

<style scoped>
.feed-refresh {
    display: inline-grid;
    place-items: center;
    width: 32px;
    height: 32px;
    flex: none;
    border-radius: 50%;
}
.feed-refresh svg { width: 21px; height: 21px; }
.feed-refresh:focus-visible { outline: 2px dashed var(--red); }
.feed-refresh:disabled { color: var(--muted); cursor: wait; }
@media (prefers-reduced-motion: no-preference) {
    .feed-refresh:disabled svg { animation: turning 1s linear infinite; }
}
@keyframes turning { to { transform: rotate(360deg); } }
</style>
