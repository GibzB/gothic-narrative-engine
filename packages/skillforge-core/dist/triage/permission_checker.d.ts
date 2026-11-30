/**
 * Permission checker for skill request triage
 * @module skillforge-core/triage/permission_checker
 */
import { ErrorCode } from '../utils/errors.js';
/**
 * Request source identifier
 */
export interface RequestSource {
    /** Source identifier (e.g., 'cli', 'api', 'agent', 'user:<id>') */
    id: string;
    /** Source type classification */
    type: 'cli' | 'api' | 'agent' | 'user' | 'system' | 'external';
    /** Optional metadata about the source */
    metadata?: Record<string, unknown>;
}
/**
 * Skill request for permission checking
 */
export interface PermissionCheckRequest {
    /** Unique request identifier */
    requestId: string;
    /** Source of the request */
    source: RequestSource;
    /** Timestamp when request was received */
    timestamp: string;
    /** Optional skill ID being requested */
    skillId?: string;
    /** Optional operation being requested */
    operation?: string;
}
/**
 * Result of permission check
 */
export interface PermissionCheckResult {
    /** Whether permission is granted */
    allowed: boolean;
    /** Request that was checked */
    request: PermissionCheckRequest;
    /** Reason for denial if not allowed */
    denialReason?: string | undefined;
    /** Error code if denied */
    errorCode?: ErrorCode.PERMISSION_DENIED | ErrorCode.RATE_LIMIT_EXCEEDED;
    /** Rate limit information if applicable */
    rateLimitInfo?: RateLimitInfo | undefined;
    /** Timestamp of check */
    checkedAt: string;
}
/**
 * Rate limit information
 */
export interface RateLimitInfo {
    /** Maximum requests allowed in window */
    limit: number;
    /** Current request count in window */
    current: number;
    /** Window duration in seconds */
    windowSeconds: number;
    /** Seconds until limit resets */
    resetInSeconds: number;
    /** Whether rate limit was exceeded */
    exceeded: boolean;
}
/**
 * Security event for logging
 */
export interface SecurityEvent {
    /** Event type */
    type: 'permission_denied' | 'rate_limit_exceeded' | 'suspicious_source';
    /** Timestamp of event */
    timestamp: string;
    /** Request that triggered the event */
    request: PermissionCheckRequest;
    /** Description of the event */
    description: string;
    /** Additional metadata */
    metadata?: Record<string, unknown>;
}
/**
 * Permission checker configuration
 */
export interface PermissionCheckerConfig {
    /** Allowed source IDs (if empty, all sources allowed) */
    allowedSources?: string[];
    /** Allowed source types (if empty, all types allowed) */
    allowedSourceTypes?: RequestSource['type'][];
    /** Whether rate limiting is enabled */
    rateLimitEnabled?: boolean;
    /** Rate limit configuration */
    rateLimit?: {
        /** Maximum requests per window */
        maxRequests: number;
        /** Window duration in seconds */
        windowSeconds: number;
    };
    /** Custom permission check function */
    customCheck?: (request: PermissionCheckRequest) => Promise<boolean>;
}
/**
 * Permission checker for skill request triage
 *
 * Validates request sources against allowed lists and enforces rate limiting
 * when configured. Logs security events for permission failures.
 *
 * @example
 * ```typescript
 * const checker = new PermissionChecker({
 *   allowedSources: ['cli', 'agent:main', 'user:admin'],
 *   rateLimitEnabled: true,
 *   rateLimit: { maxRequests: 100, windowSeconds: 60 }
 * });
 *
 * const result = await checker.check({
 *   requestId: 'req-123',
 *   source: { id: 'cli', type: 'cli' },
 *   timestamp: new Date().toISOString()
 * });
 * ```
 */
export declare class PermissionChecker {
    /** Logger instance */
    private readonly logger;
    /** Configuration */
    private readonly config;
    /** Rate limit tracking by source ID */
    private readonly rateLimitEntries;
    /** Security events log */
    private readonly securityEvents;
    /**
     * Create a new PermissionChecker
     *
     * @param config - Permission checker configuration
     */
    constructor(config?: PermissionCheckerConfig);
    /**
     * Check permission for a skill request
     *
     * @param request - Request to check
     * @returns Permission check result
     */
    check(request: PermissionCheckRequest): Promise<PermissionCheckResult>;
    /**
     * Check if a request is allowed without full result
     *
     * @param request - Request to check
     * @returns True if allowed, false otherwise
     */
    isAllowed(request: PermissionCheckRequest): Promise<boolean>;
    /**
     * Get recent security events
     *
     * @param limit - Maximum number of events to return
     * @returns Array of security events
     */
    getSecurityEvents(limit?: number): SecurityEvent[];
    /**
     * Clear security events log
     */
    clearSecurityEvents(): void;
    /**
     * Reset rate limit for a source
     *
     * @param sourceId - Source ID to reset
     */
    resetRateLimit(sourceId: string): void;
    /**
     * Reset all rate limits
     */
    resetAllRateLimits(): void;
    /**
     * Add a source to the allowed list
     *
     * @param sourceId - Source ID to allow
     */
    allowSource(sourceId: string): void;
    /**
     * Remove a source from the allowed list
     *
     * @param sourceId - Source ID to remove
     */
    disallowSource(sourceId: string): void;
    /**
     * Check source against allowed list
     *
     * @param request - Request to check
     * @returns Check result
     */
    private checkSource;
    /**
     * Check and update rate limit
     *
     * @param request - Request to check
     * @returns Rate limit info
     */
    private checkRateLimit;
    /**
     * Get rate limit info without incrementing
     *
     * @param sourceId - Source ID
     * @returns Rate limit info
     */
    private getRateLimitInfo;
    /**
     * Log a security event
     *
     * @param event - Event to log
     */
    private logSecurityEvent;
}
/**
 * Create a permission checker instance
 *
 * @param config - Permission checker configuration
 * @returns PermissionChecker instance
 */
export declare function createPermissionChecker(config?: PermissionCheckerConfig): PermissionChecker;
//# sourceMappingURL=permission_checker.d.ts.map