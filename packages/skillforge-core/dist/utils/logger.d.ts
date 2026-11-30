/**
 * Logger utility for Kiro-SkillForge
 * @module skillforge-core/utils/logger
 */
/**
 * Log level enumeration
 */
export declare enum LogLevel {
    DEBUG = 0,
    INFO = 1,
    WARN = 2,
    ERROR = 3,
    NONE = 4
}
/**
 * Log entry structure
 */
export interface LogEntry {
    /** Timestamp of the log entry */
    timestamp: string;
    /** Log level */
    level: LogLevel;
    /** Level name as string */
    levelName: string;
    /** Component name */
    component: string;
    /** Log message */
    message: string;
    /** Additional data */
    data?: unknown;
}
/**
 * Logger configuration
 */
export interface LoggerConfig {
    /** Minimum log level to output */
    level: LogLevel;
    /** Whether to include timestamps */
    timestamps: boolean;
    /** Whether to include colors in output */
    colors: boolean;
    /** Custom output stream */
    outputStream?: NodeJS.WriteStream;
}
/**
 * Logger class for Kiro-SkillForge
 *
 * Provides structured logging with configurable levels, colors, and formatting.
 */
export declare class Logger {
    private static globalConfig;
    private readonly component;
    private readonly config;
    /**
     * Create a new Logger instance
     *
     * @param component - Component name for log prefix
     * @param config - Optional logger configuration
     */
    constructor(component: string, config?: Partial<LoggerConfig>);
    /**
     * Set global logger configuration
     *
     * @param config - Configuration to apply globally
     */
    static setGlobalConfig(config: Partial<LoggerConfig>): void;
    /**
     * Get global log level
     *
     * @returns Current global log level
     */
    static getGlobalLevel(): LogLevel;
    /**
     * Set global log level
     *
     * @param level - Log level to set
     */
    static setGlobalLevel(level: LogLevel): void;
    /**
     * Log a debug message
     *
     * @param message - Message to log
     * @param data - Optional additional data
     */
    debug(message: string, data?: unknown): void;
    /**
     * Log an info message
     *
     * @param message - Message to log
     * @param data - Optional additional data
     */
    info(message: string, data?: unknown): void;
    /**
     * Log a warning message
     *
     * @param message - Message to log
     * @param data - Optional additional data
     */
    warn(message: string, data?: unknown): void;
    /**
     * Log an error message
     *
     * @param message - Message to log
     * @param error - Optional error object or data
     */
    error(message: string, error?: unknown): void;
    /**
     * Create a child logger with a nested component name
     *
     * @param subcomponent - Subcomponent name
     * @returns New logger with nested component name
     */
    child(subcomponent: string): Logger;
    /**
     * Log a message at the specified level
     *
     * @param level - Log level
     * @param message - Message to log
     * @param data - Optional additional data
     */
    private log;
    /**
     * Format a log entry for output
     *
     * @param entry - Log entry to format
     * @returns Formatted string
     */
    private formatEntry;
    /**
     * Format log level for display
     *
     * @param level - Log level
     * @returns Formatted level string
     */
    private formatLevel;
    /**
     * Format data for logging
     *
     * @param data - Data to format
     * @returns Formatted data string
     */
    private formatData;
}
/**
 * Create a logger instance
 *
 * @param component - Component name
 * @param config - Optional configuration
 * @returns Logger instance
 */
export declare function createLogger(component: string, config?: Partial<LoggerConfig>): Logger;
//# sourceMappingURL=logger.d.ts.map