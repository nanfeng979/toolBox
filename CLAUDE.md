# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

Please address me as 'Brother Xiang' every time you reply

## Common Commands

```bash
# Development
npm run dev          # Start dev server with HMR

# Build
npm run build        # Type check then build for production

# Preview production build
npm run preview      # Preview the production build locally
```

## Architecture

This is a Vue 3 + TypeScript web application using Vite as the build tool.

### Technology Stack
- **Framework**: Vue 3 with Composition API and `<script setup>` syntax
- **Language**: TypeScript with strict mode enabled
- **Build**: Vite (fast dev server, optimized production builds)
- **Type Checking**: `vue-tsc` for SFC type checking

### Project Structure
```
src/
├── main.ts           # App entry point - creates and mounts Vue instance
├── App.vue           # Root component
├── style.css         # Global styles
├── assets/           # Static assets imported via JS
└── components/       # Vue SFC components
```

### TypeScript Configuration
- Split configs: `tsconfig.app.json` (app code) and `tsconfig.node.json` (build scripts)
- Strict mode with aggressive linting: `noUnusedLocals`, `noUnusedParameters`, `noFallthroughCasesInSwitch`

### Build Process
The build is a two-step process:
1. `vue-tsc -b` - Type checks all Vue SFCs and TypeScript files
2. `vite build` - Bundles for production

Both steps must pass for a successful build. The `-b` flag enables incremental type checking for faster subsequent builds.

### No Testing
No test framework is currently configured. If adding tests, Vitest is recommended as it integrates with Vite and Vue Test Utils.

### No Linting
No ESLint or Prettier is configured. The project relies on TypeScript's strict mode for type safety and unused variable detection.
