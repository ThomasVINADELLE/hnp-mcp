# Installation

**[← Back to Index](../INDEX.md)** | **[Next: Configuration →](configuration.md)**

---

## Prerequisites

- **Node.js**: 18.x or higher
- **npm**: 8.x or higher
- **Operating System**: Windows, macOS, or Linux

## Installation Steps

### 1. Clone the Repository

```bash
git clone https://github.com/ThomasVINADELLE/hnp-mcp.git
cd hnp-mcp
```

### 2. Install Dependencies

```bash
npm install
```

This installs all required dependencies including:
- `@modelcontextprotocol/sdk` - MCP protocol implementation
- `zod` - Schema validation
- TypeScript compiler and type definitions

### 3. Build TypeScript to JavaScript

```bash
npm run build
```

**Output:** Compiled JavaScript files in `dist/` directory:
- `dist/index.js` - Main server entry point (ESM module)
- `dist/**/*.js` - All source modules compiled

### 4. Verify Build

```bash
ls dist/index.js
# Should show: dist/index.js
```

## Development Installation

For active development with auto-rebuild:

```bash
# Watch mode - automatically rebuilds on file changes
npm run watch

# Or run in development mode with tsx (hot reload)
npm run dev
```

## Build Commands Reference

| Command | Description |
|---------|-------------|
| `npm install` | Install dependencies |
| `npm run build` | Compile TypeScript to `dist/` |
| `npm run watch` | Auto-rebuild on changes |
| `npm run dev` | Development mode with tsx |
| `npm test` | Build and run tests |
| `npm run clean` | Remove `dist/` directory |

## Troubleshooting

### Build Fails with TypeScript Errors

```bash
# Clean build artifacts and rebuild
npm run clean
npm install
npm run build
```

### Missing Dependencies

```bash
# Force reinstall all dependencies
rm -rf node_modules package-lock.json
npm install
```

### Permission Errors on Unix/macOS

```bash
# Ensure npm has correct permissions
sudo chown -R $(whoami) ~/.npm
```

## Next Steps

After successful installation:
1. **[Configure the server →](configuration.md)** - Set up API keys and environment variables
2. **[Quick Start Guide →](quick-start.md)** - Run your first API calls

---

**See Also:**
- [Development Guide](../development/contributing.md) - Setting up development environment
- [Testing Guide](../development/testing.md) - Running tests
- [Project Structure](../development/architecture.md) - Understanding the codebase
