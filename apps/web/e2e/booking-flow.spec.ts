import { test, expect } from '@playwright/test';

test.describe('TripSphere End-to-End Traveler Journey (Assessments 01 & 12)', () => {
  test('searches destination, opens property detail, signs in, holds room, and checks out', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByText('TripSphere')).toBeVisible();
    await expect(page.getByText('Kamo Cedar Ryokan')).toBeVisible({ timeout: 15000 });

    // Sign in as seeded traveler
    await page.goto('/login');
    await page.getByRole('button', { name: /Sign in$/i }).click();
    await page.waitForURL('/');

    // Open Kyoto property and lock a hold
    await page.getByText('Kamo Cedar Ryokan').first().click();
    await expect(page.getByText('Available Rooms & Rate Plans')).toBeVisible({ timeout: 15000 });
    await page.getByRole('button', { name: /Hold & Reserve/i }).first().click();

    // Checkout page
    await page.waitForURL(/\/checkout\//);
    await expect(page.getByText(/Room locked exclusively/i)).toBeVisible();
    await page.getByRole('button', { name: /Confirm & Pay/i }).click();

    // Redirects to Trips with confirmation banner
    await page.waitForURL(/\/trips\?confirmed=/);
    await expect(page.getByText(/TRP-/i).first()).toBeVisible();
  });
});
