/**
 * The one project palette: a project keeps the same colour on the allocation list, the timeline, the actions panel
 * and the bars, so people can recognise it across screens. `ink` is a readable text colour on top of `fill`.
 */
export const PROJECT_PALETTE = [
   { fill: "#85B7EB", ink: "#042C53" },
   { fill: "#7CC9A6", ink: "#0B3B2A" },
   { fill: "#F0997B", ink: "#4A1B0C" },
   { fill: "#B3A8F0", ink: "#2A1E5C" },
   { fill: "#ED93B1", ink: "#4B1528" },
   { fill: "#EF9F27", ink: "#412402" },
   { fill: "#97C459", ink: "#173404" },
   { fill: "#C9B458", ink: "#3B2F04" },
] as const;

export type ProjectColor = (typeof PROJECT_PALETTE)[number];

export function projectColor(projectId: number): ProjectColor {
   return PROJECT_PALETTE[Math.abs(projectId) % PROJECT_PALETTE.length];
}

/** The fill colour only, for dots, bars and swatches. */
export function projectFill(projectId: number): string {
   return projectColor(projectId).fill;
}
