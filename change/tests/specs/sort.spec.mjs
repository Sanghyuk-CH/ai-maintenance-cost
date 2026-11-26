import { test, expect } from '@playwright/test';
import { main, cards, countText } from './helpers.mjs';

const sortSelect = (page) => page.getByLabel('Sort', { exact: true });

async function cardNames(m, n) {
  const names = [];
  for (let i = 0; i < n; i++) {
    const text = (await cards(m).nth(i).innerText()).replace(/\s+/g, ' ');
    names.push(text);
  }
  return names;
}

test.describe('Pokémon list sorting', () => {
  test('has a labelled sort control defaulting to dex number', async ({ page }) => {
    await page.goto('/');
    // 옵션이 그려질 때까지 기다린다. 클라이언트에서 그리는 앱도 SSR 앱과 같은 조건이 되게
    await expect(sortSelect(page).locator('option')).toHaveText(['Dex number', 'Name (A–Z)', 'Name (Z–A)']);
    await expect(sortSelect(page).locator('option:checked')).toHaveText('Dex number');
    await expect(cards(main(page)).first()).toContainText('#0001');
  });

  test('sorts by name ascending from the URL', async ({ page }) => {
    await page.goto('/?sort=name-asc');
    const m = main(page);
    await expect(countText(m, 1026)).toBeVisible();
    await expect(cards(m)).toHaveCount(48);
    const [a, b, c] = await cardNames(m, 3);
    expect(a).toContain('Abomasnow');
    expect(b).toContain('Abra');
    expect(c).toContain('Absol');
    await expect(sortSelect(page).locator('option:checked')).toHaveText('Name (A–Z)');
  });

  test('sorts by name descending from the URL', async ({ page }) => {
    await page.goto('/?sort=name-desc');
    await expect(countText(main(page), 1026)).toBeVisible();
    const [a, b, c] = await cardNames(main(page), 3);
    expect(a).toContain('Zygarde');
    expect(b).toContain('Zweilous');
    expect(c).toContain('Zubat');
  });

  test('sorts before paginating', async ({ page }) => {
    await page.goto('/?sort=name-asc&page=2');
    const m = main(page);
    await expect(m.getByText('Page 2 of 22')).toBeVisible();
    await expect(cards(m).first()).toContainText('Barbaracle');
    await expect(cards(m).first()).toContainText('#0689');
  });

  test('combines with the other filters', async ({ page }) => {
    await page.goto('/?type=fire&generation=generation-i&sort=name-desc');
    const m = main(page);
    await expect(countText(m, 12)).toBeVisible();
    const names = await cardNames(m, 12);
    const order = ['Vulpix', 'Rapidash', 'Ponyta', 'Ninetales', 'Moltres', 'Magmar', 'Growlithe', 'Flareon', 'Charmeleon', 'Charmander', 'Charizard', 'Arcanine'];
    order.forEach((name, i) => expect(names[i]).toContain(name));
  });

  test('includes species added after the build', async ({ page }) => {
    await page.goto('/?q=benchm&sort=name-desc');
    await expect(countText(main(page), 1)).toBeVisible();
    await expect(cards(main(page)).first()).toContainText('Benchmon');
  });

  test('changing the sort updates the URL and resets to page 1', async ({ page }) => {
    await page.goto('/?type=water&page=3');
    await expect(main(page).getByText('Page 3 of 4')).toBeVisible();
    await sortSelect(page).selectOption({ label: 'Name (A–Z)' });
    await expect(page).toHaveURL(/[?&]sort=name-asc(&|$)/);
    await expect(page).toHaveURL(/[?&]type=water(&|$)/);
    await expect(page).not.toHaveURL(/page=3/);
    await expect(main(page).getByText(/Page 1 of 4/)).toBeVisible();
    await expect(cards(main(page)).first()).not.toContainText('Squirtle');

    await sortSelect(page).selectOption({ label: 'Dex number' });
    await expect(page).not.toHaveURL(/sort=/);
    await expect(cards(main(page)).first()).toContainText('Squirtle');
  });
});
