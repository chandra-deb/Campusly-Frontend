# AGENTS.md

## Git push

SSH auth via `~/.ssh/id_ed25519` is working. Use standard SSH-based git commands:

```sh
git push origin <branch>
```

Do not change the `origin` remote or switch its protocol.

## AI phase validation (2026-11-26)

Follow the [AI constitution](https://github.com/chandra-deb/campusly-ai-agent/blob/main/docs/engineering/CONSTITUTION.md) and [active milestones](https://github.com/chandra-deb/campusly-ai-agent/blob/main/docs/engineering/MILESTONES.md). R1–R4 (real-model validation of all existing A–C capabilities) precede D1. For every AI phase, first pass focused deterministic tests, then test real LLM/tool orchestration through H5 against the owner's existing local Campusly dummy-data database, and obtain owner acceptance before advancing. Keep fake mode for regression; verify loading/error/retry, conversation/memory, scoped results and exact human confirmation for writes. Record deterministic and live evidence separately. No production or unapproved rollout.
