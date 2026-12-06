import { useOptionalTableOptions } from "@sito/dashboard";

// lib
import { BaseEntityDto } from "@/lib";

// components
import { Page } from "./Page";

// types
import { PagePropsType } from "./types";

/**
 * `Page` wired to the table options: the filter action badge shows the
 * active filter count of the surrounding `TableOptionsProvider` (zero when
 * there is none).
 * @param props - Page props (`filterCount` is supplied by this component).
 * @returns Page layout element.
 */
export const TablePage = <TEntity extends BaseEntityDto>(
  props: Omit<PagePropsType<TEntity>, "filterCount">,
) => {
  const filterCount = useOptionalTableOptions()?.countOfFilters ?? 0;
  return <Page<TEntity> {...props} filterCount={filterCount} />;
};
