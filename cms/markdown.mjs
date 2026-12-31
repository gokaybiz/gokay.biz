// Shared by the draft reviewer and checkout validation. "Metadata:" and
// "data: some text" are prose, but a scheme in a link destination is not.
export function hasUnsafeUrl(text) {
  return /\b(?:javascript|vbscript|data)\s*:(?=\S)/i.test(text)
    || /(?:\]\s*[(:]|[=<])\s*["']?(?:javascript|vbscript|data)\s*:/i.test(text);
}

export function safeMarkdown(body) {
  const prose = body.replace(/^```[^\n]*\n[\s\S]*?^```\s*$/gm, '').replace(/`[^`\n]+`/g, '')
    .replace(/<SocialLinks\s*\/>|<span (?:id="where-to-find-me"|class="social-prompt")>|<\/span>/g, '');
  return !hasUnsafeUrl(prose) && !/<\/?[a-z][^>]*>|\{\{|^\s*::[\w-]|\{[^}]*?(?:@|v-|on\w+\s*=)/im.test(prose);
}
