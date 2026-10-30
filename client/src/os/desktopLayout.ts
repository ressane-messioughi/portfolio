import type { PhotoWidgetSize } from "@/api/types";

/** Côté (px) du widget photo du bureau selon le réglage `photoWidget.size`. */
export const PHOTO_WIDGET_SIZES: Record<PhotoWidgetSize, number> = { small: 136, medium: 176, large: 236 };
