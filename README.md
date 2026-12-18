# @sito/dashboard-app

`@sito/dashboard-app` is a React 19 component and utilities library for building Sito-style admin dashboards, CRUD screens, and internal tools. It packages UI components, hooks, providers, typed API helpers, and styles in a single npm package.

## Documentation scope and source of truth

| Document                             | Primary audience              | Source of truth for                                       |
| ------------------------------------ | ----------------------------- | --------------------------------------------------------- |
| `README.md` (this file)              | Consumer apps and maintainers | Install, requirements, scripts, doc index                 |
| `AGENTS.md`                          | AI agents and maintainers     | Implementation rules and reference tables                 |
| `docs/CONSUMER_GUIDE.md`             | Consumer apps                 | Providers, components, props, hooks, API clients          |
| `docs/RECIPES.md` (+ split files)    | Consumer apps                 | Index of themed recipe files (layout/data/forms)          |
| `docs/RECIPES_LAYOUT.md`             | Consumer apps                 | Providers, app/auth shells, fallback views, PWA, drawer   |
| `docs/RECIPES_DATA.md`               | Consumer apps                 | CRUD, entity clients, exports                             |
| `docs/RECIPES_FORMS.md`              | Consumer apps                 | Forms, dialogs, tabs/onboarding, feedback, auth, errors   |
| `docs/THEME_AND_CSS.md`              | Consumer apps                 | CSS tokens, theme variables, safe overrides               |
| `docs/TROUBLESHOOTING.md`            | Consumer apps                 | Common provider/typing/styling/auth/routing issues        |
| `docs/ARCHITECTURE_RULES.md`         | Maintainers                   | Internal layering and folder rules                        |
| `docs/TRANSLATIONS_DASHBOARD_APP.md` | Consumer apps                 | i18n keys required by the library                         |
| `.sito/*.md`                         | Internal team and agents      | Upstream `@sito/dashboard` reference (not canonical here) |

Important:

- `@sito/dashboard-app` is **not SSR-compatible**. Browser-only.
- For auth-enabled apps, use `ConfigProvider -> ManagerProvider -> AuthProvider -> NotificationProvider -> DrawerMenuProvider` (`NavbarProvider` when needed; `BottomNavActionProvider` optional for dynamic mobile center actions).
- `Drawer` and `Onboarding` run without `AuthProvider`; guest entry is owned by `Onboarding`.
- `IconButton` differs by package:
  - `@sito/dashboard`: `icon` accepts a React node.
  - `@sito/dashboard-app`: `icon?: IconDefinition` (FontAwesome wrapper export).

## Installation

```bash
npm install @sito/dashboard-app
# or
yarn add @sito/dashboard-app
# or
pnpm add @sito/dashboard-app
```

Peer dependencies:

```bash
npm install \
  react@19.2.7 react-dom@19.2.7 \
  @sito/dashboard@^0.4.7 \
  @sito/ui@^0.11.0 \
  @tanstack/react-query@5.83.0 \
  react-hook-form@7.61.1 \
  @fortawesome/fontawesome-svg-core@7.0.0 \
  @fortawesome/free-solid-svg-icons@7.0.0 \
  @fortawesome/free-regular-svg-icons@7.0.0 \
  @fortawesome/react-fontawesome@3.4.0
```

Supabase backend (optional):

```bash
npm install @supabase/supabase-js@2.100.0
```

## Requirements

- Node.js `22.x` (see `.nvmrc`)
- Browser runtime only (no SSR)
- React `19.2.7`
- React DOM `19.2.7`
- `@tanstack/react-query` `5.83.0`
- `@supabase/supabase-js` `2.100.0` (optional)
- `react-hook-form` `7.61.1`
- `@sito/app-core` `0.1.0-alpha.3` (required peer, exact: owns the REST session; install it with `pnpm add @sito/app-core@0.1.0-alpha.3`)
- `@sito/dashboard` `^0.4.7` (required peer: the library renders its components; the root entry no longer re-exports it since 1.0.0)
- `@sito/ui` `^0.11.0`
- Font Awesome peers per `package.json`

## Quick start

1. Wrap your app with providers in canonical order (or use `AppProviders` / `createAppProviders`).
2. Extend `BaseClient` (or `SupabaseDataClient`) per API resource.
3. Compose pages with `AppShell` + `DashboardHeader` + `DashboardFooter` + `Page` + dialog/form hooks.

Detailed setup, examples, and prop tables live in:

- [Consumer Guide](./docs/CONSUMER_GUIDE.md) — installation, providers, components, props, hooks, API clients.
- [Recipes index](./docs/RECIPES.md) — themed copy-ready snippets: [layout/providers](./docs/RECIPES_LAYOUT.md), [data/CRUD/exports](./docs/RECIPES_DATA.md), [forms/dialogs/UX](./docs/RECIPES_FORMS.md).
- [Theme and CSS](./docs/THEME_AND_CSS.md) — design tokens and safe CSS overrides.
- [Troubleshooting](./docs/TROUBLESHOOTING.md) — provider/typing/styling/auth/routing diagnostics.
- [Translations Reference](./docs/TRANSLATIONS_DASHBOARD_APP.md) — required i18n namespaces and keys.

Default English and Spanish resources for the library's static translation
keys are exported from `@sito/dashboard-app/i18n` as `dashboardAppResources`.
Merge each namespace with app resources so app values can override defaults.
Dynamic entity, route, and error keys still come from the app.

## Core exports

- Layout and navigation: `Page`, `Navbar`, `Drawer`, `BottomNavigation`, `TabsLayout`, `PrettyGrid`, `ToTop`, `ThemeToggle`
- Layout shells: `AppShell`, `AuthShell`, `DashboardHeader`, `DashboardFooter`
- Reusable views: `NotFoundView`, `FeatureUnavailableView`
- Actions and menus: `Actions`, `Action`, `ActionsDropdown`, `Dropdown`, button components
- Dialogs and forms: `Dialog`, `FormDialog`, `ImportDialog`, `ExportDialog`, `PwaUpdateDialog`, form inputs
- Feedback: `NotificationProvider` + `useNotification` (`@sito/ui` toasts), `Loading`, `Empty`, `Error`, `Onboarding`, `OfflineBanner`, `TopBanner`
- Hooks: `useFormDialog`, `usePostDialog`, `usePutDialog`, `useImportDialog`, `useExportDialog`, `useDeleteDialog`, `useMutationForm`, `useDeleteAction`, `useNavbar`, `useTheme`, `useOptionalTheme`, `useOnlineStatus`, `useOnlineStatusSnapshot`, and more — action hooks ship with default `sticky`, `multiple`, `id`, `icon`, `tooltip` and now forward `className`, `iconClassName`, `labelClassName`; only `onClick` is required. `Actions` renders icon-only items with tooltips by default (`showTooltips={true}`) and can opt out per action list.
- Providers and utilities: `ConfigProvider`, `ManagerProvider`, `AppProviders`, `createAppProviders`, `SupabaseManagerProvider`, `AuthProvider`, `SupabaseAuthProvider`, `NotificationProvider`, `DrawerMenuProvider`, `NavbarProvider`, `ThemeProvider` (light/dark, `THEME_BOOT_SCRIPT`), `BottomNavActionProvider`, `useBottomNavAction`, `useOptionalBottomNavAction`, `useRegisterBottomNavAction`, DTOs, API clients (`BaseClient`, `SupabaseDataClient`), `useSupabase`, `filterMenuByFeatureFlags`, `normalizeMenuDividers`.

## Migrating to `@sito/dashboard-app/table` (0.5.0)

0.5.0 adds the `@sito/dashboard-app/table` sub-path. It holds everything that
needs the table half of `@sito/dashboard`. Nothing breaks: the root entry still
exports every symbol below as a deprecated alias. Move the imports now:

| Old import (root `@sito/dashboard-app`)                                                                                                                                     | New import (`@sito/dashboard-app/table`)                       |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------- |
| `Table`, `TableSelectionBar`, `Columns`, `Rows`, `Footer`, `TableHeader`, `TableEmpty`, `ColumnVisibilityMenu`, `ActiveFilters`, `FilterDropdown`, `ArrayChip`, `RangeChip` | same names                                                     |
| `TableOptionsProvider`, `useTableOptions`, `useOptionalTableOptions`                                                                                                        | same names                                                     |
| types `TablePropsType`, `ColumnType`, `TableFilters`, `TableOptionsContextType`, ...                                                                                        | same names                                                     |
| `useDeleteAction`, `useRestoreAction`, `useEditAction`, `useExportAction`, `useImportAction`, `GlobalActions`                                                               | same names                                                     |
| `useExportActionMutate`, `useDeleteDialog`, `useRestoreDialog`, `useImportDialog`, `useExportDialog`                                                                        | same names                                                     |
| `Page` with the filter badge bound to the table                                                                                                                             | `TablePage` (new; `Page` takes an optional `filterCount` prop) |

```ts
// before
import { Table, useTableOptions, useDeleteAction } from "@sito/dashboard-app";
// after
import {
  Table,
  useTableOptions,
  useDeleteAction,
} from "@sito/dashboard-app/table";
```

Table symbols that are plain `@sito/dashboard` exports can also be imported from
`@sito/dashboard` directly.

## Migrating to 1.0.0

1.0.0 removes the blanket `export * from "@sito/dashboard"` from the root entry.
`@sito/dashboard-app` now exports only its own symbols (plus the explicit
`Action`, `Actions`, `ActionsDropdown`, `Button` re-exports and its own
`IconButton`, which keeps wrapping the dashboard one with FontAwesome icons).

- Import every other `@sito/dashboard` symbol (`classNames`, `useTranslation`,
  `Dropdown`, `Table`, ...) directly from `@sito/dashboard`. Table symbols are
  also available from `@sito/dashboard-app/table`.
- `@sito/dashboard` stays a required peer dependency (no longer optional): the
  library renders its components internally.
- Removed export `queryClient` (deprecated singleton) and `createQueryClient`
  from `ManagerProvider`; use `<ManagerProvider queryClient={...}>` or your own
  `QueryClient`. Without the prop, the provider creates one itself.

```ts
// before
import { classNames, useTranslation, Page } from "@sito/dashboard-app";
// after
import { Page } from "@sito/dashboard-app";
import { classNames, useTranslation } from "@sito/dashboard";
```

## Session storage in 1.1.0 (`@sito/app-core`)

REST sessions (`APIClient`, `BaseClient`, `IManager.auth`, `AuthProvider`) run on
the `SessionManager` of `@sito/app-core` (a required peer, exact version
`0.1.0-alpha.3`): one shared instance per storage key gives single-flight
refresh (the rotating refresh token is used once), retry with backoff on
transient failures and a cooldown after they run out. The public API did not
change: `useAuth`, `APIClient`, `BaseClient`, `RestAuthApiClient`, error shape
`{ status, message, requestId? }` and `defaultTokenAcquirer()` work as before.
Supabase clients are untouched and keep their own storage keys.

| Before 1.1.0 (4 loose `localStorage` keys)                                                                            | From 1.1.0                                                                                                |
| --------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| `user` (access token), `user_remember`, `user_refreshToken`, `user_accessTokenExpiresAt` (or the keys you configured) | one JSON entry under `${userKey}:session` (e.g. `user:session`); the 4 keys are still written as a mirror |

- **Migration is automatic.** The first time an `APIClient` finds no session in
  the new entry but the legacy keys present (using the key names you already
  configure: `userKey`, `rememberKey`, `refreshTokenKey`,
  `accessTokenExpiresAtKey`, including `VITE_*` overrides), it moves them in and
  nobody is signed out. A `remember=false` flag is kept as a flag.
- **Mirror.** The legacy keys keep being written on every session change, so
  code that reads them (offline probes, snapshots) and a rollback to 1.0.x keep
  working. Turn it off with `mirrorLegacyKeys: false` once nothing reads them.
- **Logout** (`logoutUser`) clears the new entry and the legacy keys.
- **Multi-tab.** The session is read from storage on every request, so tabs see
  each other's rotated tokens; a tab that loses a refresh race adopts the
  other tab's session instead of signing out. React state (`account`) is not
  synced between tabs (same as before).
- **Cookie mode** (`authMode: "cookie"`, HttpOnly cookie) stores no tokens and
  sends `credentials: "include"`.
- **Storage scope.** Like before, a session signed in without "remember me"
  stays in `localStorage` (it only carries `remember: false`). Pass
  `volatileWhenNotRemembered: true` to keep those in `sessionStorage`.

New optional `authConfig` (`APIClientAuthConfig`) fields:

```ts
{
  sessionStorageKey?: string;          // default `${userKey}:session`
  migrateLegacySession?: boolean;      // default true
  mirrorLegacyKeys?: boolean;          // default true
  volatileWhenNotRemembered?: boolean; // default false
}
```

All clients and the `AuthProvider` of one app must resolve to the same
`sessionStorageKey` (the default does when they share `userKey`). The first
client created for a key decides its refresh endpoint and retry policy, so give
every client the same `authConfig` (wallet's shared `clientConfig`).

## Local development

```bash
git clone https://github.com/sito8943/-sito-dashboard-app.git
cd ./-sito-dashboard-app
nvm use
corepack enable
pnpm install
pnpm run dev
# optional: pnpm run storybook
```

## Scripts

- `pnpm run dev` — Vite dev server
- `pnpm run build` — TypeScript + library build
- `pnpm run preview` — preview built bundle locally
- `pnpm run lint` — Oxlint type-aware check (no writes)
- `pnpm run lint:fix` — Oxlint autofix
- `pnpm run docs:check` — docs policy markers, relative links, version alignment
- `pnpm run dist:check` — built entry paths exist, `.cjs` output is valid CommonJS, `.d.ts` relative imports have `.js` extensions (run after build)
- `pnpm run deps:check` — Knip dependency analysis
- `pnpm run test` — Vitest single run
- `pnpm run test:watch` — Vitest watch mode
- `pnpm run format` — Prettier write
- `pnpm run format:check` — Prettier check
- `pnpm run full` — lint + format + dependencies + docs + build + dist + tests
- `pnpm run storybook` — run Storybook locally
- `pnpm run build-storybook` — static Storybook build

## Validation stack

- `pnpm run lint`
- `pnpm run format:check`
- `pnpm run deps:check`
- `pnpm run docs:check`
- `pnpm run test`
- `pnpm run build`
- `pnpm run dist:check`
- `pnpm run build-storybook`
- `pnpm pack`

## Deployment / release

CI:

- `.github/workflows/ci.yml` — frozen install, full validation, Storybook build,
  and package-content verification on push / PR

Manual release:

```bash
pnpm install --frozen-lockfile
pnpm run full
pnpm run build-storybook
pnpm pack
pnpm publish --access public
git push --follow-tags
```

## Contributing

1. Fork the repo.
2. Branch per feature/fix.
3. Open a PR with change summary + validation notes.

## License

MIT (see `LICENSE`).
