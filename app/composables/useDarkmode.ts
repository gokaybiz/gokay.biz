import { useShellState } from "~/composables/useShellState";

export enum ThemeMode {
  Dark = "dark",
  Light = "light",
}

export type ThemeType = `${ThemeMode}`;

export const useDarkMode = () => {
  const { toggleDarkMode } = useShellState();
  return (): void => toggleDarkMode();
};
