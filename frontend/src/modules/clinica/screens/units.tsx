"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import {
  Button,
  Card,
  Fault,
  FormDialog,
  Icon,
  Skeleton,
  StatusBadge,
} from "@/design-system";
import type { Unit } from "@/shared/api";
import { ActionForm } from "@/shared/forms";
import {
  createUnit,
  useUnitCalendar,
  useUnitDentists,
  useUnits,
} from "../api/clinic";
import { unitFields, unitPayload } from "../model/unit";
import { WeekStrip, WeekStripSkeleton } from "../ui/week-strip";

function UnitCard({ unit }: { unit: Unit }) {
  const path = "/units/" + unit.id;
  const calendar = useUnitCalendar(path);
  const team = useUnitDentists(path);
  const count = team.data?.length;
  return (
    <li>
      <Link className="unit-card" href={"/configuracoes/unidades/" + unit.id}>
        <span className="unit-card-head">
          <span className="unit-card-icon" aria-hidden="true">
            <Icon name="local" />
          </span>
          <span className="unit-card-title">
            <strong>{unit.name}</strong>
            <small>
              {unit.address} · {unit.city}/{unit.uf}
            </small>
          </span>
          <StatusBadge status={unit.active ? "active" : "inactive"} />
        </span>
        {calendar.data ? (
          <WeekStrip days={calendar.data.weekly} compact />
        ) : (
          <WeekStripSkeleton compact />
        )}
        <span className="unit-card-foot">
          <span>
            {count === undefined
              ? "…"
              : count === 0
                ? "Nenhum dentista atende aqui"
                : count === 1
                  ? "1 dentista atende aqui"
                  : `${count} dentistas atendem aqui`}
          </span>
          <span className="unit-card-more">
            Ver unidade
            <Icon name="proximo" />
          </span>
        </span>
      </Link>
    </li>
  );
}

/** Unidades em cartões com o funcionamento da semana; cada uma abre a própria página. */
export function Units({ editable }: { editable: boolean }) {
  const units = useUnits();
  const router = useRouter();
  const [creating, setCreating] = useState(false);
  return (
    <Card
      title="Unidades"
      description="Endereço, funcionamento, quem atende e exceções de cada unidade."
      actions={
        editable ? (
          <Button size="sm" onClick={() => setCreating(true)}>
            <Icon name="mais" />
            Adicionar unidade
          </Button>
        ) : undefined
      }
    >
      {units.pending && !units.data ? (
        <div
          className="unit-cards"
          role="status"
          aria-label="Carregando unidades…"
        >
          {[0, 1].map((key) => (
            <div key={key} className="unit-card" aria-hidden="true">
              <span className="unit-card-head">
                <Skeleton width="2.25rem" height="2.25rem" />
                <span className="unit-card-title">
                  <Skeleton width="12rem" height="1rem" />
                  <Skeleton width="9rem" />
                </span>
              </span>
              <WeekStripSkeleton compact />
              <Skeleton width="10rem" />
            </div>
          ))}
        </div>
      ) : null}
      <Fault error={units.error} />
      {units.data && !units.data.length ? (
        <p className="muted">Nenhuma unidade cadastrada.</p>
      ) : null}
      {units.data?.length ? (
        <ul className="unit-cards">
          {units.data.map((unit) => (
            <UnitCard key={unit.id} unit={unit} />
          ))}
        </ul>
      ) : null}
      <FormDialog
        open={creating}
        onClose={() => setCreating(false)}
        title="Adicionar unidade"
      >
        <ActionForm
          fields={unitFields()}
          label="Adicionar unidade"
          onSubmit={async (data) => {
            const created = await createUnit(unitPayload(data));
            setCreating(false);
            router.push("/configuracoes/unidades/" + created.id);
          }}
        />
      </FormDialog>
    </Card>
  );
}
