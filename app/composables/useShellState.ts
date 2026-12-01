import { computed } from "vue";
import { createShellState, transitionShellState, toggleTheme, type ShellMessage } from "~/lib/shell/state";
import { createThemeBrowser } from "~/lib/shell/browser";

export const useShellState = () => {
  const shellState = useState("shellState", createShellState);
  const dispatch = (message: ShellMessage): void => {
    shellState.value = transitionShellState(shellState.value, message);
  };
  const isNavbarVisible = computed(() => !shellState.value.navbarHidden);
  const theme = computed(() => shellState.value.theme);
  const browser = createThemeBrowser();

  const syncThemeFromDocument = (): void => {
    if (shellState.value.theme === null) {
      const restored = browser.readTheme();
      if (restored !== null) dispatch({ type: "theme/restored", theme: restored });
    }
  };

  const selectTheme = (selected: "dark" | "light"): void => {
    dispatch({ type: "theme/selected", theme: selected });
    browser.applyTheme(selected);
    browser.persistTheme(selected);
  };

  const toggleDarkMode = (): void => {
    const current = shellState.value.theme ?? browser.readTheme() ?? "light";
    selectTheme(toggleTheme(current));
  };

  return { dispatch, isNavbarVisible, theme, syncThemeFromDocument, selectTheme, toggleDarkMode };
};
