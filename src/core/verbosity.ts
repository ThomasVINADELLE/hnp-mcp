/**
 * Global output verbosity state management.
 *
 * Controls whether list operations return full or slim output by default.
 * Can be overridden per-request via tool parameters.
 */

/**
 * Output verbosity level.
 * - 'full': Complete object with all fields (default)
 * - 'slim': Minimal fields for token efficiency
 */
export type OutputVerbosity = 'full' | 'slim';

/**
 * Global verbosity state.
 * Initialized to 'full' but can be overridden by:
 * 1. HACKNPLAN_OUTPUT_VERBOSITY env var on startup
 * 2. set_output_verbosity tool at runtime
 */
let globalVerbosity: OutputVerbosity = 'full';

/**
 * Get current global verbosity setting.
 */
export function getGlobalVerbosity(): OutputVerbosity {
  return globalVerbosity;
}

/**
 * Set global verbosity setting.
 * Used by:
 * - Server initialization (from env var)
 * - set_output_verbosity tool (runtime override)
 */
export function setGlobalVerbosity(verbosity: OutputVerbosity): void {
  globalVerbosity = verbosity;
}

/**
 * Parse verbosity from environment variable or string value.
 * Returns 'full' for invalid values to ensure safe defaults.
 */
export function parseVerbosity(value: string | undefined): OutputVerbosity {
  if (!value) return 'full';
  const normalized = value.toLowerCase().trim();
  if (normalized === 'slim' || normalized === 'full') {
    return normalized as OutputVerbosity;
  }
  return 'full';
}
