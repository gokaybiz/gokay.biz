// Decap controls use Immutable values. Keep those details here, not in the
// repository format: categories are strings and tags are arrays of strings.
const { createClass, h } = window;
const controls = new Map();
const asArray = value => value?.toArray?.() ?? value ?? [];
const buttonStyle = { padding: '7px 10px', color: '#124c57', background: '#e5f4f4', borderRadius: '4px', cursor: 'pointer' };
const inputStyle = { padding: '9px', border: '1px solid #879ba0', borderRadius: '4px', flex: 1, minWidth: 0 };
const rowStyle = { display: 'flex', gap: '8px', marginTop: '6px' };

function addRow(control, label, add) {
  const submit = () => {
    const name = control.state.name.trim();
    if (!name) return;
    add(name);
    control.setState({ name: '' });
  };
  return h('div', { style: rowStyle },
    h('input', { style: inputStyle, placeholder: `New ${label}`, 'aria-label': `New ${label}`, value: control.state.name,
      onChange: e => control.setState({ name: e.target.value }),
      onKeyDown: e => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); submit(); } },
    }),
    h('button', { type: 'button', style: buttonStyle, onClick: submit }, `Add ${label}`));
}

const labels = { tags: 'tag', postCategories: 'blog category', projectCategories: 'project category' };

export function registerChoices(CMS, request) {
  const Select = CMS.getWidget('select').control;
  let pending;
  function refresh() {
    pending ??= request('choices').finally(() => { pending = null; });
    return pending;
  }
  CMS.registerWidget('shared-choice', createClass({
    getInitialState() { return { name: '', options: [] }; },
    componentDidMount() {
      this.key = this.props.field.get('choices');
      this.additions = new Set();
      controls.set(this.key, this);
      window.addEventListener('focus', this.load);
      this.load();
    },
    componentWillUnmount() {
      controls.delete(this.key);
      window.removeEventListener('focus', this.load);
    },
    async load() {
      try {
        const options = (await refresh())[this.key];
        if (controls.get(this.key) === this) this.setState({ options, error: '' });
      } catch (e) { this.setState({ error: e.message }); }
    },
    render() {
      const { field, value, onChange } = this.props;
      const multiple = field.get('multiple');
      const current = multiple ? asArray(value) : value ? [value] : [];
      const options = field.get('options').clear().push(...new Set([...this.state.options, ...current]));
      return h('div', null,
        h(Select, { ...this.props, field: field.set('options', options) }),
        this.state.error && h('p', { role: 'alert' }, this.state.error),
        addRow(this, labels[field.get('choices')], name => {
          const existing = options.find(item => item.toLowerCase() === name.toLowerCase());
          const next = existing ?? name;
          if (!existing) this.additions.add(next);
          onChange(multiple ? options.clear().push(...new Set([...current, next])) : next);
        }));
    },
  }));

  CMS.registerWidget('choice-list', createClass({
    getInitialState() { return { name: '' }; },
    componentDidMount() {
      this.key = this.props.field.get('name');
      this.rows = asArray(this.props.value).map(name => ({ original: name }));
      this.removals = new Set();
      controls.set(this.key, this);
    },
    componentWillUnmount() { controls.delete(this.key); },
    render() {
      const { field, value, onChange } = this.props;
      const list = asArray(value);
      const change = items => onChange(field.toList().clear().push(...items));
      const label = labels[field.get('name')];
      return h('div', null,
        ...list.map((name, i) => h('div', { key: i, style: rowStyle },
          h('input', { style: inputStyle, 'aria-label': `Edit ${label} ${i + 1}`, value: name,
            onChange: e => change(list.with(i, e.target.value)) }),
          h('button', { type: 'button', style: buttonStyle, 'aria-label': `Remove ${label} ${name}`, onClick: () => {
            const row = this.rows[i];
            if (row?.original) this.removals.add(row.original);
            this.rows = this.rows.toSpliced(i, 1);
            change(list.toSpliced(i, 1));
          } }, 'Remove'))),
        addRow(this, label, name => {
          this.rows = [...this.rows, { original: null }];
          change([...list, name]);
        }));
    },
  }));
}

export function choiceEdits(approved = {}) {
  const additions = { ...approved }, renames = {}, removals = {};
  for (const [key, control] of controls) {
    if (control.additions) additions[key] = [...new Set([...(approved[key] ?? []), ...control.additions])];
    if (control.rows) {
      const list = asArray(control.props.value);
      renames[key] = control.rows.flatMap(({ original }, i) => original && original !== list[i] ? [[original, list[i]]] : []);
      removals[key] = [...control.removals];
    }
  }
  return { additions, renames, removals };
}

export function hasPendingChoice(key) {
  const control = controls.get(key);
  return Boolean(control && typeof control.state?.name === 'string' && control.state.name.trim());
}

export function refreshChoices(savedHere) {
  for (const control of controls.values()) {
    if (savedHere && control.rows) {
      control.rows = asArray(control.props.value).map(name => ({ original: name }));
      control.removals.clear();
    }
    if (savedHere) control.additions?.clear();
    control.load?.();
  }
}

export function confirmRemoval({ id, removals }) {
  return new Promise(resolve => {
    const dialog = document.createElement('dialog');
    dialog.style.cssText = 'max-width:min(90vw,540px);padding:24px;border-radius:8px;line-height:1.6';
    const form = document.createElement('form');
    form.method = 'dialog';
    dialog.append(form);
    const heading = document.createElement('h2');
    heading.textContent = 'Remove categories or tags in use?';
    form.append(heading);
    const inputs = removals.map(({ key, name, count, replacements }) => {
      const line = document.createElement('p');
      line.textContent = `Remove ${labels[key]} “${name}” from ${count} ${count === 1 ? 'entry' : 'entries'}.`;
      form.append(line);
      if (!replacements.length) return null;
      const select = document.createElement('select');
      select.setAttribute('aria-label', `Replacement for ${name}`);
      select.required = true;
      select.add(new Option('Choose a replacement…', ''));
      for (const choice of replacements) select.add(new Option(choice, choice));
      form.append(select);
      return select;
    });
    for (const label of ['Cancel', 'Confirm removal']) {
      const button = document.createElement('button');
      button.textContent = button.value = label;
      button.formNoValidate = label === 'Cancel';
      Object.assign(button.style, buttonStyle, { margin: '12px 8px 0 0' });
      form.append(button);
    }
    dialog.onclose = () => {
      dialog.remove();
      resolve(dialog.returnValue === 'Confirm removal' ? { id, replacements: inputs.map(input => input?.value) } : null);
    };
    document.body.append(dialog);
    dialog.showModal();
  });
}
