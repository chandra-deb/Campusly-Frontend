# AGENTS.md

## Git push

SSH auth via `~/.ssh/id_ed25519` is working. Use standard SSH-based git commands:

```sh
git push origin <branch>
```

Do not change the `origin` remote or switch its protocol.

## AI phase validation (2026-11-26)

Follow the [AI constitution](https://github.com/chandra-deb/campusly-ai-agent/blob/main/docs/engineering/CONSTITUTION.md) and [active milestones](https://github.com/chandra-deb/campusly-ai-agent/blob/main/docs/engineering/MILESTONES.md). R1–R4 (real-model validation of all existing A–C capabilities) precede D1. For every AI phase, first pass focused deterministic tests, then test real LLM/tool orchestration through H5 against the owner's existing local Campusly dummy-data database, and obtain owner acceptance before advancing. Keep fake mode for regression; verify loading/error/retry, conversation/memory, scoped results and exact human confirmation for writes. Record deterministic and live evidence separately. No production or unapproved rollout.

## Tool activity transport (2026-11-26)

R1–R4 require authenticated SSE lifecycle events for actual personal-assistant tool calls, with safe labels, running/completed/failed status and measured duration; the final answer remains a complete message, never streamed model tokens. Follow the [AI architecture](https://github.com/chandra-deb/campusly-ai-agent/blob/main/docs/engineering/ARCHITECTURE.md) and [task queue](https://github.com/chandra-deb/campusly-ai-agent/blob/main/docs/engineering/TASKS.md). Preserve authorization, turn isolation, deadlines, cancellation and explicit write confirmation. R1 establishes the event path; R2–R3 instrument actual calls; R4 verifies live UI and expandable scoped per-turn history. No raw model reasoning or unrestricted tool payloads in the UI.
