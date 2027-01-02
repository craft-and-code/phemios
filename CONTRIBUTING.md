# Contributing to Phémios

Read [AGENTS.md](AGENTS.md) for the project's engineering conventions. For a change that affects architecture, dependencies or shared behavior, discuss the approach in an issue before writing the implementation.

## Start from the current code

- Fetch the upstream repository and start a fresh branch from its latest default branch. Before requesting review, check that your branch still applies cleanly to the current upstream code.
- Limit each pull request to a single feature, fix or coherent change. Keep unrelated cleanup, refactoring and dependency updates in separate pull requests.
- Base each pull request on the current upstream default branch. Do not branch from an open pull request or include its commits. If your change needs another pull request, link it and wait until it is merged, then branch from the updated default branch.

## Desktop interface

For HTML, CSS and other web interface changes, consult the [`modern-web-guidance` skill](https://github.com/GoogleChrome/modern-web-guidance) for current platform and accessibility guidance. Apply it alongside the project's existing design and component conventions. For browser interaction and layout checks, the optional [`playwright` skill](https://github.com/openai/skills/tree/main/skills/.curated/playwright) can help reproduce the affected states.

Follow the visual and interaction standards of the current application. Match its alignment, spacing, colors, typography, control sizes and behavior. Reuse existing components and design tokens first. Introduce a component when the existing controls cannot express the interaction, and explain the choice in the pull request.

Start with the shared controls in `packages/ui` and follow the [interface contract](docs/design/interface.md). Check production styles and layout in the actual host screen. See [UI acceptance](docs/coding/ui-acceptance.md) for the visual and interaction checks.

## Verify your change

1. Test the affected workflow manually in the context users will use. Reproduce the original problem before applying a fix when possible, and exercise a relevant edge case or error state. For interface changes, check the affected screens at typical and narrow widths and include a screenshot or short recording when it helps review.
2. Run two or three AI-assisted review passes. Use them to look for bugs, regressions and missing cases, then check the fixes. Confirm the findings yourself, fix reproducible issues and repeat the affected checks. You are responsible for the submitted change and its test evidence.
3. Run the relevant automated checks locally on the revision you intend to submit. Add focused regression coverage for a bug fix when it can be automated. Use the repository-specific checks below and report any platform, device or scenario you could not verify.

## Prepare the pull request for review

- Use a descriptive title and fill in the pull request template. Summarize the user-visible change, link the related issue and list the exact checks you ran, their results and your manual test steps. Keep credentials, private paths and media you lack permission to share out of examples and attachments.
- Work in a draft while verification is incomplete. Resolve conflicts, run checks locally and group follow-up fixes before pushing a review-ready revision. This helps GitHub Actions validate one complete change and gives reviewers a stable revision to inspect.
- Fix failures caused by your change before requesting another review. If a hosted job fails for an apparent infrastructure reason, link the failing run and include the corresponding local result when available. Keep the verification notes current after each update.

Pull requests submitted for review that do not follow these guidelines will be closed. You are welcome to submit a focused revision after addressing the feedback.

## Phémios checks and design constraints

Run `tools/check.sh` with the reviewed Aède revision before requesting review. For cross-project changes, list the exact Aède and Phémios revisions tested together. Report browser checks, native app checks and physical audio or device checks separately. Follow [CLAUDE.md](CLAUDE.md) for the division of responsibilities between Phémios and the Aède engine.
