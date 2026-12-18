// Table sub-path: `@sito/dashboard-app/table`.
// Everything that needs the table half of `@sito/dashboard` lives here. The
// root entry still exposes the own (non-@sito/dashboard) symbols as deprecated
// aliases; the @sito/dashboard ones are no longer re-exported from the root.

// Table components, hooks and providers from @sito/dashboard
export {
  Table,
  Columns,
  ColumnVisibilityMenu,
  Rows,
  TableEmpty,
  TableHeader,
  TableSelectionBar,
  Footer,
  CountOfTotal,
  Navigation,
  PageSize,
  ActiveFilters,
  ArrayChip,
  RangeChip,
  FilterDropdown,
  renderFilterComponent,
  TableOptionsProvider,
  useTableOptions,
  useOptionalTableOptions,
} from "@sito/dashboard";
export type {
  TablePropsType,
  TableOptionsContextType,
  TableOptionsProviderPropsType,
  TableOptionsProviderInitialStateType,
  TableFilters,
  TableHeaderPropsType,
  ColumnType,
  ColumnPropsType,
  ColumnFilterOptions,
  ExpandedRowStateType,
  RowsPropsType,
  FilterDropdownPropsType,
  FilterOptions,
} from "@sito/dashboard";

// Table glue: row/bulk actions, export/import and the CRUD dialogs built on them
export {
  GlobalActions,
  useDeleteAction,
  useRestoreAction,
  useEditAction,
  useExportAction,
  useImportAction,
  useExportActionMutate,
  useDeleteDialog,
  useRestoreDialog,
  useImportDialog,
  useExportDialog,
} from "@/hooks";
export type {
  UseActionPropTypes,
  UseSingleActionPropTypes,
  UseMultipleActionPropTypes,
  UseExportAction,
  UseImportAction,
  UseDeleteDialogPropsType,
} from "@/hooks";

export type {
  UseBaseActionMutate,
  UseExportActionMutatePropsType,
} from "@/hooks/mutate/types";

// Page with the filter badge bound to the table options
export { TablePage } from "@/components/organisms/Page/TablePage";
