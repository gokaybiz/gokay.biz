// The original header drawings use a 48-unit canvas and a hand-tilted menu mark.
export const sections = [
  { slug: "cv", title: "Résumé", width: 155, tilt: 3.1 },
  { slug: "projects", title: "Projects", width: 183, tilt: -3.3 },
  { slug: "blog", title: "Blog", width: 120, tilt: 1.75 },
  { slug: "about", title: "About", width: 138, tilt: -2.2 },
  { slug: "photos", title: "Photos", width: 154, tilt: 3.6 },
  { slug: "songs", title: "Songs", width: 138, tilt: -3.75 },
  { slug: "contact", title: "Contact", width: 168, tilt: 1.9 },
] as const;

export const sectionMark = (base: string, slug: string) => `${base}assets/marks/${slug}.svg`;
