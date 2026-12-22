# DCCExpressHub

These instructions apply throughout this repository.

## Dialogs

Use the shared `AppModal` for all new and redesigned dialogs. Follow the
existing examples in the relevant UI. The Hub component lives in
`web-ui/src/components/common/AppModal.tsx`.

Keep dialog dimensions and action buttons stable when selections, previews
or validation messages change. Allow scrolling on smaller screens.

## Appearance

Follow existing Mantine component and theme conventions. Check that controls,
labels and status indicators remain readable in both light and dark themes.

## Localization

Use the existing i18n system for every new user-facing string, including
tooltips, validation errors and accessibility labels. Add matching keys in
English, German and Hungarian to the appropriate translation files.
The Hub translations live in `web-ui/src/i18n/`.

## Architecture

Check related code before making changes. Follow existing module boundaries,
state management and naming conventions. Reuse shared components and domain
logic. Keep unrelated refactoring out of the change.

## Backward compatibility

Keep existing layouts and configurations usable. When changing stored data,
provide compatible defaults or migrations and verify older files still load
and save without losing settings.

## Train control

- Preserve E-STOP as the highest priority. Keep time-critical braking
  commands ahead of routine operations, including long turnout sequences.
- Prefer shared command-station interfaces and capability checks. Keep
  hardware-specific behavior in the appropriate adapter where possible.
- Move locomotives on a physical layout only with the user's explicit
  permission for that operation. Use simulation for other movement tests.

## Verification and documentation

For Hub regression work, focus on the web-ui frontend and .NET backend.
Leave ESP32 firmware builds and tests out unless explicitly requested.

Run relevant tests and type checks after code changes. Report any checks
that failed or could not run. Update the README and in-app help when adding
user-facing features.

When updating the user guide in DCCExpressHubWeb, verify that the displayed
version matches the Hub version being documented and the last-modified date
reflects the latest guide change. Follow that repository's AGENTS.md.

## Builds and releases

Create ZIP archives, APKs and desktop release builds only when explicitly
requested. Before publishing a release, verify version numbers across the
affected packages and artifacts, check for private data and review licenses
and required third-party credits.

## Private development material

Keep private ideas, unpublished plans and personal notes out of commits,
pull requests and release artifacts unless the user explicitly approves
publishing them. Review staged changes and release contents before publishing.

## Git commits

Preserve the user's Git author and committer identity. For every commit you
create, append the following trailer once, separated from the commit message
body by a blank line. Keep any other trailers in the same final block.

```text
Co-authored-by: codex <codex@openai.com>
```
