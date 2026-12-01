import type { Theme } from "./state";

export type ThemeBrowser = Readonly<{
  readTheme: () => Theme | null;
  applyTheme: (theme: Theme) => void;
  persistTheme: (theme: Theme) => boolean;
}>;

export const createThemeBrowser = (
  getDocument: () => Pick<Document, "documentElement"> | undefined = () =>
    typeof document === "undefined" ? undefined : document,
  getStorage: () => Pick<Storage, "getItem" | "setItem"> | undefined = () =>
    typeof localStorage === "undefined" ? undefined : localStorage,
): ThemeBrowser => ({
  readTheme: () => {
    try {
      const root = getDocument()?.documentElement;
      if (!root) return null;
      return root.classList.contains("dark") ? "dark" : "light";
    } catch {
      return null;
    }
  },
  applyTheme: (theme) => {
    try {
      getDocument()?.documentElement.classList.toggle("dark", theme === "dark");
    } catch {
      // DOM access can be unavailable in restricted browser contexts.
    }
  },
  persistTheme: (theme) => {
    try {
      const storage = getStorage();
      if (!storage) return false;
      storage.setItem("themeStyle", theme);
      return true;
    } catch {
      return false;
    }
  },
});

