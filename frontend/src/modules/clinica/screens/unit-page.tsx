"use client";

import Link from "next/link";
import { useState } from "react";
import {
  Button,
  Fault,
  FormDialog,
  Icon,
  Section,
  SkeletonPage,
  StatusBadge,
  Toast,
} from "@/design-system";
import { ActionForm, WeekEditor } from "@/shared/forms";
import {
  saveUnitWeek,
  updateUnit,
  useClinicSettings,
  useUnitCalendar,
  useUnits,
} from "../api/clinic";
import { unitFields, unitLimits, unitPayload } from "../model/unit";
import { UnitExceptions } from "../ui/unit-exceptions";
import { UnitTeam } from "../ui/unit-team";
import { WeekStrip, WeekStripSkeleton } from "../ui/week-strip";

/**
 * Página de uma unidade: dados, funcionamento semanal, quem atende e exceções,
 * cada parte com a própria ação.
 */
export function UnitPage({ id, editable }: { id: string; editable: boolean }) {
  const units = useUnits();
  const path = "/units/" + id;
  const calendar = useUnitCalendar(path);
  const settings = useClinicSettings();
  const [dialog, setDialog] = useState<"dados" | "funcionamento">();
  const [notice, setNotice] = useState<{ id: number; text: string }>();
  // Depois de salvar, a lista recarrega: a última lida segue na tela para a
  // página não voltar ao esqueleto nem remontar a equipe e as exceções.
  const [shown, setShown] = useState<typeof units.data>();
  if (units.data && units.data !== shown) setShown(units.data);
  const rows = units.data ?? shown;
  const unit = rows?.find((row) => row.id === id);
  const limits = unitLimits(calendar.data?.weekly);
  const done = (text: string) => {
    setDialog(undefined);
    setNotice((last) => ({ id: (last?.id ?? 0) + 1, text }));
  };

  const back = (
    <Link className="back-link" href="/configuracoes/unidades">
      <Icon name="anterior" />
      Unidades
    </Link>
  );
  if (!rows && units.pending)
    return (
      <>
        {back}
        <SkeletonPage cards={3} label="Carregando unidade…" />
      </>
    );
  if (!unit)
    return (
      <>
        {back}
        <Fault error={units.error} />
        {rows ? <p className="muted">Unidade não encontrada.</p> : null}
      </>
    );

  return (
    <div className="unit-page">
      {back}
      <Section
        className="card unit-hero"
        title={
          <>
            {unit.name}
            <StatusBadge status={unit.active ? "active" : "inactive"} />
          </>
        }
        description={
          <>
            {unit.address} · {unit.city}/{unit.uf}
            {unit.postalCode ? " · CEP " + unit.postalCode : ""}
            {unit.phone ? " · " + unit.phone : ""}
            <span className="unit-code">Código {unit.code}</span>
          </>
        }
        actions={
          editable ? (
            <Button
              size="sm"
              variant="secondary"
              onClick={() => setDialog("dados")}
            >
              <Icon name="editar" />
              Editar dados
            </Button>
          ) : undefined
        }
      />
      <Section
        className="card"
        title="Funcionamento"
        description="Os dias e horários em que a unidade abre. O expediente dos dentistas fica dentro deles."
        actions={
          editable ? (
            <Button
              size="sm"
              variant="secondary"
              disabled={!calendar.data}
              onClick={() => setDialog("funcionamento")}
            >
              <Icon name="horario" />
              Editar funcionamento
            </Button>
          ) : undefined
        }
      >
        <Fault error={calendar.error} />
        {calendar.data ? (
          <WeekStrip days={calendar.data.weekly} />
        ) : (
          <WeekStripSkeleton />
        )}
      </Section>
      <UnitTeam
        unit={unit}
        limits={limits}
        defaultStep={settings.data?.slotMinutes ?? 30}
        editable={editable}
      />
      <UnitExceptions
        unit={unit}
        calendar={calendar.data}
        editable={editable}
        onChanged={calendar.reload}
      />
      <FormDialog
        open={dialog === "dados"}
        onClose={() => setDialog(undefined)}
        title="Editar dados da unidade"
      >
        <ActionForm
          fields={unitFields(unit)}
          label="Salvar dados"
          onSubmit={async (data) => {
            await updateUnit(unit.id, unitPayload(data));
            units.reload();
            done("Dados da unidade salvos.");
          }}
        />
      </FormDialog>
      <FormDialog
        open={dialog === "funcionamento"}
        onClose={() => setDialog(undefined)}
        title={"Funcionamento de " + unit.name}
        description="Marque os dias em que a unidade abre. Dias desmarcados ficam fechados."
      >
        <WeekEditor
          label="Funcionamento"
          days={(calendar.data?.weekly ?? []).flatMap((day) =>
            day.opens === null || day.closes === null
              ? []
              : [
                  {
                    weekday: day.weekday,
                    opens: day.opens,
                    closes: day.closes,
                  },
                ],
          )}
          submitLabel="Salvar funcionamento"
          onSubmit={async (days) => {
            await saveUnitWeek(path, {
              days: days.map(({ weekday, opens, closes }) => ({
                weekday,
                opens,
                closes,
              })),
            });
            calendar.reload();
            done("Funcionamento salvo.");
          }}
        />
      </FormDialog>
      {notice ? (
        <Toast key={notice.id} onDone={() => setNotice(undefined)}>
          {notice.text}
        </Toast>
      ) : null}
    </div>
  );
}
