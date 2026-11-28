# HacknPlan MCP Documentation

**Version:** 7.2.0
**Last Updated:** December 21, 2025

Complete documentation for the HacknPlan Model Context Protocol (MCP) server.

---

## 🚀 Getting Started

Start here if you're new to the HacknPlan MCP server.

| Guide | Description |
|-------|-------------|
| [Installation](getting-started/installation.md) | Install and build the server |
| [Configuration](getting-started/configuration.md) | Set up API keys and environment |
| [Quick Start](getting-started/quick-start.md) | Your first API calls and workflows |

**Estimated time:** 15 minutes to full setup

---

## 📚 Core API

Essential operations for projects, boards, and work items.

### Project Management
| Guide | Description |
|-------|-------------|
| [Projects](core-api/projects.md) | Create and manage projects |
| [Boards & Sprints](core-api/boards.md) | Sprint planning and tracking |

### Work Items
| Guide | Description |
|-------|-------------|
| [Work Items](core-api/work-items.md) | Tasks, bugs, features - complete CRUD |
| [Comments](core-api/comments.md) | Add and manage comments (markdown support) |
| [Milestones](core-api/milestones.md) | Track major deliverables |
| [Design Elements](core-api/design-elements.md) | Game design documents (GDD) |

---

## ✨ Features

Major features and capabilities.

| Guide | Description |
|-------|-------------|
| [Deletion Safety](features/deletion-safety.md) | Recovery system, 2-step confirmation, persistent cache |
| [Automatic Time Tracking](features/time-tracking.md) | Zero-effort time logging with start/complete workflow |
| [Slim Mode](features/slim-mode.md) | Context optimization (~75% token reduction) |
| [Array-Based API](features/array-api.md) | Unified batch operations (1-100 items) |
| [Tool Search](features/tool-search.md) | Dynamic tool discovery (85% context savings) |

---

## ⚡ Advanced

Power-user features and optimizations.

### Workflows & Operations
| Guide | Description |
|-------|-------------|
| [Workflow Shortcuts](advanced/workflow-shortcuts.md) | start_task, complete_task, create_subtask |
| [Batch Operations](advanced/batch-operations.md) | Search, queries, sprint analytics, dependencies |

### Configuration & Performance
| Guide | Description |
|-------|-------------|
| [Metadata & Configuration](advanced/metadata-config.md) | Stages, categories, tags, users, importance levels |
| [Caching](advanced/caching.md) | Performance optimization, cache management |

---

## 📖 Reference

Practical guides and best practices.

| Guide | Description |
|-------|-------------|
| [Common Patterns](reference/common-patterns.md) | Real-world recipes and workflows |
| [Error Handling](reference/error-handling.md) | Error types, retry logic, troubleshooting |
| [Deprecation Guide](reference/deprecation-guide.md) | Parameter deprecation warnings and migration |
| [Best Practices](reference/best-practices.md) | Optimization tips and recommendations |

---

## 🗂️ Quick Navigation

### By Use Case

**I want to...**
- **Set up the server** → [Installation](getting-started/installation.md) → [Configuration](getting-started/configuration.md)
- **Make my first API call** → [Quick Start](getting-started/quick-start.md)
- **Create and manage tasks** → [Work Items](core-api/work-items.md)
- **Plan sprints** → [Boards & Sprints](core-api/boards.md)
- **Track time automatically** → [Automatic Time Tracking](features/time-tracking.md)
- **Recover deleted items** → [Deletion Safety](features/deletion-safety.md)
- **Reduce token usage** → [Slim Mode](features/slim-mode.md) + [Tool Search](features/tool-search.md)
- **Batch create/update items** → [Array-Based API](features/array-api.md)
- **Understand errors** → [Error Handling](reference/error-handling.md)
- **Optimize performance** → [Caching](advanced/caching.md) + [Best Practices](reference/best-practices.md)

### By Experience Level

**Beginner** (Start here):
1. [Installation](getting-started/installation.md)
2. [Configuration](getting-started/configuration.md)
3. [Quick Start](getting-started/quick-start.md)
4. [Work Items](core-api/work-items.md)
5. [Common Patterns](reference/common-patterns.md)

**Intermediate** (Core features):
1. [Boards & Sprints](core-api/boards.md)
2. [Automatic Time Tracking](features/time-tracking.md)
3. [Workflow Shortcuts](advanced/workflow-shortcuts.md)
4. [Batch Operations](advanced/batch-operations.md)
5. [Error Handling](reference/error-handling.md)

**Advanced** (Optimization):
1. [Slim Mode](features/slim-mode.md)
2. [Tool Search](features/tool-search.md)
3. [Caching](advanced/caching.md)
4. [Deletion Safety](features/deletion-safety.md)
5. [Best Practices](reference/best-practices.md)

---

## 🔍 Find What You Need

### By Feature

- **Time Management:** [Automatic Time Tracking](features/time-tracking.md), [Workflow Shortcuts](advanced/workflow-shortcuts.md)
- **Task Management:** [Work Items](core-api/work-items.md), [Boards & Sprints](core-api/boards.md), [Milestones](core-api/milestones.md)
- **Collaboration:** [Comments](core-api/comments.md), [Design Elements](core-api/design-elements.md)
- **Safety:** [Deletion Safety](features/deletion-safety.md), [Error Handling](reference/error-handling.md)
- **Performance:** [Slim Mode](features/slim-mode.md), [Caching](advanced/caching.md), [Tool Search](features/tool-search.md)
- **Batch Operations:** [Array-Based API](features/array-api.md), [Batch Operations](advanced/batch-operations.md)
- **Configuration:** [Metadata & Config](advanced/metadata-config.md), [Configuration](getting-started/configuration.md)

### By Topic

<details>
<summary><strong>Projects & Organization</strong></summary>

- [Projects](core-api/projects.md) - Project CRUD and metrics
- [Boards & Sprints](core-api/boards.md) - Sprint management
- [Milestones](core-api/milestones.md) - Major deliverables

</details>

<details>
<summary><strong>Tasks & Work Items</strong></summary>

- [Work Items](core-api/work-items.md) - Complete CRUD reference
- [Comments](core-api/comments.md) - Markdown comments
- [Workflow Shortcuts](advanced/workflow-shortcuts.md) - start_task, complete_task
- [Batch Operations](advanced/batch-operations.md) - Search and queries

</details>

<details>
<summary><strong>Time Tracking</strong></summary>

- [Automatic Time Tracking](features/time-tracking.md) - Zero-effort logging
- [Workflow Shortcuts](advanced/workflow-shortcuts.md) - start_task, complete_task
- [Common Patterns](reference/common-patterns.md) - Time tracking workflows

</details>

<details>
<summary><strong>Safety & Recovery</strong></summary>

- [Deletion Safety](features/deletion-safety.md) - Recovery system
- [Error Handling](reference/error-handling.md) - Error types and patterns
- [Best Practices](reference/best-practices.md) - Prevention tips

</details>

<details>
<summary><strong>Performance & Optimization</strong></summary>

- [Slim Mode](features/slim-mode.md) - Context optimization
- [Tool Search](features/tool-search.md) - Dynamic tool loading
- [Caching](advanced/caching.md) - Cache management
- [Best Practices](reference/best-practices.md) - Performance tips

</details>

---

## 📦 Additional Resources

### External Documentation
- **Main README:** [../README.md](../README.md) - Project overview and quick setup
- **API Reference:** [../API-REFERENCE.md](../API-REFERENCE.md) - Complete technical reference (2,912 lines)
- **Claude.ai Guide:** [../CLAUDE.md](../CLAUDE.md) - AI assistant integration guide
- **Deletion Safety:** [../BACKLOG-SAFETY-GUIDE.md](../BACKLOG-SAFETY-GUIDE.md) - Comprehensive safety guide

### GitHub & Support
- **Issues:** [GitHub Issues](https://github.com/ThomasVINADELLE/hnp-mcp/issues)
- **Discussions:** [GitHub Discussions](https://github.com/ThomasVINADELLE/hnp-mcp/discussions)
- **HacknPlan API:** [Official API Docs](https://app.hacknplan.com/api/v0/docs)

---

## 🎯 Quick Links

**Most Popular:**
1. [Quick Start](getting-started/quick-start.md) - Get running in 5 minutes
2. [Work Items](core-api/work-items.md) - Task management reference
3. [Automatic Time Tracking](features/time-tracking.md) - Effortless time logging
4. [Common Patterns](reference/common-patterns.md) - Real-world recipes
5. [Deletion Safety](features/deletion-safety.md) - Recover deleted items

**Essential Setup:**
1. [Installation](getting-started/installation.md)
2. [Configuration](getting-started/configuration.md)
3. [Quick Start](getting-started/quick-start.md)

**Power Features:**
1. [Slim Mode](features/slim-mode.md) - Save 75% tokens
2. [Tool Search](features/tool-search.md) - Save 85% on tool loading
3. [Array-Based API](features/array-api.md) - Batch 100 operations
4. [Workflow Shortcuts](advanced/workflow-shortcuts.md) - Combine operations

---

**Need Help?**
- Start with [Quick Start Guide](getting-started/quick-start.md)
- Check [Common Patterns](reference/common-patterns.md) for recipes
- Review [Error Handling](reference/error-handling.md) if stuck
- See [Best Practices](reference/best-practices.md) for optimization

**Last Updated:** December 21, 2025 | **Version:** 7.2.0
