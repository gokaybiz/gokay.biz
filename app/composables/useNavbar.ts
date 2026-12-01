import { useShellState } from "~/composables/useShellState";

export const useNavbar = () => {
  const { dispatch, isNavbarVisible } = useShellState();
  const setHideNavbar = (hidden: boolean): void => {
    dispatch({ type: "navbar/visibility", hidden });
  };

  return { setHideNavbar, isNavbarVisible };
};
