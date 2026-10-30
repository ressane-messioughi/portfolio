import {
  Briefcase,
  Building2,
  Camera,
  Code,
  Coffee,
  Flag,
  GraduationCap,
  Heart,
  House,
  Landmark,
  MapPin,
  Mountain,
  Plane,
  School,
  Star,
  Trophy,
  University,
  Utensils,
  type LucideIcon,
} from "lucide-react";
import type { PlaceCategory } from "./geo";

/** Sous-ensemble d'icônes lucide proposées aux repères (nom kebab-case du contrat) ; inconnu → icône de la catégorie. */
export const PLACE_ICONS: Record<string, LucideIcon> = {
  house: House,
  home: House,
  briefcase: Briefcase,
  "building-2": Building2,
  building: Building2,
  "graduation-cap": GraduationCap,
  school: School,
  university: University,
  "map-pin": MapPin,
  star: Star,
  heart: Heart,
  flag: Flag,
  plane: Plane,
  camera: Camera,
  coffee: Coffee,
  utensils: Utensils,
  mountain: Mountain,
  landmark: Landmark,
  trophy: Trophy,
  code: Code,
};

const CATEGORY_ICONS: Record<PlaceCategory, LucideIcon> = {
  home: House,
  work: Briefcase,
  experience: Building2,
  education: GraduationCap,
  other: MapPin,
};

export function placeIcon(name: string, category: PlaceCategory): LucideIcon {
  return PLACE_ICONS[name] ?? CATEGORY_ICONS[category];
}

export function categoryIcon(category: PlaceCategory): LucideIcon {
  return CATEGORY_ICONS[category];
}
