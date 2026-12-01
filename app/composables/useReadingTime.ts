type MarkdownString = string;

type WordCount = number;
type ImageCount = number;

const cleanMarkdown = (markdown: MarkdownString): MarkdownString =>
  markdown
    .normalize("NFKC")
    .replace(/`{1,3}[\s\S]*?`{1,3}/g, "")
    .replace(/!\[.*?\]\(.*?\)/g, "")
    .replace(/[#>*_~[\]]/g, "");

const countWords = (text: MarkdownString): WordCount =>
  text.trim().split(/\s+/).filter(Boolean).length;

const countImages = (markdown: MarkdownString): ImageCount =>
  markdown.match(/!\[.*?\]\(.*?\)/g)?.length ?? 0;

const formatReadingTime = (minutes: number, seconds: number): string =>
  minutes === 0 && seconds === 0
    ? "<1 min"
    : minutes === 0
      ? `${seconds} sec`
      : seconds === 0
        ? `${minutes} min`
        : `${minutes} min ${seconds} sec`;

export const useReadingTime = () => (markdown: unknown, wpm = 200): string => {
  if (typeof markdown !== "string") throw new TypeError("Expected string input");
  const totalSeconds = Math.ceil((countWords(cleanMarkdown(markdown)) / wpm) * 60 + countImages(markdown) * 13);
  return formatReadingTime(Math.floor(totalSeconds / 60), totalSeconds % 60);
};
