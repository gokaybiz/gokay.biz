<script setup lang="ts">
import { type Ref, onScopeDispose, ref } from "vue";

type Height = number;
type ChainState = {
    readonly displayHeight: Height;
    readonly realHeight: Height;
    readonly isExpanding: boolean;
};

const props = defineProps<{
    initialHeight?: Height;
    realHeight?: Height;
}>();

const emit = defineEmits<{ toggle: [] }>();

const INITIAL_HEIGHT: Height = props.initialHeight || 190;
const REAL_HEIGHT: Height = props.realHeight || 240;
const RESET_DELAY: number = 200;
const ANIMATION_DURATION: number = 500;

// State
const chainState: Ref<ChainState> = ref({
    displayHeight: INITIAL_HEIGHT,
    realHeight: REAL_HEIGHT,
    isExpanding: false,
});

const expand = (state: ChainState): ChainState => ({
    ...state,
    displayHeight: state.realHeight,
    isExpanding: true,
});

const contract = (state: ChainState): ChainState => ({
    ...state,
    displayHeight: INITIAL_HEIGHT,
    isExpanding: false,
});

const updateState = (stateFn: (s: ChainState) => ChainState): void => {
    chainState.value = stateFn(chainState.value);
};

let resetTimer: ReturnType<typeof setTimeout> | undefined;
type ActiveReveal = {
    transition?: ViewTransition;
    applied: boolean;
};
let activeReveal: ActiveReveal | undefined;

const clearReveal = (reveal: ActiveReveal): void => {
    if (activeReveal !== reveal) return;
    activeReveal = undefined;
    const root = document.documentElement;
    root.classList.remove("cord-theme-reveal", "cord-theme-live");
    root.style.removeProperty("--cord-controls-shape");
    root.style.removeProperty("--cord-reveal-x");
    root.style.removeProperty("--cord-reveal-y");
    root.style.removeProperty("--cord-reveal-end");
};

const applyToggle = (reveal: ActiveReveal): void => {
    if (reveal.applied) return;
    reveal.applied = true;
    emit("toggle");
};

// Skipping a view transition doesn't skip its update callback. Settle the
// user's pull now and make a delayed callback harmless.
const finishActiveReveal = (): void => {
    const reveal = activeReveal;
    if (!reveal) return;
    applyToggle(reveal);
    reveal.transition?.skipTransition();
    clearReveal(reveal);
};

const runReveal = (button: HTMLButtonElement): void => {
    const root = document.documentElement;
    const transitionAPI = document.startViewTransition;
    if (
        !transitionAPI ||
        !("registerProperty" in CSS) || !CSS.supports("mask-composite", "intersect") ||
        window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
        emit("toggle");
        return;
    }

    const bounds = button.getBoundingClientRect();
    const x = bounds.left + bounds.width / 2;
    const y = bounds.top + bounds.height / 2;
    const farthest = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
    // Sample geometry once; both soft paint fronts are animated by CSS.
    const controls = document.querySelector(".cord-quick-links")?.getBoundingClientRect();
    if (controls && controls.bottom > 0 && controls.top < innerHeight) {
        const cx = controls.left + controls.width / 2;
        const cy = controls.top + controls.height / 2;
        root.style.setProperty(
            "--cord-controls-shape",
            `ellipse ${controls.width * 0.72}px ${controls.height * 0.72}px at ${cx}px ${cy}px`,
        );
    }
    const reveal: ActiveReveal = { applied: false };
    activeReveal = reveal;
    root.style.setProperty("--cord-reveal-x", `${x}px`);
    root.style.setProperty("--cord-reveal-y", `${y}px`);
    root.style.setProperty("--cord-reveal-end", `${Math.ceil(farthest + 32)}px`);
    root.classList.add("cord-theme-reveal");

    try {
        reveal.transition = transitionAPI.call(document, () => {
            // Capture only the OLD frame. A captured new root wouldn't receive pointer hits.
            if (activeReveal === reveal) root.classList.add("cord-theme-live");
            applyToggle(reveal);
        });
        // A superseded or unrenderable snapshot rejects ready; the theme still applies.
        void reveal.transition.ready.catch(() => {});
        void reveal.transition.finished.then(
            () => clearReveal(reveal),
            () => clearReveal(reveal),
        );
    } catch {
        clearReveal(reveal);
        applyToggle(reveal);
    }
};

const handleClick = (event: MouseEvent): void => {
    updateState(expand);
    if (resetTimer !== undefined) clearTimeout(resetTimer);
    resetTimer = setTimeout(() => {
        resetTimer = undefined;
        updateState(contract);
    }, RESET_DELAY);

    if (activeReveal) {
        finishActiveReveal();
        emit("toggle");
        return;
    }
    runReveal(event.currentTarget as HTMLButtonElement);
};

onScopeDispose(() => {
    if (resetTimer !== undefined) clearTimeout(resetTimer);
    finishActiveReveal();
});
</script>

<template>
    <div
        class="pointer-events-none block right-2 md:right-10 lg:right-35 w-4 fixed top-0 z-10"
    >
        <div
            class="cord-chain border-l-2 border-dotted border-gray-700 dark:border-slate-500 overflow-hidden"
            :style="{
                height: `${chainState.displayHeight}px`,
                transition: `height ${ANIMATION_DURATION}ms ease-out`,
            }"
        ></div>
        <button
            type="button"
            aria-label="Toggle dark mode"
            @click="handleClick"
            class="cord-trigger pointer-events-auto cursor-pointer touch-manipulation relative -left-[21px] -mt-[14px] flex size-11 items-center justify-center rounded-full focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
        >
            <span
                aria-hidden="true"
                class="block bg-gray-700 dark:bg-slate-600 w-[15px] h-[15px] rounded-full"
            ></span>
        </button>
    </div>
</template>

<style>
@property --cord-reveal-radius {
    syntax: "<length>";
    inherits: false;
    initial-value: 0px;
}

@property --cord-controls-radius {
    syntax: "<percentage>";
    inherits: false;
    initial-value: 0%;
}

@keyframes cord-theme-spread {
    to { --cord-reveal-radius: var(--cord-reveal-end); }
}

@keyframes cord-controls-first {
    to { --cord-controls-radius: 100%; }
}

html.cord-theme-live {
    view-transition-name: none;
}

html.cord-theme-reveal .cord-quick-links > a {
    /* Let the reveal govern the links' colors, not their slower hover transition. */
    transition: none;
}

html.cord-theme-reveal::view-transition {
    pointer-events: none;
}

html.cord-theme-reveal::view-transition-group(root) {
    animation: none;
}

/* Two feathered holes in the old frame let the actual new theme show through. */
html.cord-theme-reveal::view-transition-old(root) {
    animation: cord-controls-first 150ms ease-out both,
               cord-theme-spread 690ms 70ms cubic-bezier(0.25, 0.6, 0.32, 1) both;
    mix-blend-mode: normal;
    mask-image:
        radial-gradient(circle at var(--cord-reveal-x) var(--cord-reveal-y),
            transparent calc(var(--cord-reveal-radius) - 24px), #000 var(--cord-reveal-radius)),
        radial-gradient(var(--cord-controls-shape, circle 1px at -64px -64px),
            transparent calc(var(--cord-controls-radius) - 12%), #000 var(--cord-controls-radius));
    mask-composite: intersect;
}

@media (prefers-reduced-motion: reduce) {
    .cord-chain {
        transition: none !important;
    }
}

.cord-trigger {
    appearance: none;
    border: 0;
    padding: 0;
    background: transparent;
}
</style>
