<script setup lang="ts">
import type { NuxtError } from "#app";
import { useNavbar } from "#imports";
import { computed } from "vue";

const props = defineProps<{
    error: NuxtError;
}>();

const { setHideNavbar } = useNavbar();

setHideNavbar(false); //Navbar is always on error pages

const statusCode = computed(() => props.error?.statusCode ?? "Error");
const message = computed(() => props.error?.message ?? "Something went wrong.");
</script>

<template>
    <NuxtLayout name="default">
        <NotFoundPage v-if="statusCode === 404" />
        <div v-else class="content text-center mx-auto mt-10 text-xl">
            <h1>{{ statusCode }}</h1>
            <h2>Uh-Oh!</h2>
            <p>
                {{ message }}
            </p>
            <NuxtLink class="text-orange-400" to="/">Go back home</NuxtLink>
        </div>
    </NuxtLayout>
</template>
