import MiniSearch, { type SearchResult } from 'minisearch';
import {
  matchesSearchFilters,
  recipeSearchOptions,
  searchIndexOptions,
  type SearchDocument,
  type StoredSearchResult,
} from '../lib/search';
import {
  parseSearchParams,
  planSearchUpdate,
  type SearchAction,
  type SearchState,
} from '../lib/search-params';

const RESULT_LIMIT = 20;
const DEBOUNCE_MS = 160;

async function loadIndex(): Promise<MiniSearch<SearchDocument>> {
  const response = await fetch('/search/index.json', {
    headers: { Accept: 'application/json' },
    signal: globalThis.AbortSignal?.timeout?.(20_000),
  });
  if (!response.ok) throw new Error(`Search index request failed (${response.status}).`);
  const index = MiniSearch.loadJSON<SearchDocument>(await response.text(), searchIndexOptions);
  if (!Number.isSafeInteger(index.documentCount) || index.documentCount < 1) {
    throw new Error('Search index is empty or malformed.');
  }
  return index;
}

function initializeRecipeSearch(): void {
  const form = document.querySelector<HTMLFormElement>('[data-recipe-search]');
  if (!form) return;

  const queryInput = form.querySelector<HTMLInputElement>('[data-search-query]');
  const favoriteInput = form.querySelector<HTMLInputElement>('[data-search-favorite]');
  const categoryInputs = [...form.querySelectorAll<HTMLInputElement>('[data-search-category]')];
  const tagInputs = [...form.querySelectorAll<HTMLInputElement>('[data-search-tag]')];
  const reset = form.querySelector<HTMLButtonElement>('button[type="reset"]');
  const status = document.querySelector<HTMLElement>('[data-search-status]');
  const recovery = document.querySelector<HTMLElement>('[data-search-recovery]');
  const help = document.querySelector<HTMLElement>('[data-search-help]');
  const resultList = document.querySelector<HTMLOListElement>('[data-search-results]');

  if (!queryInput || !favoriteInput || !reset || !status || !recovery || !help || !resultList) return;

  const choices = {
    categories: categoryInputs.map(({ value }) => value),
    tags: tagInputs.map(({ value }) => value),
  };
  let index: MiniSearch<SearchDocument> | undefined;
  let pendingIndex: Promise<MiniSearch<SearchDocument>> | undefined;
  let debounceTimer: number | undefined;
  let requestSequence = 0;
  let editingQuery = false;

  const readControls = (): SearchState => ({
    query: queryInput.value.trim(),
    favorite: favoriteInput.checked,
    categories: categoryInputs.filter(({ checked }) => checked).map(({ value }) => value),
    tags: tagInputs.filter(({ checked }) => checked).map(({ value }) => value),
  });

  const restoreControls = (params: URLSearchParams): void => {
    const state = parseSearchParams(params, choices);
    queryInput.value = state.query;
    favoriteInput.checked = state.favorite;
    for (const input of categoryInputs) input.checked = state.categories.includes(input.value);
    for (const input of tagInputs) input.checked = state.tags.includes(input.value);
  };

  const setStatus = (message: string, kind: 'ready' | 'loading' | 'error' = 'ready'): void => {
    if (status.textContent?.trim() !== message) status.textContent = message;
    status.classList.toggle('search-status--error', kind === 'error');
    recovery.hidden = kind !== 'error';
    resultList.setAttribute('aria-busy', String(kind === 'loading'));
  };

  const showEmptyState = (): void => {
    resultList.replaceChildren();
    resultList.hidden = true;
    help.hidden = false;
    setStatus('Enter a search or choose a filter to find a recipe.');
  };

  const renderResults = (results: StoredSearchResult[]): void => {
    const fragment = document.createDocumentFragment();

    for (const result of results) {
      assertStoredResult(result);
      const item = document.createElement('li');
      item.className = 'search-result';
      const article = document.createElement('article');

      if (result.favorite) {
        const favorite = document.createElement('span');
        favorite.className = 'favorite-badge';
        favorite.textContent = '★ Favorite';
        article.append(favorite);
      }

      const heading = document.createElement('h2');
      const link = document.createElement('a');
      link.href = result.url;
      link.textContent = result.title;
      heading.append(link);
      article.append(heading);

      if (result.description) {
        const description = document.createElement('p');
        description.className = 'search-result__description';
        description.textContent = result.description;
        article.append(description);
      }

      const taxonomyParts: string[] = [];
      if (result.categoryValues.length > 0) {
        taxonomyParts.push(`Categories: ${result.categoryValues.join(', ')}`);
      }
      if (result.tagValues.length > 0) taxonomyParts.push(`Tags: ${result.tagValues.join(', ')}`);
      if (taxonomyParts.length > 0) {
        const taxonomy = document.createElement('p');
        taxonomy.className = 'search-result__taxonomy';
        taxonomy.textContent = taxonomyParts.join(' · ');
        article.append(taxonomy);
      }

      const metadata = createMetadata(result);
      if (metadata) article.append(metadata);

      item.append(article);
      fragment.append(item);
    }

    resultList.replaceChildren(fragment);
    resultList.hidden = false;
  };

  const runSearch = async (state: SearchState, sequence: number): Promise<void> => {
    help.hidden = true;
    try {
      if (!index) {
        setStatus('Loading recipe search…', 'loading');
        resultList.hidden = false;
        pendingIndex ??= loadIndex().finally(() => {
          pendingIndex = undefined;
        });
        index = await pendingIndex;
        if (sequence !== requestSequence) return;
      }

      const filter = (candidate: SearchResult) => {
        const storedResult = candidate as StoredSearchResult;
        assertStoredResult(storedResult);
        return matchesSearchFilters(storedResult, state);
      };
      const matches = (
        state.query
          ? index.search(state.query, { ...recipeSearchOptions, filter })
          : index.search(MiniSearch.wildcard, { filter })
      ) as StoredSearchResult[];
      const visibleResults = matches.slice(0, RESULT_LIMIT);

      if (visibleResults.length === 0) {
        resultList.replaceChildren();
        resultList.hidden = true;
        setStatus('No recipes matched. Try another spelling or remove a filter.');
        return;
      }

      renderResults(visibleResults);
      const recipeLabel = matches.length === 1 ? 'recipe' : 'recipes';
      setStatus(
        matches.length > RESULT_LIMIT
          ? `Showing the first ${RESULT_LIMIT} of ${matches.length} matching ${recipeLabel}.`
          : `${matches.length} matching ${recipeLabel}.`,
      );
    } catch (error: unknown) {
      if (sequence !== requestSequence) return;
      console.error('Recipe search failed.', error);
      index = undefined;
      resultList.replaceChildren();
      resultList.hidden = true;
      setStatus('Search could not be loaded. Try again or browse all recipes.', 'error');
    }
  };

  const updateSearch = (source: SearchAction): void => {
    window.clearTimeout(debounceTimer);
    const sequence = ++requestSequence;
    const state = readControls();
    const empty = !state.query && !state.favorite && !state.categories.length && !state.tags.length;
    reset.disabled = empty && !queryInput.value;

    if (source === 'change' || source === 'restore') {
      for (const group of form.querySelectorAll('details')) {
        const label = group.querySelector('[data-filter-count]');
        const count = group.querySelectorAll('input:checked').length;
        if (label) label.textContent = count ? ` (${count} selected)` : '';
      }
    }

    const run = (): void => {
      const update = planSearchUpdate(window.location.href, state, source, editingQuery);
      editingQuery = update.editing;
      if (update.method) window.history[update.method](window.history.state, '', update.url);
      if (empty) showEmptyState();
      else void runSearch(state, sequence);
    };
    if (source === 'typing') debounceTimer = window.setTimeout(run, DEBOUNCE_MS);
    else run();
  };

  queryInput.addEventListener('input', () => {
    updateSearch(queryInput.value.trim() ? 'typing' : 'change');
  });

  form.addEventListener('change', (event) => {
    if (event.target !== queryInput) updateSearch('change');
  });

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    if (recovery.contains(event.submitter)) queryInput.focus();
    updateSearch('submit');
  });

  form.addEventListener('reset', (event) => {
    event.preventDefault();
    restoreControls(new URLSearchParams());
    for (const group of form.querySelectorAll('details')) group.open = false;
    updateSearch('change');
    queryInput.focus();
  });

  const restore = (): void => {
    restoreControls(new URLSearchParams(window.location.search));
    updateSearch('restore');
  };
  window.addEventListener('popstate', restore);
  window.addEventListener('pageshow', (event) => {
    if (event.persisted) restore();
  });
  restore();
}

function createMetadata(result: StoredSearchResult): HTMLDListElement | undefined {
  const items: Array<[string, string, boolean?]> = [];
  if (result.totalMinutes !== undefined) items.push(['Total', `${result.totalMinutes} min`]);
  if (result.servings !== undefined) items.push(['Serves', String(result.servings)]);
  if (result.difficulty !== undefined) items.push(['Difficulty', result.difficulty, true]);
  if (items.length === 0) return undefined;

  const list = document.createElement('dl');
  list.className = 'recipe-meta recipe-meta--card search-result__meta';

  for (const [label, value, capitalize] of items) {
    const item = document.createElement('div');
    item.className = 'recipe-meta__item';
    const term = document.createElement('dt');
    const description = document.createElement('dd');
    term.textContent = label;
    description.textContent = value;
    if (capitalize) description.className = 'recipe-meta__difficulty';
    item.append(term, description);
    list.append(item);
  }

  return list;
}

function assertStoredResult(result: StoredSearchResult): void {
  const validDifficulty =
    result.difficulty === undefined || ['easy', 'medium', 'hard'].includes(result.difficulty);
  const validServings =
    result.servings === undefined ||
    typeof result.servings === 'string' ||
    typeof result.servings === 'number';

  if (
    typeof result.id !== 'string' ||
    typeof result.url !== 'string' ||
    !/^\/recipes\/[a-z0-9]+(?:-[a-z0-9]+)*\/$/.test(result.url) ||
    typeof result.title !== 'string' ||
    typeof result.description !== 'string' ||
    typeof result.favorite !== 'boolean' ||
    !Array.isArray(result.categoryValues) ||
    !result.categoryValues.every((value) => typeof value === 'string') ||
    !Array.isArray(result.tagValues) ||
    !result.tagValues.every((value) => typeof value === 'string') ||
    (result.totalMinutes !== undefined && typeof result.totalMinutes !== 'number') ||
    !validServings ||
    !validDifficulty
  ) {
    throw new Error('Search index contains malformed stored recipe metadata.');
  }
}

initializeRecipeSearch();
