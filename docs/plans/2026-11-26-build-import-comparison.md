# Build Import and Structured Comparison Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use executing-plans to implement this plan task-by-task.

**Goal:** Import PoB codes/XML, preserve structured data and variants, compare builds, and expose REST endpoints while keeping PoB as calculation source.

**Architecture:** Add a pure TypeScript XML/PoB importer and normalized model, an in-memory repository for imported builds, a structural comparison service, and REST routes that delegate calculations to the existing runner. Unknown XML attributes/elements are retained in `raw` fields.

**Tech Stack:** TypeScript NodeNext, Node zlib, existing PoB Docker runner, Node built-in test runner.

---

### Tasks

1. Define build model and importer contracts.
2. Implement URL-safe PoB decoding, XML validation, size limits, and normalized extraction.
3. Implement variant selection and comparison service.
4. Extend runner request mapping and REST endpoints with in-memory persistence.
5. Add tests/fixtures for imports, variants, comparison, invalid input, and docs.
6. Run typecheck, tests, and Docker-backed checks where available.
