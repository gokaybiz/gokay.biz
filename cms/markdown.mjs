// Shared by the draft reviewer and the final checkout validation. A prose
// sentence ending in “data:” before a fenced example isn't a data URL.
export function safeMarkdown(body) {
  const prose = body.replace(/\bdata:(?=[ \t]*\r?\n```)/gi, 'data')
    .replace(/^```[^\n]*\n[\s\S]*?^```\s*$/gm, '').replace(/`[^`\n]+`/g, '')
    .replace(/<SocialLinks\s*\/>|<span (?:id="where-to-find-me"|class="social-prompt")>|<\/span>/g, '');
  return !/<\/?[a-z][^>]*>|\{\{|^\s*::[\w-]|(?:javascript|vbscript|data)\s*:|\{[^}]*?(?:@|v-|on\w+\s*=)/im.test(prose);
}
