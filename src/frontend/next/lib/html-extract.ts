export type ExtractedField = {
  tag: 'input' | 'textarea' | 'select';
  type?: string;
  name?: string;
  value?: string;
  placeholder?: string;
  label?: string;
  required?: boolean;
  options?: { value: string; label: string; selected?: boolean }[];
};

export type ExtractedForm = {
  action: string;
  method: string;
  title: string;
  fields: ExtractedField[];
  submitLabel: string;
};

export type ExtractedLink = { href: string; label: string };
export type ExtractedPage = {
  title: string;
  heading: string;
  summary: string;
  forms: ExtractedForm[];
  links: ExtractedLink[];
  cards: string[];
};

function decodeEntities(input: string) {
  return input
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

export function stripTags(input: string) {
  return decodeEntities(input.replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<style[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, ' '));
}

function attrs(tag: string) {
  const result: Record<string, string> = {};
  for (const match of tag.matchAll(/\s([a-zA-Z_:][-a-zA-Z0-9_:.]*)=(?:["']([^"']*)["']|([^\s>]+))/g)) {
    result[match[1]] = decodeEntities(match[2] || match[3] || '');
  }
  return result;
}

function attr(tag: string, name: string) {
  return attrs(tag)[name] || '';
}

function hasAttr(tag: string, name: string) {
  return new RegExp(`\\s${name}(?:\\s|=|>)`, 'i').test(tag);
}

function findNearbyLabel(formHtml: string, fieldName: string) {
  if (!fieldName) return '';
  const labelRe = new RegExp(`<label[^>]*>[\\s\\S]*?(?:name=["']${fieldName}["']|id=["']${fieldName}["'])[\\s\\S]*?<\\/label>`, 'i');
  const match = formHtml.match(labelRe);
  if (!match) return '';
  return stripTags(match[0]).replace(/[*：:]+$/g, '').trim().slice(0, 40);
}

function fieldKey(field: ExtractedField) {
  return `${field.tag}:${field.name || ''}:${field.value || ''}:${field.placeholder || ''}`;
}

function extractFields(formHtml: string): ExtractedField[] {
  const fields: ExtractedField[] = [];
  const pushField = (field: ExtractedField) => {
    if (fields.some((existing) => fieldKey(existing) === fieldKey(field))) return;
    fields.push(field);
  };
  for (const match of formHtml.matchAll(/<input\b[^>]*>/gi)) {
    const tag = match[0];
    const type = (attr(tag, 'type') || 'text').toLowerCase();
    if (['submit', 'button', 'reset', 'image'].includes(type)) continue;
    const name = attr(tag, 'name');
    if (!name) continue;
    pushField({ tag: 'input', type, name, value: attr(tag, 'value'), placeholder: attr(tag, 'placeholder'), label: findNearbyLabel(formHtml, name), required: hasAttr(tag, 'required') });
  }
  for (const match of formHtml.matchAll(/<textarea\b([^>]*)>([\s\S]*?)<\/textarea>/gi)) {
    const tag = match[0];
    const name = attr(tag, 'name');
    if (!name) continue;
    pushField({ tag: 'textarea', name, value: stripTags(match[2]), placeholder: attr(tag, 'placeholder'), label: findNearbyLabel(formHtml, name), required: hasAttr(tag, 'required') });
  }
  for (const match of formHtml.matchAll(/<select\b([^>]*)>([\s\S]*?)<\/select>/gi)) {
    const tag = match[0];
    const name = attr(tag, 'name');
    if (!name) continue;
    const options = [...match[2].matchAll(/<option\b([^>]*)>([\s\S]*?)<\/option>/gi)].map((option) => ({ value: attr(option[0], 'value') || stripTags(option[2]), label: stripTags(option[2]), selected: hasAttr(option[0], 'selected') }));
    pushField({ tag: 'select', name, value: options.find((option) => option.selected)?.value || options[0]?.value || '', label: findNearbyLabel(formHtml, name), required: hasAttr(tag, 'required'), options });
  }
  return fields;
}

export function extractPage(html: string): ExtractedPage {
  const title = stripTags(html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] || '楼阁').replace(/\s+-\s+楼阁$/, '') || '楼阁';
  const heading = stripTags(html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i)?.[1] || title) || title;
  const paragraphs = [...html.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/gi)].map((m) => stripTags(m[1])).filter(Boolean);
  const summary = paragraphs.find((p) => p.length > 10) || '在这里继续你的角色、对话与故事。';
  const forms = [...html.matchAll(/<form\b[^>]*>[\s\S]*?<\/form>/gi)].slice(0, 18).map((m, index) => {
    const form = m[0];
    const submit = stripTags(form.match(/<button\b[^>]*type=["']submit["'][^>]*>([\s\S]*?)<\/button>/i)?.[1] || form.match(/<button\b[^>]*>([\s\S]*?)<\/button>/i)?.[1] || '提交');
    const fields = extractFields(form);
    const formText = stripTags(form).slice(0, 80);
    return { action: attr(form, 'action') || '', method: (attr(form, 'method') || 'GET').toUpperCase(), title: formText || `操作 ${index + 1}`, fields, submitLabel: submit || '提交' };
  });
  const links = [...html.matchAll(/<a\b[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi)]
    .map((m) => ({ href: decodeEntities(m[1]), label: stripTags(m[2]) }))
    .filter((l) => l.href && l.label && !l.href.startsWith('#') && !l.href.startsWith('javascript:'))
    .filter((l, i, arr) => arr.findIndex((x) => x.href === l.href && x.label === l.label) === i)
    .slice(0, 40);
  const cards = [...new Set([...html.matchAll(/<(?:article|li|section|div)\b[^>]*class=["'][^"']*(?:card|item|ticket|conversation|character|admin)[^"']*["'][^>]*>([\s\S]*?)<\/(?:article|li|section|div)>/gi)].map((m) => stripTags(m[0])).filter((text) => text.length > 20 && text.length < 600))].slice(0, 40);
  return { title, heading, summary, forms, links, cards };
}
