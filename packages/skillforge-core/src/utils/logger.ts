/**
 * Logger utility for Kiro-SkillForge
 * @module skillforge-core/utils/logger
 */

/**
 * Log level enumeration
 */
export enum LogLevel {
  DEBUG = 0,
  INFO = 1,
  WARN = 2,
  ERROR = 3,
  NONE = 4,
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
 * Default logger configuration
 */
const DEFAULT_CONFIG: LoggerConfig = {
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
const LEVEL_NAMES: Record<LogLevel, string> = {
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
  private static globalConfig: LoggerConfig = { ...DEFAULT_CONFIG };

  private readonly component: string;
  private readonly config: LoggerConfig;

  /**
   * Create a new Logger instance
   *
   * @param component - Component name for log prefix
   * @param config - Optional logger configuration
   */
  constructor(component: string, config?: Partial<LoggerConfig>) {
    this.component = component;
    this.config = { ...Logger.globalConfig, ...config };
  }

  /**
   * Set global logger configuration
   *
   * @param config - Configuration to apply globally
   */
  public static setGlobalConfig(config: Partial<LoggerConfig>): void {
    Logger.globalConfig = { ...Logger.globalConfig, ...config };
  }

  /**
   * Get global log level
   *
   * @returns Current global log level
   */
  public static getGlobalLevel(): LogLevel {
    return Logger.globalConfig.level;
  }

  /**
   * Set global log level
   *
   * @param level - Log level to set
   */
  public static setGlobalLevel(level: LogLevel): void {
    Logger.globalConfig.level = level;
  }

  /**
   * Log a debug message
   *
   * @param message - Message to log
   * @param data - Optional additional data
   */
  public debug(message: string, data?: unknown): void {
    this.log(LogLevel.DEBUG, message, data);
  }

  /**
   * Log an info message
   *
   * @param message - Message to log
   * @param data - Optional additional data
   */
  public info(message: string, data?: unknown): void {
    this.log(LogLevel.INFO, message, data);
  }

  /**
   * Log a warning message
   *
   * @param message - Message to log
   * @param data - Optional additional data
   */
  public warn(message: string, data?: unknown): void {
    this.log(LogLevel.WARN, message, data);
  }

  /**
   * Log an error message
   *
   * @param message - Message to log
   * @param error - Optional error object or data
   */
  public error(message: string, error?: unknown): void {
    this.log(LogLevel.ERROR, message, error);
  }

  /**
   * Create a child logger with a nested component name
   *
   * @param subcomponent - Subcomponent name
   * @returns New logger with nested component name
   */
  public child(subcomponent: string): Logger {
    return new Logger(`${this.component}:${subcomponent}`, this.config);
  }

  /**
   * Log a message at the specified level
   *
   * @param level - Log level
   * @param message - Message to log
   * @param data - Optional additional data
   */
  private log(level: LogLevel, message: string, data?: unknown): void {
    if (level < this.config.level) {
      return;
    }

    const entry: LogEntry = {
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
  private formatEntry(entry: LogEntry): string {
    const parts: string[] = [];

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
  private formatLevel(level: LogLevel): string {
    const name = LEVEL_NAMES[level];

    if (!this.config.colors) {
      return `[${name}]`;
    }

    const color =
      level === LogLevel.ERROR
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
  private formatData(data: unknown): string {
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
      } catch {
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
export function createLogger(
  component: string,
  config?: Partial<LoggerConfig>
): Logger {
  return new Logger(component, config);
}
