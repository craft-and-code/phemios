# Phémios — Codex instructions

Follow `CLAUDE.md`. At the start of a task read `docs/coding/current-state.md` and the relevant design documentation. Inspect existing abstractions before changing code.

Keep Rust unit tests in sibling `*_tests.rs` files declared with `#[cfg(test)]` and `#[path = "..."]`. Keep TypeScript tests and fixtures in separate test-only files. Preserve test behavior when moving suites; check orphaned tests.

After finishing any work, translate every new or changed interface name and text into English in `src/i18n/en.json`, native errors and accessible names included. Work with untranslated text is not finished.

Run `tools/check.sh` before every commit. Never claim native, cross-platform, audio or server acceptance without executing the corresponding checks. Markdown has no maximum line length.

Before requesting review of a pull request, follow the **Pull requests** section of `CLAUDE.md`: state the checks run and their results, what was tried in the app and with which revisions, and what was not tested. Keep the pull request a draft until then.
