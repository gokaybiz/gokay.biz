import { defineContentConfig, defineCollection } from "@nuxt/content";
import { publicationIndex } from "./config/publication";
import { z } from "zod";
import dayjs from "dayjs";
import utc from "dayjs/plugin/utc";
import timezone from "dayjs/plugin/timezone";

// Configure dayjs with required plugins
const configureDayjs = (): typeof dayjs => {
  dayjs.extend(utc);
  dayjs.extend(timezone);
  return dayjs;
};

// Initialize configured dayjs
const configuredDayjs = configureDayjs();

// Generate ISO string with timezone
const createTimestamp = (tz?: string): string =>
  configuredDayjs()
    .tz(tz ?? process.env.NUXT_PUBLIC_TIMEZONE)
    .toISOString();

// Curried function for timestamp creation
const nowISOString = (): string => createTimestamp();

// Keep ISO timestamps as validated text: Content's JSON Schema date-time mapping
// normalizes them into SQLite's second-precision datetime representation.
const utcTimestamp = z.iso.datetime({ offset: true });
const isoDateTimeSchema = z.string().refine(
  (value) => utcTimestamp.safeParse(value).success,
  "Expected an ISO 8601 timestamp with timezone",
);

// Immutable default values
export const defaultValues = {
  createdAt: nowISOString,
  tags: () => [],
  related: () => [],
  featured: false,
} as const;

const publicationSchema = z.enum(["draft", "published"]).optional();
const httpsUrlSchema = z.string().url().refine((value) => value.startsWith("https://"), "Expected an HTTPS URL");
const imagePathSchema = z.string().min(1).refine((value) => /^\/(?!\/)/.test(value) || value.startsWith("https://"), "Expected a local image path");

export const PostSchema = z.object({
  title: z.string().min(1, "Title must not be empty"),
  description: z.string().min(1, "Description must not be empty"),
  rawbody: z.string(),
  publication: publicationSchema,
  writtenAt: z.string().refine(value => z.iso.date().safeParse(value).success || utcTimestamp.safeParse(value).success).optional(),
  createdAt: isoDateTimeSchema.optional(),
  updatedAt: isoDateTimeSchema.optional(),
  url: httpsUrlSchema.optional(),
  sourceLabel: z.string().min(1).optional(),
  linkLabel: z.string().min(1).optional(),
  category: z.string().min(1).optional(),
  tags: z.array(z.string()).default(defaultValues.tags()),
  related: z.array(z.string()).default(defaultValues.related()),
  thumbnail: imagePathSchema.optional(),
  thumbnailAlt: z.string().optional(),
  gallery: z.array(z.object({ image: imagePathSchema, alt: z.string(), caption: z.string().optional() })).optional(),
  featured: z.boolean().default(defaultValues.featured),
});

export const PageSchema = z.object({
  title: z.string().min(1, "Title must not be empty"),
  description: z.string().min(1, "Description must not be empty"),
  createdAt: isoDateTimeSchema.optional(),
  updatedAt: isoDateTimeSchema.optional(),
  desk: z.array(z.object({
    label: z.string().min(1),
    value: z.string().min(1),
  })).optional(),
  reuse: z.object({
    message: z.string().min(1),
    url: z.string().url(),
  }).optional(),
  cv: z.object({
    projectGroups: z.array(z.object({
      title: z.string().min(1),
      projectIds: z.array(z.string().min(1)),
      entries: z.array(z.object({
        title: z.string().min(1),
        description: z.string().min(1),
        links: z.array(z.object({ title: z.string().min(1), url: z.string().url() })).optional(),
      })).optional(),
    })),
    sections: z.object({
      experience: z.string().min(1),
      tools: z.string().min(1),
      education: z.string().min(1),
    }),
    experience: z.array(z.object({
      title: z.string().min(1),
      dates: z.string().min(1),
      details: z.array(z.string().min(1)),
      researchIds: z.array(z.string().min(1)).optional(),
    })),
    languages: z.array(z.string().min(1)),
    tools: z.array(z.string().min(1)),
    education: z.object({ institution: z.string().min(1), location: z.string().min(1), dates: z.string().min(1), program: z.string().min(1) }),
  }).optional(),
});

export const ProfileSchema = z.object({
  name: z.string().min(1),
  role: z.string().min(1),
  website: z.string().url(),
  github: z.string().url(),
  linkedin: z.string().url(),
  email: z.string().url(),
});

// Schema definitions with enums
const ProjectStatusEnum = z.enum(["active", "completed", "maintained"]);
const ProjectLinkTypeEnum = z.enum([
  "github",
  "live",
  "demo",
  "paper",
  "contact",
  "case-study",
  "docs",
]);

// Composed project schema
export const ProjectSchema = z.object({
  title: z.string().min(1, "Title is missing"),
  description: z.string().min(1, "Project needs a description"),
  techs: z.array(z.string()).min(1, "Please provide at least one tech"),
  status: ProjectStatusEnum.optional(),
  publication: publicationSchema,
  category: z.string().min(1),
  order: z.number().int().positive(),
  summary: z.string().min(1).optional(),
  cvSummary: z.string().min(1).optional(),
  featured: z.number().int().positive().optional(),
  links: z.array(z.object({
    type: ProjectLinkTypeEnum,
    year: z.number().int().min(1000).max(9999).optional(),
    url: z.string().refine((url) => (url.startsWith("/") && !url.startsWith("//")) || (url.startsWith("https://") && z.url().safeParse(url).success), "Expected an internal path or HTTPS URL"),
  })).default([]),
});

// Type exports derived from schemas (single source of truth)
export type ProjectStatus = z.infer<typeof ProjectStatusEnum>;
export type ProjectCategory = string;
export type ProjectLinkType = z.infer<typeof ProjectLinkTypeEnum>;
export type ProjectLink = {
  type: ProjectLinkType;
  url: string;
  year?: number;
};

// Content configuration
const contentConfig = {
  collections: {
    pages: defineCollection({
      type: "page",
      source: "pages/*.md",
      schema: PageSchema,
    }),
    home: defineCollection({
      type: "page",
      source: "index.md",
      schema: PageSchema,
    }),
    posts: defineCollection({
      type: "page",
      source: { include: "blog/*.md", exclude: publicationIndex("blog").exclude },
      schema: PostSchema,
    }),
    projects: defineCollection({
      type: "data",
      source: { include: "projects/*.yml", exclude: publicationIndex("projects").exclude },
      schema: ProjectSchema,
    }),
    profile: defineCollection({
      type: "data",
      source: "profile.yml",
      schema: ProfileSchema,
    }),
  },
};

export default defineContentConfig(contentConfig);
