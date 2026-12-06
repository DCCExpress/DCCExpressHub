import { useState } from "react";
import { Button, Group, Select, TextInput } from "@mantine/core";
import type { LayoutView } from "../../models/editor/core/LayoutView";
import { IndustryElement, INDUSTRY_PRESETS } from "../../models/editor/elements/IndustryElement";
import type { IEditableProperty } from "../../models/editor/elements/PropertyDescriptor";
import type { PropertyChangeHandler } from "./propertyPanelTypes";

type Props = { prop: IEditableProperty; industry: IndustryElement; layout: LayoutView; onChange: PropertyChangeHandler };
export default function IndustryCargoSelectPropertyEditor({ prop, industry, layout, onChange }: Props) {
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState("");
  const value = prop.key === "inputCargo" ? industry.inputCargo : industry.outputCargo;
  const cargo = new Map<string, string>();
  const add = (name: string) => { const clean = name.trim(); if (clean && !cargo.has(clean.toLowerCase())) cargo.set(clean.toLowerCase(), clean); };
  for (const preset of INDUSTRY_PRESETS) { add(preset.input); add(preset.output); }
  for (const element of layout.getAllElements()) {
    if (element instanceof IndustryElement) { add(element.inputCargo); add(element.outputCargo); }
  }
  add("Furniture"); add("Containers"); add("Machinery"); add("Chemicals"); add("Gravel");
  const options = [...cargo.values()].sort((a, b) => a.localeCompare(b));
  if (value && !options.includes(value)) options.push(value);
  return <>
    <Select label={prop.label} data={options} value={value || null} searchable clearable
      disabled={prop.readonly === true} placeholder="Select cargo" nothingFoundMessage="No matching cargo"
      onChange={next => onChange(prop, next ?? "")} />
    {!prop.readonly && <Button size="compact-xs" variant="subtle" onClick={() => setAdding(v => !v)}>Add cargo type</Button>}
    {adding && <Group gap="xs" align="end">
      <TextInput value={draft} onChange={e => setDraft(e.currentTarget.value)} placeholder="New cargo type" />
      <Button size="xs" disabled={!draft.trim()} onClick={() => {
        onChange(prop, cargo.get(draft.trim().toLowerCase()) ?? draft.trim());
        setDraft(""); setAdding(false);
      }}>Add</Button>
    </Group>}
  </>;
}
