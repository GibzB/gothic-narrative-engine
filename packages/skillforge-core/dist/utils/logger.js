/**
 * Logger utility for Kiro-SkillForge
 * @module skillforge-core/utils/logger
 */
/**
 * Log level enumeration
 */
export var LogLevel;
(function (LogLevel) {
    LogLevel[LogLevel["DEBUG"] = 0] = "DEBUG";
    LogLevel[LogLevel["INFO"] = 1] = "INFO";
    LogLevel[LogLevel["WARN"] = 2] = "WARN";
    LogLevel[LogLevel["ERROR"] = 3] = "ERROR";
    LogLevel[LogLevel["NONE"] = 4] = "NONE";
})(LogLevel || (LogLevel = {}));
/**
 * Default logger configuration
 */
const DEFAULT_CONFIG = {
    level: LogLevel.INFO,
    timestamps: true,
    colors: true,
};
/**
 * ANSI color codes for terminal output
 */
const COLORS = {
    reset: '\x1b[0m',
    dim: '\x1b[2m',
    red: '\x1b[31m',
    yellow: '\x1b[33m',
    blue: '\x1b[34m',
    cyan: '\x1b[36m',
};
/**
 * Level names for display
 */
const LEVEL_NAMES = {
    [LogLevel.DEBUG]: 'DEBUG',
    [LogLevel.INFO]: 'INFO',
    [LogLevel.WARN]: 'WARN',
    [LogLevel.ERROR]: 'ERROR',
    [LogLevel.NONE]: 'NONE',
};
/**
 * Logger class for Kiro-SkillForge
 *
 * Provides structured logging with configurable levels, colors, and formatting.
 */
export class Logger {
    static globalConfig = { ...DEFAULT_CONFIG };
    component;
    config;
    /**
     * Create a new Logger instance
     *
     * @param component - Component name for log prefix
     * @param config - Optional logger configuration
     */
    constructor(component, config) {
        this.component = component;
        this.config = { ...Logger.globalConfig, ...config };
    }
    /**
     * Set global logger configuration
     *
     * @param config - Configuration to apply globally
     */
    static setGlobalConfig(config) {
        Logger.globalConfig = { ...Logger.globalConfig, ...config };
    }
    /**
     * Get global log level
     *
     * @returns Current global log level
     */
    static getGlobalLevel() {
        return Logger.globalConfig.level;
    }
    /**
     * Set global log level
     *
     * @param level - Log level to set
     */
    static setGlobalLevel(level) {
        Logger.globalConfig.level = level;
    }
    /**
     * Log a debug message
     *
     * @param message - Message to log
     * @param data - Optional additional data
     */
    debug(message, data) {
        this.log(LogLevel.DEBUG, message, data);
    }
    /**
     * Log an info message
     *
     * @param message - Message to log
     * @param data - Optional additional data
     */
    info(message, data) {
        this.log(LogLevel.INFO, message, data);
    }
    /**
     * Log a warning message
     *
     * @param message - Message to log
     * @param data - Optional additional data
     */
    warn(message, data) {
        this.log(LogLevel.WARN, message, data);
    }
    /**
     * Log an error message
     *
     * @param message - Message to log
     * @param error - Optional error object or data
     */
    error(message, error) {
        this.log(LogLevel.ERROR, message, error);
    }
    /**
     * Create a child logger with a nested component name
     *
     * @param subcomponent - Subcomponent name
     * @returns New logger with nested component name
     */
    child(subcomponent) {
        return new Logger(`${this.component}:${subcomponent}`, this.config);
    }
    /**
     * Log a message at the specified level
     *
     * @param level - Log level
     * @param message - Message to log
     * @param data - Optional additional data
     */
    log(level, message, data) {
        if (level < this.config.level) {
            return;
        }
        const entry = {
            timestamp: new Date().toISOString(),
            level,
            levelName: LEVEL_NAMES[level],
            component: this.component,
            message,
            data,
        };
        const output = this.formatEntry(entry);
        const stream = this.config.outputStream ?? process.stderr;
        stream.write(output + '\n');
    }
    /**
     * Format a log entry for output
     *
     * @param entry - Log entry to format
     * @returns Formatted string
     */
    formatEntry(entry) {
        const parts = [];
        // Timestamp
        if (this.config.timestamps) {
            const timestamp = this.config.colors
                ? `${COLORS.dim}${entry.timestamp}${COLORS.reset}`
                : entry.timestamp;
            parts.push(timestamp);
        }
        // Level
        const levelStr = this.formatLevel(entry.level);
        parts.push(levelStr);
        // Component
        const component = this.config.colors
            ? `${COLORS.cyan}[${entry.component}]${COLORS.reset}`
            : `[${entry.component}]`;
        parts.push(component);
        // Message
        parts.push(entry.message);
        // Data
        if (entry.data !== undefined) {
            const dataStr = this.formatData(entry.data);
            parts.push(dataStr);
        }
        return parts.join(' ');
    }
    /**
     * Format log level for display
     *
     * @param level - Log level
     * @returns Formatted level string
     */
    formatLevel(level) {
        const name = LEVEL_NAMES[level];
        if (!this.config.colors) {
            return `[${name}]`;
        }
        const color = level === LogLevel.ERROR
            ? COLORS.red
            : level === LogLevel.WARN
                ? COLORS.yellow
                : level === LogLevel.DEBUG
                    ? COLORS.dim
                    : COLORS.blue;
        return `${color}[${name}]${COLORS.reset}`;
    }
    /**
     * Format data for logging
     *
     * @param data - Data to format
     * @returns Formatted data string
     */
    formatData(data) {
        if (data instanceof Error) {
            const errorInfo = {
                name: data.name,
                message: data.message,
                stack: data.stack,
            };
            return '\n' + JSON.stringify(errorInfo, null, 2);
        }
        if (typeof data === 'object' && data !== null) {
            try {
                return '\n' + JSON.stringify(data, null, 2);
            }
            catch {
                return '\n[Unable to serialize data]';
            }
        }
        return String(data);
    }
}
/**
 * Create a logger instance
 *
 * @param component - Component name
 * @param config - Optional configuration
 * @returns Logger instance
 */
export function createLogger(component, config) {
    return new Logger(component, config);
}
//# sourceMappingURL=logger.js.map