import type { ReactNode } from "react";
import "./MovementFields.css";

// Leave navigation and scrolling outside the disabled group. Remount fields
// when a run starts so open selects and file pickers close with the editor.
export default function MovementFields({ readOnly, children }: { readOnly: boolean; children: ReactNode }) {
  return <fieldset key={String(readOnly)} disabled={readOnly} className="movement-fields">
    {children}
  </fieldset>;
}
