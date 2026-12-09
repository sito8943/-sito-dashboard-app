import { useCallback, useEffect, useRef } from "react";
import { FieldValues } from "react-hook-form";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { useFormDialog } from "./useFormDialog";
import { useFormDialogConfirmation } from "./useFormDialogConfirmation";
import { useDialogErrorNotification } from "./useDialogErrorNotification";

// providers
import { useNotification } from "@/providers";
import {
  OpenPutDialogParamsType,
  UsePutDialogPropsType,
  UsePutDialogReturnType,
} from "./types";

/**
 * Creates an edit dialog with get-by-id hydration and update mutation flow.
 * @param props - Put dialog configuration.
 * @returns Form dialog state and handlers.
 */
export const usePutDialog = <
  TDto,
  TMutationDto,
  TMutationOutputDto,
  TFormType extends FieldValues,
>(
  props: UsePutDialogPropsType<
    TDto,
    TMutationDto,
    TMutationOutputDto,
    TFormType
  >,
): UsePutDialogReturnType<TFormType, TDto> => {
  const queryClient = useQueryClient();
  const entityRef = useRef<TDto | undefined>(undefined);

  const {
    mutationFn,
    queryKey,
    onSuccess,
    onSuccessMessage,
    onError,
    formToDto,
    getFunction,
    dtoToForm,
    title,
    confirmation,
    closeOnSubmit,
    ...coreProps
  } = props;
  const dtoToFormRef = useRef(dtoToForm);
  const defaultValuesRef = useRef(coreProps.defaultValues);
  const seededIdRef = useRef<number | undefined>(undefined);

  useEffect(() => {
    dtoToFormRef.current = dtoToForm;
    defaultValuesRef.current = coreProps.defaultValues;
  }, [dtoToForm, coreProps.defaultValues]);

  const notifyError = useDialogErrorNotification();
  const { showSuccessNotification } = useNotification();
  const handleError = onError ?? notifyError;

  const dialogFn = useMutation<TMutationOutputDto, Error, TMutationDto>({
    mutationFn,
  });

  const runMutation = useCallback(
    async (payload: TMutationDto) => {
      try {
        const result = await dialogFn.mutateAsync(payload);
        if (queryKey) {
          await queryClient.invalidateQueries({ queryKey });
        }
        if (onSuccess) {
          await onSuccess(result);
        }
        if (onSuccessMessage) {
          showSuccessNotification({ message: onSuccessMessage });
        }
      } catch (error) {
        handleError(error as Error);
        throw error;
      }
    },
    [
      dialogFn,
      handleError,
      onSuccess,
      onSuccessMessage,
      queryClient,
      queryKey,
      showSuccessNotification,
    ],
  );

  const formCloseRef = useRef<(() => void) | undefined>(undefined);

  const confirmationFlow = useFormDialogConfirmation<TMutationDto>({
    confirmation,
    runMutation,
    onConfirmed: () => formCloseRef.current?.(),
    isMutating: dialogFn.isPending,
  });

  const dialog = useFormDialog<TFormType, TMutationDto>({
    ...coreProps,
    mode: "entity",
    title,
    closeOnSubmit: confirmation ? false : closeOnSubmit,
    onSubmit: async (payload) => {
      if (confirmation) {
        confirmationFlow.capture(payload);
        return;
      }
      await runMutation(payload);
    },
    formToDto: (data) => {
      const formToDtoMapper = formToDto;
      if (formToDtoMapper) return formToDtoMapper(data, entityRef.current);
      return data as unknown as TMutationDto;
    },
  });

  useEffect(() => {
    formCloseRef.current = dialog.handleClose;
  }, [dialog.handleClose]);

  const { reset: resetForm } = dialog;

  const resolveQueryKey = queryKey || ["put-dialog", title];
  const hasDialogId = typeof dialog.id === "number";

  const seeded = hasDialogId && seededIdRef.current === dialog.id;

  const getByIdQuery = useQuery({
    queryFn: () => getFunction(dialog.id as number),
    queryKey: [...resolveQueryKey, dialog.id],
    enabled: dialog.open && hasDialogId,
    // A caller-seeded open must not trigger a request.
    ...(seeded ? { staleTime: Number.POSITIVE_INFINITY } : {}),
  });

  const { openDialog: baseOpenDialog } = dialog;
  const resolveKeyRef = useRef(resolveQueryKey);
  resolveKeyRef.current = resolveQueryKey;

  const openDialog = useCallback(
    (params?: number | OpenPutDialogParamsType<TFormType, TDto>) => {
      if (
        params != null &&
        typeof params === "object" &&
        params.entity !== undefined &&
        typeof params.id === "number"
      ) {
        const { entity, ...rest } = params;
        seededIdRef.current = params.id;
        queryClient.setQueryData([...resolveKeyRef.current, params.id], entity);
        const mapper = dtoToFormRef.current;
        baseOpenDialog({
          ...rest,
          values: (mapper
            ? mapper(entity)
            : entity) as unknown as OpenPutDialogParamsType<
            TFormType,
            TDto
          >["values"],
        });
        return;
      }
      seededIdRef.current = undefined;
      baseOpenDialog(params);
    },
    [baseOpenDialog, queryClient],
  );

  useEffect(() => {
    if (!dialog.open || !hasDialogId) return;

    if (!getByIdQuery.data) {
      // No data yet for this id: never show the previous entity's values.
      resetForm?.((defaultValuesRef.current || {}) as unknown as TFormType);
      return;
    }

    entityRef.current = getByIdQuery.data;

    if (dtoToFormRef.current && resetForm) {
      resetForm(dtoToFormRef.current(getByIdQuery.data));
      return;
    }

    resetForm?.(getByIdQuery.data as unknown as TFormType);
  }, [dialog.open, dialog.id, hasDialogId, getByIdQuery.data, resetForm]);

  useEffect(() => {
    if (dialog.open) return;
    entityRef.current = undefined;
  }, [dialog.open]);

  return {
    ...dialog,
    openDialog,
    // Only while there is no data for the current id; background refetches
    // of already-available data must not flash the loading overlay.
    isLoading: dialog.isLoading || dialogFn.isPending || getByIdQuery.isLoading,
    confirmationProps: confirmationFlow.confirmationProps,
  };
};
