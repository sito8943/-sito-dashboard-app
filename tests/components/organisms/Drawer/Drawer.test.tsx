import { ReactNode } from "react";
import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { Drawer } from "@/components/organisms/Drawer/Drawer";

import type { MenuItemType } from "@/lib";

const { useOptionalAuthContextMock, useConfigMock, useDrawerMenuMock } =
  vi.hoisted(() => ({
    useOptionalAuthContextMock: vi.fn(),
    useConfigMock: vi.fn(),
    useDrawerMenuMock: vi.fn(),
  }));

vi.mock("@sito/dashboard", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
  classNames: (...classes: Array<string | false | null | undefined>) =>
    classes.filter(Boolean).join(" "),
}));

vi.mock("@/providers", async () => {
  return {
    useOptionalAuthContext: () => useOptionalAuthContextMock(),
    useConfig: () => useConfigMock(),
    useDrawerMenu: () => useDrawerMenuMock(),
  };
});

type Keys = "home" | "private";

type LinkProps = {
  children?: ReactNode;
  className?: string;
  tabIndex?: number;
  to: string;
  "aria-label"?: string;
};

const Link = ({ children, to, ...rest }: LinkProps) => (
  <a href={to} {...rest}>
    {children}
  </a>
);

const menuMap: MenuItemType<Keys>[] = [{ page: "home", path: "/home" }];

describe("Drawer", () => {
  beforeEach(() => {
    useOptionalAuthContextMock.mockReturnValue({
      account: { email: "user@test.com" },
    });
    useConfigMock.mockReturnValue({
      linkComponent: Link,
      location: window.location,
    });
    useDrawerMenuMock.mockReturnValue({ dynamicItems: {} });
  });

  it("renders without DrawerMenuProvider", () => {
    expect(() =>
      render(<Drawer<Keys> open={true} onClose={() => {}} menuMap={menuMap} />),
    ).not.toThrow();

    expect(screen.getByText("_pages:home.title")).toBeInTheDocument();
  });

  it("takes Escape before page-level handlers when open", () => {
    const onClose = vi.fn();
    const pageHandler = vi.fn((e: KeyboardEvent) => e.defaultPrevented);
    const pressEscape = () =>
      document.body.dispatchEvent(
        new KeyboardEvent("keydown", {
          key: "Escape",
          bubbles: true,
          cancelable: true,
        }),
      );
    // Registered before the drawer, on bubble, like a page "leave" handler.
    document.addEventListener("keydown", pageHandler);

    const { rerender } = render(
      <Drawer<Keys> open={true} onClose={onClose} menuMap={menuMap} />,
    );
    pressEscape();

    expect(onClose).toHaveBeenCalledTimes(1);
    expect(pageHandler).toHaveLastReturnedWith(true);

    rerender(<Drawer<Keys> open={false} onClose={onClose} menuMap={menuMap} />);
    pressEscape();

    expect(onClose).toHaveBeenCalledTimes(1);
    expect(pageHandler).toHaveLastReturnedWith(false);
    document.removeEventListener("keydown", pageHandler);
  });

  it("uses dynamic drawer items when context is provided", () => {
    useDrawerMenuMock.mockReturnValue({
      dynamicItems: {
        home: [{ id: "child-1", label: "Child label", path: "/home?item=1" }],
      },
    });

    render(<Drawer<Keys> open={true} onClose={() => {}} menuMap={menuMap} />);

    expect(screen.getByText("Child label")).toBeInTheDocument();
  });

  it("renders without auth context and shows guest menu entries", () => {
    useOptionalAuthContextMock.mockReturnValue(undefined);

    render(
      <Drawer<Keys>
        open={true}
        onClose={() => {}}
        menuMap={[
          { page: "home", path: "/home", auth: false },
          { page: "private", path: "/private", auth: true },
        ]}
      />,
    );

    expect(
      screen.getByRole("link", { name: "_accessibility:ariaLabels.home" }),
    ).toHaveAttribute("href", "/home");
    expect(
      screen.queryByRole("link", { name: "_accessibility:ariaLabels.private" }),
    ).toBeNull();
  });
});
