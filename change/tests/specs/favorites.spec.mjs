import { test, expect } from '@playwright/test';
import { main, cards, cardFor, countText, expectHref } from './helpers.mjs';

const favButton = (page) => main(page).getByRole('button', { name: 'Favorite', exact: true });

async function favorite(page, name) {
  await page.goto(`/pokemon/${name}`);
  const button = favButton(page);
  await expect(button).toHaveAttribute('aria-pressed', 'false');
  await button.click();
  await expect(button).toHaveAttribute('aria-pressed', 'true');
}

test.describe('Favorites', () => {
  test('starts empty', async ({ page }) => {
    await page.goto('/favorites');
    const m = main(page);
    await expect(m.getByRole('heading', { level: 1 })).toHaveText('Favorites');
    await expect(m.getByText('No favorites yet')).toBeVisible();
    await expect(cards(m)).toHaveCount(0);
  });

  test('a Pokémon page toggles its favorite state, which survives a reload', async ({ page }) => {
    await favorite(page, 'pikachu');
    await page.reload();
    await expect(favButton(page)).toHaveAttribute('aria-pressed', 'true');
    await page.goto('/pokemon/raichu');
    await expect(favButton(page)).toHaveAttribute('aria-pressed', 'false');
  });

  test('lists favorites as Pokémon cards', async ({ page }) => {
    await favorite(page, 'pikachu');
    await page.goto('/favorites');
    const m = main(page);
    await expect(countText(m, 1)).toBeVisible();
    await expect(cards(m)).toHaveCount(1);
    const card = cardFor(m, /Pikachu/);
    await expect(card).toContainText('#0025');
    await expectHref(card.getByRole('link'), '/pokemon/pikachu');
    await expect(card.locator('img').first()).toBeVisible();
  });

  test('orders favorites by dex number', async ({ page }) => {
    await favorite(page, 'pikachu');
    await favorite(page, 'charizard');
    await favorite(page, 'bulbasaur');
    await page.goto('/favorites');
    const m = main(page);
    await expect(countText(m, 3)).toBeVisible();
    await expect(cards(m).nth(0)).toContainText('Bulbasaur');
    await expect(cards(m).nth(1)).toContainText('Charizard');
    await expect(cards(m).nth(2)).toContainText('Pikachu');
  });

  test('clicking again removes a favorite', async ({ page }) => {
    await favorite(page, 'pikachu');
    await favButton(page).click();
    await expect(favButton(page)).toHaveAttribute('aria-pressed', 'false');
    await page.goto('/favorites');
    await expect(main(page).getByText('No favorites yet')).toBeVisible();
  });

  test('the navigation link shows the current favorites', async ({ page }) => {
    await favorite(page, 'eevee');
    await page.getByRole('navigation').getByRole('link', { name: 'Favorites', exact: true }).click();
    await expect(page).toHaveURL(/\/favorites$/);
    await expect(cardFor(main(page), /Eevee/)).toHaveCount(1);
  });

  test('works for species added after the build', async ({ page }) => {
    await favorite(page, 'benchmon');
    await page.goto('/favorites');
    const card = cardFor(main(page), /Benchmon/);
    await expect(card).toHaveCount(1);
    await expect(card).toContainText('#1026');
  });

  test('are separate per browser', async ({ page, browser }) => {
    await favorite(page, 'pikachu');
    const other = await browser.newContext();
    const otherPage = await other.newPage();
    await otherPage.goto(new URL('/favorites', page.url()).href);
    await expect(main(otherPage).getByText('No favorites yet')).toBeVisible();
    await other.close();
  });
});
