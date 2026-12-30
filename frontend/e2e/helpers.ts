import type { Page } from '@playwright/test';

export const TOKEN_KEY = 'scholaris_token';

// Authorization must be listed explicitly: '*' does not cover it in CORS preflight.
const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': 'authorization, content-type',
  'access-control-allow-methods': 'GET, POST, PUT, DELETE, OPTIONS',
};

export const mockUser = {
  id: 1,
  email: 'tester@example.com',
  name: 'Test User',
  avatar_url: null,
  auth_provider: 'local',
  is_active: true,
  created_at: '2026-01-01T00:00:00Z',
};

export const mockReport = {
  title: 'AI in Healthcare: A Literature Review',
  executive_summary: 'Recent studies show AI improves diagnostic accuracy across imaging tasks.',
  thematic_clusters: [
    {
      theme: 'Medical Imaging',
      summary: 'Deep learning models match specialists on several imaging benchmarks.',
      citations: ['Smith et al. 2024'],
    },
  ],
  methodology_matrix: [
    {
      method_name: 'Convolutional Neural Networks',
      papers_used: ['Deep Learning for Radiology'],
      strengths: ['High accuracy'],
      limitations: ['Needs large labelled datasets'],
    },
  ],
  research_gaps: ['Few studies evaluate bias across patient populations.'],
  conclusion: 'AI is promising but needs clinical validation.',
  references: [
    {
      title: 'Deep Learning for Radiology',
      authors: ['A. Smith', 'B. Jones'],
      year: 2024,
      url: 'https://example.com/paper-1',
      matched_passage: 'CNNs achieved 94% accuracy.',
    },
  ],
};

export const mockChatAnswer = {
  answer: 'Transformer models improve diagnostic accuracy.',
  citations: [
    {
      paper_id: 1,
      title: 'Deep Learning for Radiology',
      section_name: 'Results',
      chunk_index: 0,
      snippet: 'CNNs achieved 94% accuracy.',
    },
  ],
};

type Reply = { status: number; body: unknown };

export interface ApiOptions {
  me?: Reply;
  login?: Reply;
  createReview?: Reply;
  chat?: Reply;
}

/**
 * Mocks every backend call. Nothing reaches the real API, LLM, Google or GitHub,
 * so no API quota is used. Any request that is not mocked gets a 404 and is
 * listed in the returned `unmocked` array.
 */
export async function mockApi(page: Page, opts: ApiOptions = {}) {
  const unmocked: string[] = [];

  // Silent WebSocket: connects, never sends events, never touches a real server.
  await page.routeWebSocket(/\/ws\/reviews\//, () => {});

  await page.route('**/api/v1/**', async (route) => {
    const req = route.request();
    const path = new URL(req.url()).pathname.replace(/^.*\/api\/v1/, '');
    const method = req.method();

    const json = (status: number, body: unknown) =>
      route.fulfill({
        status,
        contentType: 'application/json',
        headers: CORS,
        body: JSON.stringify(body),
      });

    if (method === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });

    if (path === '/auth/me') {
      return json(opts.me?.status ?? 200, opts.me?.body ?? mockUser);
    }
    if (path === '/auth/login' && method === 'POST') {
      return json(
        opts.login?.status ?? 200,
        opts.login?.body ?? { access_token: 'fake-token', token_type: 'bearer', user: mockUser },
      );
    }
    if ((path === '/reviews/' || path === '/reviews') && method === 'POST') {
      return json(opts.createReview?.status ?? 200, opts.createReview?.body ?? { review_id: '42' });
    }
    if ((path === '/reviews/' || path === '/reviews') && method === 'GET') {
      return json(200, [
        { id: '42', query: 'AI in healthcare', status: 'completed', paper_count: 5, created_at: '2026-01-01T00:00:00Z' },
      ]);
    }
    if (/^\/reviews\/[^/]+\/chat$/.test(path) && method === 'POST') {
      return json(opts.chat?.status ?? 200, opts.chat?.body ?? mockChatAnswer);
    }
    if (/^\/reviews\/[^/]+$/.test(path) && method === 'GET') {
      return json(200, {
        id: '42',
        status: 'completed',
        user_query: 'AI in healthcare',
        query: 'AI in healthcare',
        synthesized_review: mockReport,
      });
    }

    unmocked.push(`${method} ${path}`);
    return json(404, { detail: 'Not mocked in e2e' });
  });

  return { unmocked };
}

/** Test session: puts a fake token in localStorage (use together with mockApi's /auth/me). */
export async function loginAs(page: Page) {
  await page.addInitScript(
    ([key, value]) => localStorage.setItem(key as string, value as string),
    [TOKEN_KEY, 'fake-token'],
  );
}
