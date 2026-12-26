import assert from 'node:assert/strict';
import test from 'node:test';
import MiniSearch from 'minisearch';
import {
  extractIngredientSections,
  matchesSearchFilters,
  normalizeRecipe,
  recipeSearchOptions,
  searchIndexOptions,
} from '../src/lib/search.ts';

function recipe(id, data, body) {
  return {
    id,
    body,
    data: {
      title: data.title,
      description: data.description,
      aliases: data.aliases ?? [],
      tags: data.tags ?? [],
      categories: data.categories ?? [],
      cuisine: [],
      meal: [],
      favorite: data.favorite ?? false,
      status: 'active',
      total_minutes: data.total_minutes,
      servings: data.servings,
      difficulty: data.difficulty,
    },
  };
}

const chicken = recipe(
  'chicken-tikka-masala',
  {
    title: 'Chicken Tikka Masala',
    aliases: ['Chicken Tikka'],
    tags: ['chicken', 'curry', 'weeknight'],
    categories: ['dinner'],
    favorite: true,
    total_minutes: 85,
    servings: 4,
    difficulty: 'easy',
  },
  `## Ingredients

### Chicken

- chicken thighs
- 2 tsp garam masala

## Instructions

1. Simmer the curry.`,
);

const bodyOnly = recipe(
  'weeknight-rice',
  {
    title: 'Weeknight Rice',
    tags: ['quick'],
    categories: ['side'],
  },
  `## Ingredients

- rice

## Instructions

1. Toasting garam masala nearby will perfume the kitchen.`,
);

test('extractIngredientSections includes every matching level-two section only', () => {
  const body = `## Ingredients

- rice

### Sauce

- soy sauce

## Optional Ingredients ###

Vegetables: broccoli

## Instructions

1. Add forbidden instruction text.

### Ingredients

This is not a level-two section.`;
  const ingredients = extractIngredientSections(body);

  assert.match(ingredients, /rice/);
  assert.match(ingredients, /soy sauce/);
  assert.match(ingredients, /Vegetables: broccoli/);
  assert.doesNotMatch(ingredients, /forbidden instruction/);
  assert.doesNotMatch(ingredients, /not a level two section/);
});

test('normalizeRecipe creates compact indexed and stored fields', () => {
  const normalized = normalizeRecipe(chicken);

  assert.equal(normalized.id, 'chicken-tikka-masala');
  assert.equal(normalized.url, '/recipes/chicken-tikka-masala/');
  assert.equal(normalized.aliases, 'Chicken Tikka');
  assert.equal(normalized.tags, 'chicken curry weeknight');
  assert.equal(normalized.categories, 'dinner');
  assert.deepEqual(normalized.categoryValues, ['dinner']);
  assert.deepEqual(normalized.tagValues, ['chicken', 'curry', 'weeknight']);
  assert.match(normalized.ingredients, /garam masala/);
  assert.equal(normalized.totalMinutes, 85);
});

test('MiniSearch supports typo, prefix, ingredient ranking, and all-term matching', () => {
  const index = new MiniSearch(searchIndexOptions);
  index.addAll([normalizeRecipe(chicken), normalizeRecipe(bodyOnly)]);

  assert.equal(index.search('chiken tikka', recipeSearchOptions)[0]?.id, chicken.id);
  assert.equal(index.search('gara', recipeSearchOptions)[0]?.id, chicken.id);

  const ingredientResults = index.search('garam masala', recipeSearchOptions);
  assert.equal(ingredientResults[0]?.id, chicken.id);
  assert.ok(ingredientResults[0].score > ingredientResults[1].score);
  assert.deepEqual(index.search('chicken nonexistent', recipeSearchOptions), []);
});

test('filters use AND between groups and OR within category and tag groups', () => {
  const dinnerFavorite = {
    favorite: true,
    categoryValues: ['dinner'],
    tagValues: ['curry', 'weeknight'],
  };
  const filters = {
    favorite: true,
    categories: ['dinner', 'lunch'],
    tags: ['quick', 'curry'],
  };

  assert.equal(matchesSearchFilters(dinnerFavorite, filters), true);
  assert.equal(
    matchesSearchFilters({ ...dinnerFavorite, favorite: false }, filters),
    false,
  );
  assert.equal(
    matchesSearchFilters({ ...dinnerFavorite, categoryValues: ['dessert'] }, filters),
    false,
  );
  assert.equal(
    matchesSearchFilters({ ...dinnerFavorite, tagValues: ['slow'] }, filters),
    false,
  );
});

test('serialized index restores with the shared options and preserves wildcard order', () => {
  const index = new MiniSearch(searchIndexOptions);
  index.addAll([normalizeRecipe(chicken), normalizeRecipe(bodyOnly)]);
  const restored = MiniSearch.loadJSON(JSON.stringify(index), searchIndexOptions);

  assert.deepEqual(
    restored.search(MiniSearch.wildcard).map(({ id }) => id),
    [chicken.id, bodyOnly.id],
  );
  assert.equal(restored.documentCount, 2);
});

test('extractIngredientSections ignores comments and fenced code blocks', () => {
  const body = `<!--
## Ingredients
- commented-section-item
\`\`\`md
-->
~~~md
## Ingredients
- fenced-section-item
~~~

\`\`\`html
<!-- unclosed comment inside fence
\`\`\`

## Ingredients <!-- draft note -->

- 1 cup flour <!-- sifted -->
- 2 tbsp sugar
<!--
## Instructions
- commented-inside-section
-->
- use \`<!--\` literal marker

\`\`\`\`md
\`\`\`
## Instructions
- nested-fence-item
\`\`\`
~~~
\`\`\`\`

~~~text
\`\`\`
# Fake Title
- tilde-fence-item
~~~

\`\`\`not-a-fence\`inline
- still-ingredient-after-inline-backticks
- 1 tsp salt<!--no-space-->flakes

## Sauce Ingredients ###

- soy sauce`;
  const ingredients = extractIngredientSections(body);

  assert.match(ingredients, /1 cup flour/);
  assert.match(ingredients, /2 tbsp sugar/);
  assert.match(ingredients, /literal marker/);
  assert.match(ingredients, /still ingredient after inline backticks/);
  assert.match(ingredients, /1 tsp salt flakes/);
  assert.match(ingredients, /soy sauce/);
  assert.doesNotMatch(ingredients, /draft note/);
  assert.doesNotMatch(ingredients, /sifted/);
  assert.doesNotMatch(ingredients, /commented/);
  assert.doesNotMatch(ingredients, /fenced section item/);
  assert.doesNotMatch(ingredients, /unclosed comment inside fence/);
  assert.doesNotMatch(ingredients, /nested fence item/);
  assert.doesNotMatch(ingredients, /tilde fence item/);
  assert.doesNotMatch(ingredients, /Fake Title/);
});

test('extractIngredientSections handles h1/h2 termination, indentation, closing hashes, and unclosed fences or comments', () => {
  const body = `   ## Main Ingredients

- garlic
    ## Indented Not A Heading
- ginger
#hashtag keeps going
- scallion

# Next Part

- after-h1-item

## Bad Ingredients#

- trailing-hash-item

## Optional Ingredients ###

- sesame oil

##

- after-empty-h2-item

## Late Ingredients

- chili crisp

\`\`\`md
## Final Ingredients
- unclosed-fence-item`;
  const ingredients = extractIngredientSections(body);

  assert.match(ingredients, /garlic/);
  assert.match(ingredients, /ginger/);
  assert.match(ingredients, /scallion/);
  assert.match(ingredients, /sesame oil/);
  assert.match(ingredients, /chili crisp/);
  assert.doesNotMatch(ingredients, /after h1 item/);
  assert.doesNotMatch(ingredients, /trailing hash item/);
  assert.doesNotMatch(ingredients, /after empty h2 item/);
  assert.doesNotMatch(ingredients, /unclosed fence item/);

  const withUnclosedComment = `## Ingredients

- parsley
<!-- unclosed comment
## More Ingredients
- hidden-after-unclosed-comment`;

  assert.equal(extractIngredientSections(withUnclosedComment), 'parsley');
});
