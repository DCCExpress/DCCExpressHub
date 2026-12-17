import { MultiSelect } from "@mantine/core";
import i18next from "i18next";
import type { LayoutView } from "../../models/editor/core/LayoutView";
import { BlockElement } from "../../models/editor/elements/BlockElement";
import type { IndustryElement } from "../../models/editor/elements/IndustryElement";
import type { IEditableProperty } from "../../models/editor/elements/PropertyDescriptor";
import type { PropertyChangeHandler } from "./propertyPanelTypes";

type Props = {
  prop: IEditableProperty;
  industry: IndustryElement;
  layout: LayoutView;
  onChange: PropertyChangeHandler;
};

export default function IndustryBlockSelectPropertyEditor({ prop, industry, layout, onChange }: Props) {
  const blocks = layout.getAllElements().filter((element): element is BlockElement => element instanceof BlockElement);
  const counts = new Map<string, number>();
  for (const block of blocks) {
    if (block.name.trim()) counts.set(block.name, (counts.get(block.name) ?? 0) + 1);
  }
  const options = [...counts.entries()].sort(([a], [b]) => a.localeCompare(b, undefined, { numeric: true }))
    .map(([name, count]) => ({
      value: name,
      label: count === 1 ? name : name + " (duplicate name)",
      disabled: count !== 1,
    }));
  const value = prop.key === "freightTracks" ? industry.freightTracks :
    prop.key === "loadingBlocks" ? industry.loadingBlocks : industry.unloadingBlocks;
  const invalid = value.some(name => counts.get(name) !== 1);
  for (const name of value) if (!counts.has(name)) options.push({ value: name, label: name + " (missing)", disabled: true });
  return (
    <MultiSelect
      label={prop.label}
      placeholder={i18next.t("industry.selectBlock", { defaultValue: "Select blocks" })}
      data={options}
      value={value}
      searchable
      clearable
      disabled={prop.readonly === true}
      nothingFoundMessage={i18next.t("industry.noBlocks", { defaultValue: "No matching blocks" })}
      error={invalid ? i18next.t("industry.invalidBlock", { defaultValue: "Select an existing block with a unique name" }) : undefined}
      onChange={next => onChange(prop, next)}
    />
  );
}
