export type Theme = "dark" | "light";

export type ShellState = Readonly<{
  navbarHidden: boolean;
  theme: Theme | null;
}>;

export type ShellMessage =
  | { type: "navbar/visibility"; hidden: boolean }
  | { type: "theme/restored"; theme: Theme }
  | { type: "theme/selected"; theme: Theme };

export const createShellState = (): ShellState => ({
  navbarHidden: true,
  theme: null,
});

export const transitionShellState = (
  state: ShellState,
  message: ShellMessage,
): ShellState => {
  switch (message.type) {
    case "navbar/visibility":
      return { ...state, navbarHidden: message.hidden };
    case "theme/restored":
    case "theme/selected":
      return { ...state, theme: message.theme };
    default: {
      const exhaustive: never = message;
      return exhaustive;
    }
  }
};

export const toggleTheme = (theme: Theme): Theme =>
  theme === "dark" ? "light" : "dark";
