"use client";

import { Editor } from "@/shared/forms";
import { type Dentist, dentistFields, dentistPayload } from "../model/dentist";
import { DentistDetails } from "../ui/dentist-details";

export function Dentists({ editable }: { editable: boolean }) {
  return (
    <Editor<Dentist>
      title="Equipe de dentistas"
      singular="dentista"
      path="/dentists"
      editable={editable}
      customEdit
      fields={() => dentistFields()}
      payload={dentistPayload}
      renderDetail={(row, reload) => (
        <DentistDetails row={row} editable={editable} reload={reload} />
      )}
    />
  );
}
