import type { SearchFilters } from './search.ts';

export interface SearchState extends SearchFilters {
  query: string;
}

function selections(values: string[]): Set<string> {
  return new Set(values.map((value) => value.trim()).filter(Boolean));
}

export function parseSearchParams(
  params: URLSearchParams,
  choices: Pick<SearchFilters, 'categories' | 'tags'>,
): SearchState {
  const categories = selections(params.getAll('category'));
  const tags = selections(params.getAll('tag'));
  const favorite = params.get('favorite')?.trim().toLowerCase() ?? '';

  return {
    query: params.get('q')?.trim() ?? '',
    favorite: ['true', '1', 'on', 'yes'].includes(favorite),
    // Match the published checkboxes exactly, in form order, even for old links.
    categories: choices.categories.filter((value) => categories.has(value)),
    tags: choices.tags.filter((value) => tags.has(value)),
  };
}

export function buildSearchUrl(href: string, state: SearchState): URL {
  const url = new URL(href);
  const params = url.searchParams;
  for (const key of ['q', 'favorite', 'category', 'tag']) params.delete(key);

  const query = state.query.trim();
  if (query) params.set('q', query);
  if (state.favorite) params.set('favorite', 'true');
  for (const category of selections(state.categories)) params.append('category', category);
  for (const tag of selections(state.tags)) params.append('tag', tag);
  return url;
}

export type SearchAction = 'typing' | 'submit' | 'change' | 'restore';

// Keep one editable entry per query. Submitting flushes any pending keystrokes
// into that entry, while changing filters or clearing starts a separate one.
export function planSearchUpdate(
  href: string,
  state: SearchState,
  action: SearchAction,
  editing: boolean,
) {
  const url = action === 'restore' ? undefined : buildSearchUrl(href, state);
  const changed = url !== undefined && url.href !== href;
  const method = editing && action !== 'change' ? 'replaceState' : 'pushState';
  return {
    url,
    method: changed ? method : undefined,
    editing: action === 'typing' && (editing || changed),
  } as const;
}
