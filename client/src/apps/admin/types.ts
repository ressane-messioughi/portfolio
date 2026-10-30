/** Props communes aux sections de l'Admin : sous-route après le nom de section, et navigation. */
export type AdminSectionProps = {
  route: string[];
  navigate: (route: string[]) => void;
};
