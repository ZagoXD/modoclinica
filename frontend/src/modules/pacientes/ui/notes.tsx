"use client";

import { Fault, Items, Section, SkeletonText } from "@/design-system";
import { type Actor } from "@/shared/api";
import { ActionForm, field, nullable, text } from "@/shared/forms";
import { dateTime } from "@/shared/lib";
import { saveNote, usePatientNotes } from "../api/patients";
import { noteOptions } from "../model/permissions";

export function Notes({
  path,
  actor,
  writable,
  zone,
}: {
  path: string;
  actor: Actor;
  writable: boolean;
  zone: string;
}) {
  const notes = usePatientNotes(path);
  return (
    <Section title="Notas internas" level={3}>
      {notes.pending ? <SkeletonText /> : null}
      <Fault error={notes.error} />
      <Items items={notes.data}>
        {(rows) => (
          <ul className="records">
            {rows.map((note) => (
              <li key={note.id}>
                <div>
                  <small>
                    {note.parentId ? "Adendo" : "Nota"} ·{" "}
                    {note.authorName ?? "Autor indisponível"} ·{" "}
                    {dateTime(note.createdAt, zone)}
                  </small>
                  <p>{note.body}</p>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Items>
      {writable ? (
        <ActionForm
          label="Salvar nota"
          reset
          fields={[
            field("body", "Nota operacional", {
              type: "textarea",
              required: true,
            }),
            field("parentId", "Adendo de uma nota", {
              options: noteOptions(notes.data, actor),
            }),
          ]}
          onSubmit={async (data) => {
            await saveNote(path, {
              body: text(data, "body"),
              parentId: nullable(data, "parentId"),
            });
            notes.reload();
          }}
        />
      ) : null}
    </Section>
  );
}
