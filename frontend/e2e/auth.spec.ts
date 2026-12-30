import { test, expect } from '@playwright/test';
import { loginAs, mockApi } from './helpers';

test.describe('Authentication', () => {
  test('unauthenticated visit to /dashboard redirects to /login', async ({ page }) => {
    await mockApi(page);
    await page.goto('/dashboard');
    await expect(page).toHaveURL(/\/login/);
    await expect(page.getByRole('button', { name: 'Sign in with Google' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Sign in with GitHub' })).toBeVisible();
  });

  test('test session (token + mocked /auth/me) opens the dashboard', async ({ page }) => {
    await mockApi(page);
    await loginAs(page);
    await page.goto('/dashboard');
    await expect(page).toHaveURL(/\/dashboard/);
    await expect(page.getByRole('heading', { name: /Welcome/ })).toBeVisible();
    await expect(page.getByPlaceholder('What do you want to research?')).toBeVisible();
  });

  test('email login with mocked API leaves the login page', async ({ page }) => {
    await mockApi(page);
    await page.goto('/login');
    await page.getByPlaceholder('Email').fill('tester@example.com');
    await page.getByPlaceholder('Enter password').fill('Password123!');
    await page.getByRole('button', { name: 'Login' }).click();
    await expect(page).not.toHaveURL(/\/login/);
  });

  test('wrong credentials show an error message', async ({ page }) => {
    await mockApi(page, { login: { status: 401, body: { detail: 'Invalid email or password' } } });
    await page.goto('/login');
    await page.getByPlaceholder('Email').fill('tester@example.com');
    await page.getByPlaceholder('Enter password').fill('wrong');
    await page.getByRole('button', { name: 'Login' }).click();
    await expect(page.getByText('Invalid email or password')).toBeVisible();
    await expect(page).toHaveURL(/\/login/);
  });

  test('expired token (401 from /auth/me) sends the user back to /login', async ({ page }) => {
    await mockApi(page, { me: { status: 401, body: { detail: 'Token expired' } } });
    await loginAs(page);
    await page.goto('/dashboard');
    await expect(page).toHaveURL(/\/login/);
  });
});
