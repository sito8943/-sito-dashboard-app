import { ReactNode } from "react";
import { act, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { describe, expect, it, vi } from "vitest";

import { usePutDialog } from "@/hooks/dialogs/usePutDialog";

vi.mock("@sito/dashboard", () => ({
  useTranslation: () => ({
    t: (key: string) => key,
  }),
}));

const { showSuccessNotification } = vi.hoisted(() => ({
  showSuccessNotification: vi.fn(),
}));

vi.mock("@/providers", () => ({
  useNotification: () => ({
    showErrorNotification: vi.fn(),
    showStackNotifications: vi.fn(),
    showSuccessNotification,
  }),
}));

type ProductDto = {
  id: number;
  name: string;
};

type ProductUpdateDto = {
  id?: number;
  name: string;
};

type ProductForm = {
  name: string;
};

const createWrapper = () => {
  const queryClient = new QueryClient();
  return ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
};

describe("usePutDialog", () => {
  it("supports id = 0 when loading entity data", async () => {
    const getFunction = vi.fn(async (id: number) => ({
      id,
      name: "Zero Product",
    }));

    const mutationFn = vi.fn(async (payload: ProductUpdateDto) => payload);

    const { result } = renderHook(
      () =>
        usePutDialog<
          ProductDto,
          ProductUpdateDto,
          ProductUpdateDto,
          ProductForm
        >({
          title: "Edit product",
          defaultValues: { name: "" },
          getFunction,
          mutationFn,
          dtoToForm: (dto) => ({ name: dto.name }),
          formToDto: (values, dto) => ({ id: dto?.id, name: values.name }),
          queryKey: ["products"],
        }),
      { wrapper: createWrapper() },
    );

    act(() => {
      result.current.openDialog(0);
    });

    await waitFor(() => {
      expect(getFunction).toHaveBeenCalledWith(0);
      expect(result.current.getValues().name).toBe("Zero Product");
    });
  });

  it("loads by id and submits mapped update payload", async () => {
    const getFunction = vi.fn(async (id: number) => ({
      id,
      name: "Remote Product",
    }));

    const mutationFn = vi.fn(async (payload: ProductUpdateDto) => payload);

    const { result } = renderHook(
      () =>
        usePutDialog<
          ProductDto,
          ProductUpdateDto,
          ProductUpdateDto,
          ProductForm
        >({
          title: "Edit product",
          defaultValues: { name: "" },
          getFunction,
          mutationFn,
          dtoToForm: (dto) => ({ name: dto.name }),
          formToDto: (values, dto) => ({ id: dto?.id, name: values.name }),
          queryKey: ["products"],
        }),
      { wrapper: createWrapper() },
    );

    act(() => {
      result.current.openDialog(7);
    });

    await waitFor(() => {
      expect(getFunction).toHaveBeenCalledWith(7);
      expect(result.current.getValues().name).toBe("Remote Product");
    });

    await act(async () => {
      await result.current.onSubmit({ name: "Updated" });
    });

    await waitFor(() => {
      expect(mutationFn).toHaveBeenCalledWith({ id: 7, name: "Updated" });
    });
  });

  it("rehydrates cached data when reopening the same id", async () => {
    const cachedEntity: ProductDto = { id: 7, name: "Remote Product" };
    const getFunction = vi.fn(async () => cachedEntity);
    const mutationFn = vi.fn(async (payload: ProductUpdateDto) => payload);

    const queryClient = new QueryClient({
      defaultOptions: {
        queries: {
          staleTime: Number.POSITIVE_INFINITY,
        },
      },
    });
    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );

    const { result } = renderHook(
      () =>
        usePutDialog<
          ProductDto,
          ProductUpdateDto,
          ProductUpdateDto,
          ProductForm
        >({
          title: "Edit product",
          defaultValues: { name: "" },
          getFunction,
          mutationFn,
          dtoToForm: (dto) => ({ name: dto.name }),
          formToDto: (values, dto) => ({ id: dto?.id, name: values.name }),
          queryKey: ["products"],
        }),
      { wrapper },
    );

    act(() => {
      result.current.openDialog(7);
    });

    await waitFor(() => {
      expect(result.current.getValues().name).toBe("Remote Product");
    });

    act(() => {
      result.current.setValue("name", "Locally edited");
      result.current.handleClose();
    });

    await waitFor(() => {
      expect(result.current.open).toBe(false);
    });

    act(() => {
      result.current.openDialog(7);
    });

    await waitFor(() => {
      expect(result.current.getValues().name).toBe("Remote Product");
    });
    expect(getFunction).toHaveBeenCalledTimes(1);
  });

  it("shows onSuccessMessage after a successful update", async () => {
    const getFunction = vi.fn(async (id: number) => ({ id, name: "Remote" }));
    const mutationFn = vi.fn(async (payload: ProductUpdateDto) => payload);

    const { result } = renderHook(
      () =>
        usePutDialog<
          ProductDto,
          ProductUpdateDto,
          ProductUpdateDto,
          ProductForm
        >({
          title: "Edit product",
          defaultValues: { name: "" },
          getFunction,
          mutationFn,
          dtoToForm: (dto) => ({ name: dto.name }),
          formToDto: (values, dto) => ({ id: dto?.id, name: values.name }),
          onSuccessMessage: "Updated!",
          queryKey: ["products"],
        }),
      { wrapper: createWrapper() },
    );

    act(() => {
      result.current.openDialog(3);
    });
    await waitFor(() => {
      expect(result.current.getValues().name).toBe("Remote");
    });

    await act(async () => {
      await result.current.onSubmit({ name: "Updated" });
    });

    expect(showSuccessNotification).toHaveBeenCalledWith({
      message: "Updated!",
    });
  });

  const renderPut = (
    getFunction: (id: number) => Promise<ProductDto>,
    queryClient: QueryClient,
  ) =>
    renderHook(
      () =>
        usePutDialog<
          ProductDto,
          ProductUpdateDto,
          ProductUpdateDto,
          ProductForm
        >({
          title: "Edit product",
          defaultValues: { name: "" },
          getFunction,
          mutationFn: async (payload: ProductUpdateDto) => payload,
          dtoToForm: (dto) => ({ name: dto.name }),
          queryKey: ["products"],
        }),
      {
        wrapper: ({ children }: { children: ReactNode }) => (
          <QueryClientProvider client={queryClient}>
            {children}
          </QueryClientProvider>
        ),
      },
    );

  it("does not report loading during a background refetch", async () => {
    let resolveSecond: (() => void) | undefined;
    let calls = 0;
    const getFunction = vi.fn(async (id: number) => {
      calls += 1;
      if (calls > 1) {
        await new Promise<void>((resolve) => {
          resolveSecond = resolve;
        });
      }
      return { id, name: `Name ${calls}` };
    });
    const queryClient = new QueryClient();
    const { result } = renderPut(getFunction, queryClient);

    act(() => result.current.openDialog(1));
    await waitFor(() => expect(result.current.getValues().name).toBe("Name 1"));
    expect(result.current.isLoading).toBe(false);

    act(() => result.current.handleClose());
    act(() => result.current.openDialog(1));

    await waitFor(() => expect(getFunction).toHaveBeenCalledTimes(2));
    expect(result.current.isLoading).toBe(false);

    await act(async () => resolveSecond?.());
  });

  it("never shows the previous entity's values when switching ids", async () => {
    let resolveB: (() => void) | undefined;
    const getFunction = vi.fn(async (id: number) => {
      if (id === 2) {
        await new Promise<void>((resolve) => {
          resolveB = resolve;
        });
      }
      return { id, name: id === 1 ? "First" : "Second" };
    });
    const { result } = renderPut(getFunction, new QueryClient());

    act(() => result.current.openDialog(1));
    await waitFor(() => expect(result.current.getValues().name).toBe("First"));

    act(() => result.current.handleClose());
    act(() => result.current.openDialog(2));

    await waitFor(() => expect(result.current.isLoading).toBe(true));
    expect(result.current.getValues().name).toBe("");

    await act(async () => resolveB?.());
    await waitFor(() => expect(result.current.getValues().name).toBe("Second"));
    expect(result.current.isLoading).toBe(false);
  });

  it("opens with a seeded entity without fetching, later unseeded open fetches", async () => {
    const getFunction = vi.fn(async (id: number) => ({
      id,
      name: "Fetched",
    }));
    const queryClient = new QueryClient();
    const { result } = renderPut(getFunction, queryClient);

    act(() =>
      result.current.openDialog({ id: 5, entity: { id: 5, name: "Seeded" } }),
    );

    await waitFor(() => expect(result.current.getValues().name).toBe("Seeded"));
    expect(result.current.isLoading).toBe(false);
    expect(getFunction).toHaveBeenCalledTimes(0);
    expect(queryClient.getQueryData(["products", 5])).toEqual({
      id: 5,
      name: "Seeded",
    });

    act(() => result.current.handleClose());
    await waitFor(() => expect(result.current.open).toBe(false));
    act(() => result.current.openDialog(5));

    await waitFor(() => expect(getFunction).toHaveBeenCalledWith(5));
    await waitFor(() =>
      expect(result.current.getValues().name).toBe("Fetched"),
    );
  });
});
