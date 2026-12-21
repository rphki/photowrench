# Ideas for reusing the development workflow across projects

These are two independent topics for future discussion. Both are outside the scope of
[PW-0014](change-specs/PW-0014-agent-workflow.md) and
[PW-0015](change-specs/PW-0015-main-protection.md). Neither is a prerequisite for either change.

## 1. Scaffold new projects with a template and a skill

Extract the reusable parts of PhotoWrench's development workflow into a project template.
Pair it with a skill that guides an agent through creating a new project, adapting the
template and verifying the setup before the first implementation task.

Questions to revisit:

- Which documents, change spec templates, scripts, hooks and CI settings belong in every project?
- Which inputs should the skill collect, such as the tech stack, test commands and target repository?
- How can the skill verify the setup for people and agents without carrying over PhotoWrench-specific assumptions?

## 2. Maintain shared rules across existing projects

Explore how to maintain common rules in one place so a correction can reach all participating
projects without manually copying it into each repository. Include projects created without
the template.

Questions to revisit:

- Which rules should be shared, and how should a project declare its own exceptions?
- How do centrally referenced rules, versioned packages and automated update PRs compare?
- How can each project review, test and roll back updates while keeping the rules accessible
  to developers, Codex, Claude Code and Cursor?
