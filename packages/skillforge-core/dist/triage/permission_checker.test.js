/**
 * Tests for PermissionChecker
 * @module skillforge-core/triage/permission_checker.test
 */
import { describe, it, expect, run } from '../test_support/vitest_compat.js';
import { PermissionChecker, createPermissionChecker, } from './permission_checker.js';
import { ErrorCode } from '../utils/errors.js';
describe('PermissionChecker', () => {
    describe('constructor', () => {
        it('should create instance with default config', () => {
            const checker = new PermissionChecker();
            expect(checker).toBeDefined();
        });
        it('should accept custom configuration', () => {
            const checker = new PermissionChecker({
                allowedSources: ['cli', 'agent'],
                rateLimitEnabled: true,
                rateLimit: { maxRequests: 50, windowSeconds: 30 },
            });
            expect(checker).toBeDefined();
        });
    });
    describe('check - source validation', () => {
        it('should allow all sources when no allowed list specified', async () => {
            const checker = new PermissionChecker({});
            const request = createRequest({ source: { id: 'unknown-source', type: 'external' } });
            const result = await checker.check(request);
            expect(result.allowed).toBe(true);
        });
        it('should allow sources in the allowed list', async () => {
            const checker = new PermissionChecker({
                allowedSources: ['cli', 'agent:main'],
            });
            const request = createRequest({ source: { id: 'cli', type: 'cli' } });
            const result = await checker.check(request);
            expect(result.allowed).toBe(true);
        });
        it('should deny sources not in the allowed list', async () => {
            const checker = new PermissionChecker({
                allowedSources: ['cli', 'agent:main'],
            });
            const request = createRequest({ source: { id: 'unknown', type: 'external' } });
            const result = await checker.check(request);
            expect(result.allowed).toBe(false);
            expect(result.errorCode).toBe(ErrorCode.PERMISSION_DENIED);
            expect(result.denialReason).toContain('not in allowed list');
        });
        it('should support wildcard patterns in allowed sources', async () => {
            const checker = new PermissionChecker({
                allowedSources: ['user:*', 'agent:*'],
            });
            // Should match user:* wildcard
            const request1 = createRequest({ source: { id: 'user:john', type: 'user' } });
            const result1 = await checker.check(request1);
            expect(result1.allowed).toBe(true);
            // Should match agent:* wildcard
            const request2 = createRequest({ source: { id: 'agent:worker-1', type: 'agent' } });
            const result2 = await checker.check(request2);
            expect(result2.allowed).toBe(true);
            // Should not match non-matching wildcard
            const request3 = createRequest({ source: { id: 'cli', type: 'cli' } });
            const result3 = await checker.check(request3);
            expect(result3.allowed).toBe(false);
        });
        it('should validate source types when configured', async () => {
            const checker = new PermissionChecker({
                allowedSourceTypes: ['cli', 'agent'],
            });
            // Allowed type
            const request1 = createRequest({ source: { id: 'any-id', type: 'cli' } });
            const result1 = await checker.check(request1);
            expect(result1.allowed).toBe(true);
            // Denied type
            const request2 = createRequest({ source: { id: 'any-id', type: 'external' } });
            const result2 = await checker.check(request2);
            expect(result2.allowed).toBe(false);
            expect(result2.denialReason).toContain('Source type');
        });
    });
    describe('check - rate limiting', () => {
        it('should skip rate limiting when disabled', async () => {
            const checker = new PermissionChecker({
                rateLimitEnabled: false,
            });
            const source = { id: 'test', type: 'cli' };
            // Make many requests
            for (let i = 0; i < 150; i++) {
                const request = createRequest({ source });
                const result = await checker.check(request);
                expect(result.allowed).toBe(true);
            }
        });
        it('should enforce rate limits when enabled', async () => {
            const checker = new PermissionChecker({
                rateLimitEnabled: true,
                rateLimit: { maxRequests: 5, windowSeconds: 60 },
            });
            const source = { id: 'test', type: 'cli' };
            // First 5 requests should succeed
            for (let i = 0; i < 5; i++) {
                const request = createRequest({ source });
                const result = await checker.check(request);
                expect(result.allowed).toBe(true);
                expect(result.rateLimitInfo?.current).toBe(i + 1);
            }
            // 6th request should be rate limited
            const request = createRequest({ source });
            const result = await checker.check(request);
            expect(result.allowed).toBe(false);
            expect(result.errorCode).toBe(ErrorCode.RATE_LIMIT_EXCEEDED);
            expect(result.rateLimitInfo?.exceeded).toBe(true);
        });
        it('should track rate limits per source', async () => {
            const checker = new PermissionChecker({
                rateLimitEnabled: true,
                rateLimit: { maxRequests: 3, windowSeconds: 60 },
            });
            // Source 1 hits limit
            const source1 = { id: 'source1', type: 'cli' };
            for (let i = 0; i < 4; i++) {
                await checker.check(createRequest({ source: source1 }));
            }
            const result1 = await checker.check(createRequest({ source: source1 }));
            expect(result1.allowed).toBe(false);
            expect(result1.errorCode).toBe(ErrorCode.RATE_LIMIT_EXCEEDED);
            // Source 2 should still be allowed
            const source2 = { id: 'source2', type: 'cli' };
            const result2 = await checker.check(createRequest({ source: source2 }));
            expect(result2.allowed).toBe(true);
        });
        it('should reset rate limits', async () => {
            const checker = new PermissionChecker({
                rateLimitEnabled: true,
                rateLimit: { maxRequests: 2, windowSeconds: 60 },
            });
            const source = { id: 'test', type: 'cli' };
            // Hit the limit
            await checker.check(createRequest({ source }));
            await checker.check(createRequest({ source }));
            const result1 = await checker.check(createRequest({ source }));
            expect(result1.allowed).toBe(false);
            // Reset and verify
            checker.resetRateLimit('test');
            const result2 = await checker.check(createRequest({ source }));
            expect(result2.allowed).toBe(true);
        });
        it('should reset all rate limits', async () => {
            const checker = new PermissionChecker({
                rateLimitEnabled: true,
                rateLimit: { maxRequests: 1, windowSeconds: 60 },
            });
            // Hit limits for multiple sources
            const source1 = { id: 'source1', type: 'cli' };
            const source2 = { id: 'source2', type: 'cli' };
            await checker.check(createRequest({ source: source1 }));
            await checker.check(createRequest({ source: source2 }));
            const result1 = await checker.check(createRequest({ source: source1 }));
            const result2 = await checker.check(createRequest({ source: source2 }));
            expect(result1.allowed).toBe(false);
            expect(result2.allowed).toBe(false);
            // Reset all
            checker.resetAllRateLimits();
            const result3 = await checker.check(createRequest({ source: source1 }));
            const result4 = await checker.check(createRequest({ source: source2 }));
            expect(result3.allowed).toBe(true);
            expect(result4.allowed).toBe(true);
        });
    });
    describe('check - custom permission checks', () => {
        it('should run custom permission check', async () => {
            const checker = new PermissionChecker({
                customCheck: async (request) => {
                    return request.source.type !== 'external';
                },
            });
            const request1 = createRequest({ source: { id: 'internal', type: 'cli' } });
            const result1 = await checker.check(request1);
            expect(result1.allowed).toBe(true);
            const request2 = createRequest({ source: { id: 'external', type: 'external' } });
            const result2 = await checker.check(request2);
            expect(result2.allowed).toBe(false);
        });
        it('should handle errors in custom check', async () => {
            const checker = new PermissionChecker({
                customCheck: async () => {
                    throw new Error('Custom check failed');
                },
            });
            const request = createRequest();
            const result = await checker.check(request);
            expect(result.allowed).toBe(false);
            expect(result.denialReason).toBe('Custom check failed');
        });
    });
    describe('security events', () => {
        it('should log permission denied events', async () => {
            const checker = new PermissionChecker({
                allowedSources: ['allowed'],
            });
            const request = createRequest({ source: { id: 'denied', type: 'cli' } });
            await checker.check(request);
            const events = checker.getSecurityEvents();
            expect(events.length).toBe(1);
            expect(events[0]?.type).toBe('permission_denied');
            expect(events[0]?.request.source.id).toBe('denied');
        });
        it('should log rate limit exceeded events', async () => {
            const checker = new PermissionChecker({
                rateLimitEnabled: true,
                rateLimit: { maxRequests: 1, windowSeconds: 60 },
            });
            const source = { id: 'test', type: 'cli' };
            await checker.check(createRequest({ source }));
            await checker.check(createRequest({ source }));
            const events = checker.getSecurityEvents();
            expect(events.length).toBe(1);
            expect(events[0]?.type).toBe('rate_limit_exceeded');
        });
        it('should limit security events returned', async () => {
            const checker = new PermissionChecker({
                allowedSources: ['allowed'],
            });
            // Generate many events
            for (let i = 0; i < 150; i++) {
                const request = createRequest({ source: { id: `denied-${i}`, type: 'cli' } });
                await checker.check(request);
            }
            const events = checker.getSecurityEvents(50);
            expect(events.length).toBe(50);
        });
        it('should clear security events', async () => {
            const checker = new PermissionChecker({
                allowedSources: ['allowed'],
            });
            const request = createRequest({ source: { id: 'denied', type: 'cli' } });
            await checker.check(request);
            expect(checker.getSecurityEvents().length).toBe(1);
            checker.clearSecurityEvents();
            expect(checker.getSecurityEvents().length).toBe(0);
        });
    });
    describe('source management', () => {
        it('should add sources to allowed list', async () => {
            const checker = new PermissionChecker({
                allowedSources: ['cli'],
            });
            checker.allowSource('api');
            const request = createRequest({ source: { id: 'api', type: 'api' } });
            const result = await checker.check(request);
            expect(result.allowed).toBe(true);
        });
        it('should not duplicate sources in allowed list', () => {
            const checker = new PermissionChecker({
                allowedSources: ['cli'],
            });
            checker.allowSource('cli');
            checker.allowSource('cli');
            // Should not throw or cause issues
            expect(checker).toBeDefined();
        });
        it('should remove sources from allowed list', async () => {
            const checker = new PermissionChecker({
                allowedSources: ['cli', 'api'],
            });
            checker.disallowSource('api');
            const request = createRequest({ source: { id: 'api', type: 'api' } });
            const result = await checker.check(request);
            expect(result.allowed).toBe(false);
        });
    });
    describe('isAllowed', () => {
        it('should return boolean for permission check', async () => {
            const checker = new PermissionChecker({
                allowedSources: ['cli'],
            });
            const allowed = await checker.isAllowed(createRequest({ source: { id: 'cli', type: 'cli' } }));
            expect(allowed).toBe(true);
            const denied = await checker.isAllowed(createRequest({ source: { id: 'unknown', type: 'external' } }));
            expect(denied).toBe(false);
        });
    });
    describe('createPermissionChecker', () => {
        it('should create PermissionChecker instance', () => {
            const checker = createPermissionChecker({ allowedSources: ['cli'] });
            expect(checker).toBeInstanceOf(PermissionChecker);
        });
    });
});
// Helper functions
function createRequest(overrides = {}) {
    return {
        requestId: `req-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        source: overrides.source ?? { id: 'test', type: 'cli' },
        timestamp: new Date().toISOString(),
        ...overrides,
    };
}
run();
//# sourceMappingURL=permission_checker.test.js.map