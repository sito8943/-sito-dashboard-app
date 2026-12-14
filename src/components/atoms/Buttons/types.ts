import type { IconDefinition } from "@fortawesome/fontawesome-svg-core";
import type { FontAwesomeIconProps } from "@fortawesome/react-fontawesome";
import type { IconButtonPropsType } from "@sito/dashboard";

export type IconButtonPropsLocalType = Omit<IconButtonPropsType, "icon"> & {
  icon: IconDefinition;
  iconSize?: FontAwesomeIconProps["size"];
};

export type ToTopPropsType = Omit<
  IconButtonPropsLocalType,
  "icon" | "onClick"
> & {
  icon?: IconDefinition;
  threshold?: number;
  scrollTop?: number;
  scrollLeft?: number;
  /** Accessible label (screen readers); no hover tooltip is shown. */
  tooltip?: string;
  scrollOnClick?: boolean;
  onClick?: () => void;
};
