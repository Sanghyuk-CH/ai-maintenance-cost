# Change request: sorting and favorites

The Pokédex in `app/` was built from `SPEC.md` by another developer. It passes the
current tests. Product has asked for two changes. `SPEC.md` has been updated to describe
them, and `tests/` has new and updated tests for them. This file summarises what changed.

Work in the existing codebase and keep its framework. You're done when `npm test` passes
in full, including the tests that already passed.

## 1. Sorting the Pokémon list

On `/`, add a fourth control after `Generation`:

- a `<select>` labelled `Sort` with the options `Dex number` (the default),
  `Name (A–Z)` and `Name (Z–A)`.
- `Name (A–Z)` orders the matching species by humanized name, ascending. `Name (Z–A)`
  is the reverse. Ties (there are none in the current data) go by dex number.
- Sorting applies to all matching species, before pagination: page 2 of `Name (A–Z)`
  starts with the 49th species in name order.
- The sort lives in the URL query as `sort=name-asc` or `sort=name-desc`. The default
  (`Dex number`) is omitted from the URL. Loading `/?sort=name-desc` shows that order,
  and it combines with the other filters.
- Changing the sort updates the URL and goes back to page 1, like the other filters.

## 2. Favorites

- On the Pokémon page, near the top (not in a section), add a `button` named `Favorite`
  whose `aria-pressed` is `true` when the species is a favorite and `false` when it
  isn't. Clicking it toggles the state.
- Favorites are kept in the browser, so they survive a reload and are separate per
  browser. Use `localStorage` or a cookie, whichever suits your app. There are no user
  accounts and nothing is stored on the server.
- The `navigation` landmark on every page gets a third link, `Favorites` (`/favorites`),
  after `Types`.
- New page `/favorites`:
  - `h1`: `Favorites`. Document title: `Favorites – Pokédex`.
  - With at least one favorite: the text `<count> Pokémon`, then a list of Pokémon cards
    for the favorite species, ordered by dex number.
  - With none: the text `No favorites yet` in place of the count and the list.
  - Names and dex numbers come from the API, like every other page.
