export const resolveVscoUsername = (...candidates: Array<string | undefined | null>): string =>
    candidates.map((candidate) => candidate?.trim()).find((candidate) => candidate) ?? "gokaybiz";
