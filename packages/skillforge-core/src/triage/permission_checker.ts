/**
 * Permission checker for skill request triage
 * @module skillforge-core/triage/permission_checker
 */

import { Logger } from '../utils/logger.js';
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
 * Rate limit entry for tracking
 */
interface RateLimitEntry {
  /** Request count in current window */
  count: number;
  /** Window start timestamp */
  windowStart: number;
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
export class PermissionChecker {
  /** Logger instance */
  private readonly logger: Logger;

  /** Configuration */
  private readonly config: Required<PermissionCheckerConfig>;

  /** Rate limit tracking by source ID */
  private readonly rateLimitEntries: Map<string, RateLimitEntry> = new Map();

  /** Security events log */
  private readonly securityEvents: SecurityEvent[] = [];

  /**
   * Create a new PermissionChecker
   *
   * @param config - Permission checker configuration
   */
  constructor(config: PermissionCheckerConfig = {}) {
    this.logger = new Logger('PermissionChecker');
    this.config = {
      allowedSources: config.allowedSources ?? [],
      allowedSourceTypes: config.allowedSourceTypes ?? [],
      rateLimitEnabled: config.rateLimitEnabled ?? false,
      rateLimit: config.rateLimit ?? { maxRequests: 100, windowSeconds: 60 },
      customCheck: config.customCheck ?? (async () => true),
    };

    this.logger.debug('PermissionChecker initialized', {
      allowedSources: this.config.allowedSources.length,
      rateLimitEnabled: this.config.rateLimitEnabled,
    });
  }

  /**
   * Check permission for a skill request
   *
   * @param request - Request to check
   * @returns Permission check result
   */
  public async check(request: PermissionCheckRequest): Promise<PermissionCheckResult> {
    const checkedAt = new Date().toISOString();
    this.logger.debug('Checking permission', { requestId: request.requestId, source: request.source.id });

    // Check source against allowed list
    const sourceCheck = this.checkSource(request);
    if (!sourceCheck.allowed) {
      this.logSecurityEvent({
        type: 'permission_denied',
        timestamp: checkedAt,
        request,
        description: sourceCheck.reason ?? 'Source not allowed',
      });

      return {
        allowed: false,
        request,
        denialReason: sourceCheck.reason,
        errorCode: ErrorCode.PERMISSION_DENIED,
        checkedAt,
      };
    }

    // Check rate limit if enabled
    if (this.config.rateLimitEnabled) {
      const rateCheck = this.checkRateLimit(request);
      if (rateCheck.exceeded) {
        this.logSecurityEvent({
          type: 'rate_limit_exceeded',
          timestamp: checkedAt,
          request,
          description: `Rate limit exceeded: ${rateCheck.current}/${rateCheck.limit} requests`,
          metadata: { rateLimitInfo: rateCheck },
        });

        return {
          allowed: false,
          request,
          denialReason: 'Rate limit exceeded',
          errorCode: ErrorCode.RATE_LIMIT_EXCEEDED,
          rateLimitInfo: rateCheck,
          checkedAt,
        };
      }
    }

    // Run custom check if provided
    try {
      const customResult = await this.config.customCheck(request);
      if (!customResult) {
        this.logSecurityEvent({
          type: 'permission_denied',
          timestamp: checkedAt,
          request,
          description: 'Custom permission check failed',
        });

        return {
          allowed: false,
          request,
          denialReason: 'Permission denied by custom check',
          errorCode: ErrorCode.PERMISSION_DENIED,
          checkedAt,
        };
      }
    } catch (error) {
      this.logger.error('Custom permission check error', error);
      return {
        allowed: false,
        request,
        denialReason: error instanceof Error ? error.message : 'Permission check failed',
        errorCode: ErrorCode.PERMISSION_DENIED,
        checkedAt,
      };
    }

    this.logger.debug('Permission granted', { requestId: request.requestId });

    return {
      allowed: true,
      request,
      rateLimitInfo: this.config.rateLimitEnabled
        ? this.getRateLimitInfo(request.source.id)
        : undefined,
      checkedAt,
    };
  }

  /**
   * Check if a request is allowed without full result
   *
   * @param request - Request to check
   * @returns True if allowed, false otherwise
   */
  public async isAllowed(request: PermissionCheckRequest): Promise<boolean> {
    const result = await this.check(request);
    return result.allowed;
  }

  /**
   * Get recent security events
   *
   * @param limit - Maximum number of events to return
   * @returns Array of security events
   */
  public getSecurityEvents(limit = 100): SecurityEvent[] {
    return this.securityEvents.slice(-limit);
  }

  /**
   * Clear security events log
   */
  public clearSecurityEvents(): void {
    this.securityEvents.length = 0;
    this.logger.debug('Security events cleared');
  }

  /**
   * Reset rate limit for a source
   *
   * @param sourceId - Source ID to reset
   */
  public resetRateLimit(sourceId: string): void {
    this.rateLimitEntries.delete(sourceId);
    this.logger.debug('Rate limit reset', { sourceId });
  }

  /**
   * Reset all rate limits
   */
  public resetAllRateLimits(): void {
    this.rateLimitEntries.clear();
    this.logger.debug('All rate limits reset');
  }

  /**
   * Add a source to the allowed list
   *
   * @param sourceId - Source ID to allow
   */
  public allowSource(sourceId: string): void {
    if (!this.config.allowedSources.includes(sourceId)) {
      this.config.allowedSources.push(sourceId);
      this.logger.debug('Source added to allowed list', { sourceId });
    }
  }

  /**
   * Remove a source from the allowed list
   *
   * @param sourceId - Source ID to remove
   */
  public disallowSource(sourceId: string): void {
    const index = this.config.allowedSources.indexOf(sourceId);
    if (index >= 0) {
      this.config.allowedSources.splice(index, 1);
      this.logger.debug('Source removed from allowed list', { sourceId });
    }
  }

  /**
   * Check source against allowed list
   *
   * @param request - Request to check
   * @returns Check result
   */
  private checkSource(
    request: PermissionCheckRequest
  ): { allowed: boolean; reason?: string } {
    // If no allowed list specified, all sources are allowed
    if (this.config.allowedSources.length === 0 && this.config.allowedSourceTypes.length === 0) {
      return { allowed: true };
    }

    // Check source ID against allowed list
    if (this.config.allowedSources.length > 0) {
      const sourceAllowed = this.config.allowedSources.some((allowed) => {
        // Support wildcard matching for prefixes like 'user:*'
        if (allowed.endsWith('*')) {
          return request.source.id.startsWith(allowed.slice(0, -1));
        }
        return request.source.id === allowed;
      });

      if (!sourceAllowed) {
        return {
          allowed: false,
          reason: `Source '${request.source.id}' is not in allowed list`,
        };
      }
    }

    // Check source type against allowed types
    if (this.config.allowedSourceTypes.length > 0) {
      if (!this.config.allowedSourceTypes.includes(request.source.type)) {
        return {
          allowed: false,
          reason: `Source type '${request.source.type}' is not allowed`,
        };
      }
    }

    return { allowed: true };
  }

  /**
   * Check and update rate limit
   *
   * @param request - Request to check
   * @returns Rate limit info
   */
  private checkRateLimit(request: PermissionCheckRequest): RateLimitInfo {
    const sourceId = request.source.id;
    const now = Date.now();
    const windowMs = this.config.rateLimit.windowSeconds * 1000;

    let entry = this.rateLimitEntries.get(sourceId);

    // Initialize or reset window if expired
    if (!entry || now - entry.windowStart >= windowMs) {
      entry = { count: 0, windowStart: now };
      this.rateLimitEntries.set(sourceId, entry);
    }

    // Increment count
    entry.count++;

    const exceeded = entry.count > this.config.rateLimit.maxRequests;
    const resetInSeconds = Math.ceil((entry.windowStart + windowMs - now) / 1000);

    return {
      limit: this.config.rateLimit.maxRequests,
      current: entry.count,
      windowSeconds: this.config.rateLimit.windowSeconds,
      resetInSeconds: Math.max(0, resetInSeconds),
      exceeded,
    };
  }

  /**
   * Get rate limit info without incrementing
   *
   * @param sourceId - Source ID
   * @returns Rate limit info
   */
  private getRateLimitInfo(sourceId: string): RateLimitInfo {
    const now = Date.now();
    const windowMs = this.config.rateLimit.windowSeconds * 1000;
    const entry = this.rateLimitEntries.get(sourceId);

    if (!entry || now - entry.windowStart >= windowMs) {
      return {
        limit: this.config.rateLimit.maxRequests,
        current: 0,
        windowSeconds: this.config.rateLimit.windowSeconds,
        resetInSeconds: 0,
        exceeded: false,
      };
    }

    const resetInSeconds = Math.ceil((entry.windowStart + windowMs - now) / 1000);

    return {
      limit: this.config.rateLimit.maxRequests,
      current: entry.count,
      windowSeconds: this.config.rateLimit.windowSeconds,
      resetInSeconds: Math.max(0, resetInSeconds),
      exceeded: entry.count > this.config.rateLimit.maxRequests,
    };
  }

  /**
   * Log a security event
   *
   * @param event - Event to log
   */
  private logSecurityEvent(event: SecurityEvent): void {
    this.securityEvents.push(event);
    this.logger.warn('Security event', event);
  }
}

/**
 * Create a permission checker instance
 *
 * @param config - Permission checker configuration
 * @returns PermissionChecker instance
 */
export function createPermissionChecker(
  config?: PermissionCheckerConfig
): PermissionChecker {
  return new PermissionChecker(config);
}
