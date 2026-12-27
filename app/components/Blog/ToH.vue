<script setup lang="ts">
import type { Toc, TocLink } from "@nuxtjs/mdc";
import { computed, ref, type PropType } from "vue";
import { useRoute } from "#imports";

const props = defineProps({
  tocData: {
    type: Object as PropType<Toc>,
    required: true,
  },
});

const route = useRoute();
const links = computed(() => props.tocData.links);
const isOpen = ref(false);
const expandedItems = ref<string[]>([]);

const hasChildren = (link: TocLink) => Boolean(link.children?.length);
const isExpanded = (id: string) => expandedItems.value.includes(id);
const toggleContents = () => { isOpen.value = !isOpen.value; };
const toggleItem = (id: string) => {
  expandedItems.value = isExpanded(id)
    ? expandedItems.value.filter((item) => item !== id)
    : [...expandedItems.value, id];
};
const childListId = (id: string) => `toc-children-${id}`;
const isActive = (id: string) => route.hash === `#${id}`;
</script>

<template>
  <nav v-if="links.length" class="contents" aria-label="Table of contents">
    <h2 class="contents-heading">
      <button
        type="button"
        class="contents-toggle"
        aria-controls="post-toc-links"
        :aria-expanded="isOpen"
        @click="toggleContents"
      >
        <span>In this post</span>
        <span class="contents-caret" :class="{ expanded: isOpen }" aria-hidden="true">›</span>
      </button>
    </h2>
    <ol id="post-toc-links" v-show="isOpen" class="contents-list">
      <li v-for="link in links" :key="link.id" class="contents-item">
        <div class="contents-main">
          <a :href="`#${link.id}`" :aria-current="isActive(link.id) ? 'location' : undefined">{{ link.text }}</a>
          <button
            v-if="hasChildren(link)"
            type="button"
            class="contents-expand"
            :aria-label="`${isExpanded(link.id) ? 'Collapse' : 'Expand'} ${link.text} subsections`"
            :aria-controls="childListId(link.id)"
            :aria-expanded="isExpanded(link.id)"
            @click="toggleItem(link.id)"
          >
            <span class="contents-caret" :class="{ expanded: isExpanded(link.id) }" aria-hidden="true">›</span>
          </button>
        </div>
        <ol v-if="hasChildren(link)" :id="childListId(link.id)" v-show="isExpanded(link.id)" class="contents-sublist">
          <li v-for="child in link.children" :key="child.id">
            <a :href="`#${child.id}`" :aria-current="isActive(child.id) ? 'location' : undefined">{{ child.text }}</a>
          </li>
        </ol>
      </li>
    </ol>
  </nav>
</template>
