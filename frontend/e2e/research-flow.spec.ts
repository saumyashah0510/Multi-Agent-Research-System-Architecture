import { test, expect } from '@playwright/test';
import { loginAs, mockApi, mockReport } from './helpers';

const QUERY = 'AI in healthcare';

test.describe('Research flow', () => {
  test.beforeEach(async ({ page }) => {
    await loginAs(page);
  });

  test('submit button is disabled until a prompt is typed, then the query is sent', async ({ page }) => {
    await mockApi(page);
    await page.goto('/dashboard');

    const submit = page.getByRole('button', { name: 'Start Research' });
    await expect(submit).toBeDisabled();

    await page.getByPlaceholder('What do you want to research?').fill(QUERY);
    await expect(submit).toBeEnabled();

    const [request] = await Promise.all([
      page.waitForRequest((r) => r.method() === 'POST' && /\/api\/v1\/reviews\/?$/.test(r.url())),
      submit.click(),
    ]);
    expect(request.postDataJSON()).toMatchObject({ query: QUERY });

    // The input form is replaced by the query bubble and the pipeline view
    await expect(page.getByText(QUERY).first()).toBeVisible();
    await expect(page.getByPlaceholder('What do you want to research?')).toHaveCount(0);
  });

  test('completed review renders the report and its citations', async ({ page }) => {
    await mockApi(page);
    await page.goto('/review/42');

    await expect(page.getByRole('heading', { name: mockReport.title })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Executive summary' })).toBeVisible();
    await expect(page.getByText(mockReport.executive_summary)).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Thematic clusters' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Research gaps' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'References' })).toBeVisible();
  await expect(page.locator('#section-references')).toContainText('Deep Learning for Radiology');
  });

  test('429 on starting research shows an error and restores the form', async ({ page }) => {
    await mockApi(page, { createReview: { status: 429, body: { detail: 'Too many requests' } } });
    await page.goto('/dashboard');
    await page.getByPlaceholder('What do you want to research?').fill(QUERY);
    await page.getByRole('button', { name: 'Start Research' }).click();

    await expect(page.getByRole('alert').filter({ hasText: 'Too many requests' })).toBeVisible();
    await expect(page.getByPlaceholder('What do you want to research?')).toBeVisible();
  });

  test('500 on starting research shows an error and restores the form', async ({ page }) => {
    await mockApi(page, { createReview: { status: 500, body: { detail: 'Internal server error' } } });
    await page.goto('/dashboard');
    await page.getByPlaceholder('What do you want to research?').fill(QUERY);
    await page.getByRole('button', { name: 'Start Research' }).click();

    await expect(page.getByRole('alert').filter({ hasText: 'Internal server error' })).toBeVisible();
    await expect(page.getByPlaceholder('What do you want to research?')).toBeVisible();
  });

  test('follow-up RAG chat message returns an answer with sources', async ({ page }) => {
    await mockApi(page);
    await page.goto('/dashboard?tab=chat&review_id=42');

    await page.getByPlaceholder('Ask a follow-up about your selected papers...').fill('What improves accuracy?');
    await page.getByRole('button', { name: 'Send message' }).click();

    await expect(page.getByText('What improves accuracy?')).toBeVisible();
    await expect(page.getByText('Transformer models improve diagnostic accuracy.')).toBeVisible();
    await expect(page.getByText('Sources', { exact: true })).toBeVisible();
  });

  test('429 on chat shows an error message in the conversation', async ({ page }) => {
    await mockApi(page, { chat: { status: 429, body: { detail: 'Too many requests' } } });
    await page.goto('/dashboard?tab=chat&review_id=42');

    await page.getByPlaceholder('Ask a follow-up about your selected papers...').fill('Hello?');
    await page.getByRole('button', { name: 'Send message' }).click();

    await expect(page.getByText('Failed to send chat message: Too many requests')).toBeVisible();
  });
});
