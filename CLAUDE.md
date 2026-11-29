# @sito/dashboard-app

Published React 19 UI library with prefab components, on top of `@sito/dashboard` and `@sito/ui`. Browser-only, not SSR-compatible.

On demand: `AGENTS.md` (254 lines: canonical agent rules and reference tables, read before changing public API/components), `README.md` (install, doc index), `docs/CONSUMER_GUIDE.md`, `docs/RECIPES*.md`. `.sito/*` is upstream `@sito/dashboard` reference only, never the primary guide.

## Stack

- React 19, TypeScript 7, Vite 8, Vitest 4, Tailwind 4, Storybook, oxlint, Prettier, knip, Husky, pnpm. Node ^22.13 (`.nvmrc`, keep docs aligned).
- Peer deps: @sito/dashboard, @sito/ui, FontAwesome 7, Supabase JS, TanStack Query 5, react-hook-form 7.

## Commands

- Build: `pnpm build 2>&1 | tail -40`; then `pnpm dist:check`
- Lint: `pnpm lint`; format check: `pnpm format:check`; deps: `pnpm deps:check`
- Tests (all): `pnpm test 2>&1 | tail -40`
- Single test: `pnpm vitest run --reporter=dot tests/components/<path>`
- Docs check (run after doc edits): `pnpm docs:check`
- Everything: `pnpm full`

## Structure

- `src/components/{atoms,molecules,organisms}` - atomic design (imports go down/sideways only); re-export via `src/components/index.ts`.
- `src/{hooks,providers,layouts,views,lib}` - hooks, providers, shells (AppShell/AuthShell), screens, clients/utils. `@/` alias = `src/`.
- `src/main.ts` entry; `src/i18n.ts` second entry (`./i18n`); `theme.css` exported as `./theme.css`.
- `tests/` mirrors `src/` (setup `tests/setup.ts`); `stories/` mirrors levels (`Atoms/…`).
- `docs/`, `scripts/` (check-docs, check-dist), `CHANGELOG.md`.

## Conventions

- Public entrypoint only: `@sito/dashboard-app`; reuse `@sito/ui` / `@sito/dashboard`; no `link:` deps. Publish: maintainer runs `npm publish --access public` from up-to-date `main`.
- Release: branch named after version; PR only bumps `version` (by hand, `npm pkg set` re-sorts peerDependencies) and renames `## [Unreleased]` to `## [x.y.z]` in `CHANGELOG.md`. Merge with `--merge --delete-branch`.
- Documentation policy: `README.md` + `AGENTS.md` are canonical. Public API/behavior change: update `CHANGELOG.md`; keep `AGENTS.md`, `CLAUDE.md`, `README.md` aligned (setup snippets, feature docs); prefer examples using the public entrypoint.
- Provider order: `ConfigProvider` -> `ManagerProvider` (mounts `QueryClientProvider`) -> `AuthProvider` -> `NotificationProvider` -> `DrawerMenuProvider` (`NavbarProvider` if `Navbar`/`useNavbar`). Optional `ThemeProvider` outermost (`AppProviders` `theme` option, not mounted by default; `Navbar` `showThemeToggle` opt-in; `useTheme`/`useOptionalTheme`).
- Keep auth storage key examples aligned between `AuthProvider` and `IManager`/`BaseClient`.
- Doc alignment: `Onboarding` steps are structured objects (`title`, `body`, optional `content`/`image`/`alt`), no translation keys. `ImportDialog`: `renderCustomPreview`, `extraFields` (component), `defaultExtra`/`renderExtraFields` (hook; payload `{ items, override, ...extra }`). Export: direct (`useExportAction` + `useExportActionMutate`) or dialog (`useExportDialog` + `ExportDialog`), same `action()` shape; `useExportDialog` doesn't invalidate or auto-download. `PrettyGrid` infinite-scroll props (`hasMore`, `loadingMore`, `onLoadMore`, `loadMoreComponent`, observer options). `ToTop` props (`threshold`, target coords, icon, tooltip, click behavior).
- `IconButton` takes `icon: IconDefinition` (FontAwesome). No `any`.
- After finishing: `git checkout main`, `git fetch -p`, `git pull --ff-only`, build, delete `node_modules`/junk.

## Don't read

- `node_modules/`, `.pnpm-store/`, `dist/`, `storybook-static/`, `coverage/`, `*.tgz`, `bundle-report.html`, `storybook.log`, `.tmp/`, `pnpm-lock.yaml`.
