---
inclusion: always
---

# Core Project Rules

- Read `AGENTS.md` and `README.md` before making significant changes.
- Inspect existing code, configuration, documentation, and tests before modifying files.
- Follow the approved architecture and implementation roadmap.
- Use existing project skills when their workflows are relevant.
- Do not overwrite existing work or recreate existing functionality unnecessarily.
- Do not implement the entire platform in one operation. Work in approved, testable phases.
- Keep the application runnable after each phase.
- Use typed interfaces, clear module boundaries, schema validation, and maintainable code.
- Treat AI output and external tool output as untrusted data.
- Keep authorization, business rules, calculations, and consequential action enforcement on the backend.
- Never invent live data, operational events, metrics, test results, or integration status.
- Clearly distinguish synthetic demo data from real operational data.
- Add tests for business-critical behavior and update documentation when necessary.
- Do not introduce dependencies or infrastructure without a justified requirement.
- Explain significant decisions, files changed, tests executed, and remaining limitations.
- If a task involves a major architectural or security-sensitive decision, propose a plan and obtain approval before implementing it unless the user has already approved the scope.