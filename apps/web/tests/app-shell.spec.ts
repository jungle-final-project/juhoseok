import { expect, test, type Page } from '@playwright/test';

async function openAsUser(page: Page, pathname: string) {
  await page.addInitScript(() => {
    localStorage.setItem('buildgraph.token', 'jwt-user-token');
    localStorage.setItem('buildgraph.authUser', JSON.stringify({
      id: 'user-shell-test',
      email: 'shell@example.com',
      name: '테스트 사용자',
      role: 'USER'
    }));
  });
  await page.route('**/api/**', async (route) => {
    if (new URL(route.request().url()).pathname === '/api/auth/me') {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          id: 'user-shell-test',
          email: 'shell@example.com',
          name: '테스트 사용자',
          role: 'USER'
        })
      });
      return;
    }
    await route.fulfill({
      status: 404,
      contentType: 'application/json',
      body: JSON.stringify({ message: '테스트 셀에서 사용하지 않는 API입니다.' })
    });
  });
  await page.goto(pathname);
}

test('공통 헤더는 검색과 프로모션을 제거하고 AI 견적 상담 진입을 제공한다', async ({ page }) => {
  await page.goto('/login');

  await expect(page.getByRole('link', { name: /BuildGraph AI/ })).toBeVisible();
  await expect(page.getByText('당신만을 위한 PC 견적 플랫폼')).toBeVisible();
  await expect(page.getByRole('link', { name: '셀프 견적' })).toBeVisible();
  await expect(page.getByRole('link', { name: '전체 부품' })).toBeVisible();
  await expect(page.getByRole('link', { name: '내 견적함' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'AS 접수' })).toBeVisible();

  await expect(page.getByText('오늘의 PC 견적 특가')).toHaveCount(0);
  await expect(page.getByRole('textbox', { name: 'AI에게 견적 질문하기' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: '검색', exact: true })).toHaveCount(0);

  await page.evaluate(() => {
    (window as typeof window & { __aiAssistantOpenDetail?: unknown }).__aiAssistantOpenDetail = null;
    window.addEventListener('buildgraph.aiAssistant.open', (event) => {
      (window as typeof window & { __aiAssistantOpenDetail?: unknown }).__aiAssistantOpenDetail = (event as CustomEvent).detail ?? {};
    }, { once: true });
  });
  await page.getByRole('button', { name: 'AI 견적 상담' }).click();
  await expect.poll(() => page.evaluate(() => (
    window as typeof window & { __aiAssistantOpenDetail?: unknown }
  ).__aiAssistantOpenDetail)).toEqual({});
});

test('홈에서 AS 상담 런처를 숨기고 다른 사용자 라우트에서는 유지한다', async ({ page }) => {
  await openAsUser(page, '/');
  await expect(page.getByRole('button', { name: '상담방 열기' })).toHaveCount(0);

  await page.goto('/parts');
  await expect(page.getByRole('button', { name: '상담방 열기' })).toBeVisible();
});
