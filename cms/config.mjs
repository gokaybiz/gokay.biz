export const config = {
  backend: { name: 'checkout' },
  editor: { assistant: { instructions: 'Keep the author’s voice and language unless asked to translate. Prefer concrete details to promotional claims.' } },
  load_config_file: false,
  show_preview_links: false,
  slug: { encoding: 'ascii', clean_accents: true },
  media_folder: 'public/uploads',
  public_folder: '/uploads',
  site_url: 'http://localhost:3000',
  collections: [
    {
      name: 'posts',
      label: 'Posts',
      editor: { assistant: { instructions: 'Lead with the main point. Keep technical terms, commands and code examples accurate.' } },
      label_singular: 'Post',
      folder: 'content/blog',
      create: true,
      delete: false,
      slug: '{{slug}}',
      extension: 'md',
      format: 'frontmatter',
      fields: [
        { name: 'title', label: 'Title', widget: 'string', required: true },
        { name: 'description', label: 'Description', widget: 'text', required: true },
        { name: 'publication', label: 'Publication', widget: 'select', hint: 'Drafts stay out of site builds. Saving never commits or deploys.', options: ['draft', 'published'], default: 'draft', required: true },
        { name: 'featured', label: 'Featured', widget: 'boolean', required: false },
        { name: 'writtenAt', label: 'Written at', widget: 'datetime', required: false, date_format: 'YYYY-MM-DD', time_format: false, format: 'YYYY-MM-DD', default: '' },
        { name: 'createdAt', label: 'Published at', widget: 'datetime', required: false, date_format: 'YYYY-MM-DD', time_format: 'HH:mm:ss.SSS[Z]', picker_utc: true, default: '' },
        { name: 'updatedAt', label: 'Updated at', widget: 'datetime', required: false, date_format: 'YYYY-MM-DD', time_format: 'HH:mm:ss.SSS[Z]', picker_utc: true, default: '' },
        { name: 'category', label: 'Category', widget: 'shared-choice', choices: 'postCategories', options: [], required: false },
        { name: 'tags', label: 'Tags', widget: 'shared-choice', choices: 'tags', options: [], multiple: true, required: false },
        { name: 'related', label: 'Related posts', widget: 'relation', collection: 'posts', value_field: '{{slug}}', search_fields: ['title'], display_fields: ['title'], multiple: true, required: false },
        { name: 'thumbnail', label: 'Thumbnail', widget: 'image', choose_url: false, required: false },
        { name: 'thumbnailAlt', label: 'Thumbnail alt text', widget: 'string', required: false },
        { name: 'url', label: 'External URL', widget: 'string', hint: 'HTTPS only. Listings and RSS link directly here instead of creating a local page.', pattern: ['^https://[^\\s]+$', 'Enter an HTTPS URL'], required: false },
        { name: 'sourceLabel', label: 'Source label', widget: 'string', required: false },
        { name: 'linkLabel', label: 'Link label', widget: 'string', required: false },
        { name: 'gallery', label: 'Gallery', widget: 'list', summary: '{{fields.image}} — {{fields.alt}}', required: false, fields: [
          { name: 'image', label: 'Image', widget: 'image', choose_url: false, required: true },
          { name: 'alt', label: 'Alt text', widget: 'string', required: true },
          { name: 'caption', label: 'Caption', widget: 'string', required: false },
        ] },
        { name: 'body', label: 'Body', widget: 'markdown', required: false, modes: ['raw', 'rich_text'] },
      ],
      summary: '{{title}} — {{publication}}',
      sortable_fields: ['title', 'createdAt', 'updatedAt', 'publication'],
      view_filters: [
        { label: 'Drafts', field: 'publication', pattern: '^draft$' },
        { label: 'Published', field: 'publication', pattern: '^published$' },
      ],
    },
    {
      name: 'projects',
      label: 'Projects',
      editor: { assistant: { instructions: 'Explain what the project does and who it helps. Distinguish working features from planned work.' } },
      label_singular: 'Project',
      folder: 'content/projects',
      create: true,
      delete: false,
      slug: '{{slug}}',
      extension: 'yml',
      format: 'yaml',
      fields: [
        { name: 'title', label: 'Title', widget: 'string', required: true },
        { name: 'publication', label: 'Publication', widget: 'select', hint: 'Drafts stay out of site builds. Saving never commits or deploys.', options: ['draft', 'published'], default: 'draft', required: true },
        { name: 'description', label: 'Description', widget: 'text', required: true },
        { name: 'summary', label: 'Summary', widget: 'text', required: false },
        { name: 'cvSummary', label: 'CV summary', widget: 'text', required: false },
        { name: 'techs', label: 'Technologies', widget: 'list', required: true, hint: 'Separate technology names with commas.' },
        { name: 'status', label: 'Lifecycle status', widget: 'select', options: ['active', 'completed', 'maintained'], required: false },
        { name: 'category', label: 'Category', widget: 'shared-choice', choices: 'projectCategories', options: [], required: true },
        { name: 'order', label: 'Order', widget: 'number', value_type: 'int', min: 1, required: true },
        { name: 'featured', label: 'Featured order', widget: 'number', value_type: 'int', min: 1, required: false },
        { name: 'links', label: 'Links', widget: 'list', required: false, fields: [
          { name: 'type', label: 'Type', widget: 'select', options: ['github', 'live', 'demo', 'paper', 'contact', 'case-study', 'docs'], required: true },
          { name: 'url', label: 'URL', widget: 'string', required: true },
          { name: 'year', label: 'Year', widget: 'number', value_type: 'int', min: 1000, max: 9999, required: false },
        ] },
      ],
      summary: '{{title}} — {{publication}}',
      sortable_fields: ['title', 'order', 'category', 'status', 'publication'],
      view_filters: [
        { label: 'Drafts', field: 'publication', pattern: '^draft$' },
        { label: 'Published', field: 'publication', pattern: '^published$' },
      ],
    },
    {
      name: 'home', label: 'Home', files: [{ name: 'home', label: 'Home page', file: 'content/index.md', fields: [
        { name: 'title', label: 'Title', widget: 'string', required: true },
        { name: 'description', label: 'Description', widget: 'text', required: true },
        { name: 'createdAt', label: 'Created at', widget: 'datetime', required: false, picker_utc: true, default: '' },
        { name: 'updatedAt', label: 'Updated at', widget: 'datetime', required: false, picker_utc: true, default: '' },
        { name: 'body', label: 'Body', widget: 'markdown', required: false, modes: ['raw', 'rich_text'] },
      ] }], delete: false,
    },
    {
      name: 'pages', label: 'Pages',
      editor: { assistant: { instructions: 'Keep page headings and anchor targets stable. Use first person for personal prose.' } },
      files: [
        {
          name: 'about', label: 'About', file: 'content/pages/about.md',
          editor: { assistant: { instructions: 'Keep the introduction conversational. Preserve the reuse terms and attribution example.' } },
          fields: [
            { name: 'title', label: 'Title', widget: 'string', required: true }, { name: 'description', label: 'Description', widget: 'text', required: true },
            { name: 'createdAt', label: 'Created at', widget: 'datetime', required: false, picker_utc: true, default: '' }, { name: 'updatedAt', label: 'Updated at', widget: 'datetime', required: false, picker_utc: true, default: '' },
            { name: 'desk', label: 'Desk', widget: 'list', summary: '{{fields.label}}: {{fields.value}}', required: false, fields: [{ name: 'label', label: 'Label', widget: 'string' }, { name: 'value', label: 'Value', widget: 'string' }] },
            { name: 'reuse', label: 'Reuse', widget: 'object', required: false, fields: [{ name: 'message', label: 'Message', widget: 'text' }, { name: 'url', label: 'URL', widget: 'string' }] },
            { name: 'body', label: 'Body', widget: 'markdown', required: false, modes: ['raw'] },
          ],
        },
        {
          name: 'contact', label: 'Contact', file: 'content/pages/contact.md',
          editor: { assistant: { instructions: 'Keep the invitation short and preserve the existing contact options and <SocialLinks/> component.' } },
          fields: [
            { name: 'title', label: 'Title', widget: 'string', required: true }, { name: 'description', label: 'Description', widget: 'text', required: true },
            { name: 'createdAt', label: 'Created at', widget: 'datetime', required: false, picker_utc: true, default: '' }, { name: 'updatedAt', label: 'Updated at', widget: 'datetime', required: false, picker_utc: true, default: '' },
            { name: 'body', label: 'Body', widget: 'markdown', required: false, modes: ['raw'] },
          ],
        },
        {
          name: 'cv', label: 'CV', file: 'content/pages/cv.md',
          editor: { assistant: { instructions: 'Use concise résumé wording. Preserve job titles, dates, qualifications and publication titles. Never infer achievements or metrics.' } },
          fields: [
            { name: 'title', label: 'Title', widget: 'string', required: true }, { name: 'description', label: 'Description', widget: 'text', required: true },
            { name: 'createdAt', label: 'Created at', widget: 'datetime', required: false, picker_utc: true, default: '' }, { name: 'updatedAt', label: 'Updated at', widget: 'datetime', required: false, picker_utc: true, default: '' },
            { name: 'cv', label: 'CV data', widget: 'object', fields: [
              { name: 'projectGroups', label: 'Project groups', widget: 'list', summary: '{{fields.title}}', fields: [
                { name: 'title', label: 'Title', widget: 'string' },
                { name: 'projectIds', label: 'Projects', widget: 'relation', collection: 'projects', value_field: '{{slug}}', search_fields: ['title'], display_fields: ['title'], multiple: true },
                { name: 'entries', label: 'Other entries', widget: 'list', summary: '{{fields.title}}', required: false, fields: [{ name: 'title', label: 'Title', widget: 'string' }, { name: 'description', label: 'Description', widget: 'text' }, { name: 'links', label: 'Links', widget: 'list', required: false, fields: [{ name: 'title', label: 'Title', widget: 'string' }, { name: 'url', label: 'URL', widget: 'string' }] }] },
              ] },
              { name: 'sections', label: 'Section labels', widget: 'object', fields: [{ name: 'experience', label: 'Experience', widget: 'string' }, { name: 'tools', label: 'Tools', widget: 'string' }, { name: 'education', label: 'Education', widget: 'string' }] },
              { name: 'experience', label: 'Experience', widget: 'list', summary: '{{fields.title}} — {{fields.dates}}', fields: [{ name: 'title', label: 'Title', widget: 'string' }, { name: 'dates', label: 'Dates', widget: 'string' }, { name: 'details', label: 'Details', widget: 'list', field: { name: 'detail', label: 'Detail', widget: 'text' }, required: false }, { name: 'researchIds', label: 'Research projects', widget: 'relation', collection: 'projects', value_field: '{{slug}}', search_fields: ['title'], display_fields: ['title'], multiple: true, required: false }] },
              { name: 'languages', label: 'Languages', widget: 'list' }, { name: 'tools', label: 'Tools', widget: 'list' },
              { name: 'education', label: 'Education', widget: 'object', fields: [{ name: 'institution', label: 'Institution', widget: 'string' }, { name: 'location', label: 'Location', widget: 'string' }, { name: 'dates', label: 'Dates', widget: 'string' }, { name: 'program', label: 'Program', widget: 'text' }] },
            ] },
            { name: 'body', label: 'Body', widget: 'markdown', required: false, modes: ['raw', 'rich_text'] },
          ],
        },
      ], delete: false,
    },
    { name: 'profile', label: 'Profile', files: [{ name: 'profile', label: 'Profile', file: 'content/profile.yml', fields: [
      { name: 'name', label: 'Name', widget: 'string', required: true }, { name: 'role', label: 'Role', widget: 'string', required: true },
      { name: 'website', label: 'Website', widget: 'string', required: true }, { name: 'github', label: 'GitHub', widget: 'string', required: true },
      { name: 'linkedin', label: 'LinkedIn', widget: 'string', required: true }, { name: 'email', label: 'Email URL', widget: 'string', required: true },
    ] }], delete: false },
    { name: 'settings', label: 'Settings', files: [
      { name: 'site', label: 'Site and homepage', file: 'settings/site.yml', fields: [
        { name: 'siteName', label: 'Site name', widget: 'string' },
        { name: 'homeTitle', label: 'Homepage browser title', widget: 'string' },
        { name: 'homeDescription', label: 'Homepage search description', widget: 'text' },
        { name: 'location', label: 'Display location', widget: 'string' },
        { name: 'timezone', label: 'Time zone', widget: 'string', hint: 'Use an IANA zone such as Europe/Stockholm.' },
        { name: 'activities', label: 'Currently', widget: 'list', field: { name: 'activity', label: 'Activity', widget: 'string' } },
      ] },
      { name: 'taxonomy', label: 'Categories & Tags', file: 'settings/taxonomy.yml', fields: [
      { name: 'projectCategories', label: 'Project categories', widget: 'choice-list', required: false },
      { name: 'postCategories', label: 'Blog categories', widget: 'choice-list', required: false },
      { name: 'tags', label: 'Blog tags', widget: 'choice-list', required: false },
    ] }], delete: false },
    { name: 'media', summary: '{{title}} — {{tags}}', label: 'Media metadata', label_singular: 'Media item', folder: 'settings/media', create: true, delete: false, slug: '{{slug}}', extension: 'yml', format: 'yaml', fields: [
      { name: 'title', label: 'Title', widget: 'string', required: true }, { name: 'image', label: 'Image', widget: 'image', choose_url: false, required: true },
      { name: 'alt', label: 'Alt text', widget: 'string', required: false }, { name: 'description', label: 'Description', widget: 'text', required: false },
      { name: 'caption', label: 'Caption', widget: 'text', required: false }, { name: 'credit', label: 'Credit', widget: 'string', required: false },
      { name: 'creator', label: 'Creator', widget: 'string', required: false }, { name: 'sourceUrl', label: 'Source URL', widget: 'string', required: false },
      { name: 'copyright', label: 'Copyright', widget: 'string', required: false }, { name: 'license', label: 'License', widget: 'string', required: false },
      { name: 'tags', label: 'Internal tags', widget: 'list', required: false },
      { name: 'focalX', label: 'Focal point X (%)', widget: 'number', value_type: 'int', min: 0, max: 100, required: false },
      { name: 'focalY', label: 'Focal point Y (%)', widget: 'number', value_type: 'int', min: 0, max: 100, required: false },
    ] },
  ],
};

// The settings preview and the server use the same scope rules. Never take
// instructions from the entry's editable data or use its path to read a file.
export function writingGuidance(entry) {
  const collection = config.collections.find(c => c.name === entry?.collection);
  const file = collection?.files?.find(f => f.file === entry.path);
  return [['Site', config], ['Collection', collection], ['File', file]].flatMap(([scope, source]) => {
    const rule = source?.editor?.assistant?.instructions;
    return typeof rule === 'string' && rule.trim() ? [`${scope} instructions: ${rule.trim()}`] : [];
  });
}
