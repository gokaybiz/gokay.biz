<script setup lang="ts">
import { computed, onBeforeUnmount, ref } from "vue";

const props = withDefaults(defineProps<{
  code?: string;
  language?: string | null;
  filename?: string | null;
  highlights?: readonly number[];
  meta?: string | null;
  class?: string | null;
}>(), {
  code: "",
  language: null,
  filename: null,
  highlights: () => [],
  meta: null,
  class: null,
});

const displayName = computed(() =>
  props.filename || props.meta?.trim() || (/^(bash|sh|shell|zsh)$/i.test(props.language ?? "") ? "terminal" : props.language || "code"),
);
const preElement = ref<HTMLElement | null>(null);
const buttonText = ref("Copy");
const feedback = ref("");
let feedbackTimer: ReturnType<typeof setTimeout> | undefined;
onBeforeUnmount(() => clearTimeout(feedbackTimer));

const copyCode = async () => {
  let copied = false;
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(props.code);
      copied = true;
    }
  } catch {
    // Try the same local selection fallback used when Clipboard API is unavailable.
  }

  // A clipboard permission prompt can outlive the article.
  if (!preElement.value) return;
  if (!copied) {
    const textarea = document.createElement("textarea");
    textarea.value = props.code;
    textarea.setAttribute("readonly", "");
    textarea.style.position = "fixed";
    textarea.style.opacity = "0";
    document.body.append(textarea);
    textarea.select();
    try {
      copied = document.execCommand("copy");
    } catch {
      copied = false;
    }
    textarea.remove();
    if (!copied) {
      const code = preElement.value?.querySelector("code") ?? preElement.value;
      if (code) window.getSelection()?.selectAllChildren(code);
    }
  }

  buttonText.value = copied ? "Copied!" : "Selected";
  feedback.value = copied ? "" : "Clipboard copy was unavailable; the code is selected for manual copying.";
  clearTimeout(feedbackTimer);
  feedbackTimer = setTimeout(() => {
    buttonText.value = "Copy";
    feedback.value = "";
  }, 2000);
};
</script>

<template>
  <figure class="code-block">
    <div class="codebar">
      <span class="codebar-name">{{ displayName }}</span>
      <button type="button" class="code-copy" aria-live="polite" @click="copyCode">{{ buttonText }}</button>
    </div>
    <pre ref="preElement" :class="props.class"><slot /></pre>
    <span class="code-copy-status sr-only" role="status" aria-live="polite" aria-atomic="true">{{ feedback }}</span>
  </figure>
</template>
