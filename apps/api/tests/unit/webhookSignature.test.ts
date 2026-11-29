import { describe, it, expect } from 'vitest';
import { signWebhookPayload, verifyWebhookSignature } from '../../src/modules/integrations/service';

describe('Webhook HMAC-SHA256 Verification & Replay Guard (Assessment 08)', () => {
  it('accepts valid signed payload and rejects tampered or stale replay payloads', () => {
    const raw = JSON.stringify({ eventId: 'evt_1', eventType: 'payment.captured', providerIntentId: 'pi_1' });
    const ts = Math.floor(Date.now() / 1000);
    const sig = signWebhookPayload(raw, ts);
    expect(verifyWebhookSignature(raw, sig, String(ts)).valid).toBe(true);
    expect(verifyWebhookSignature(raw.replace('pi_1', 'pi_2'), sig, String(ts)).valid).toBe(false);
    const staleTs = ts - 600;
    expect(verifyWebhookSignature(raw, signWebhookPayload(raw, staleTs), String(staleTs), 300).valid).toBe(false);
  });
});
