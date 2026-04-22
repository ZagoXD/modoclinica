import { AppData } from "@/lib/api";
import { ActionButton } from "@/components/atoms/action-button";
import { Input } from "@/components/atoms/input";
import { Label } from "@/components/atoms/label";
import { Select } from "@/components/atoms/select";
import { Textarea } from "@/components/atoms/textarea";
import { SectionTitle } from "@/components/molecules/section-title";
import { ShellCard } from "@/components/molecules/shell-card";
import { weekdayOptions } from "@/lib/utils";

export function CatalogoPanel({
  data,
  unitForm,
  setUnitForm,
  hourForm,
  setHourForm,
  providerForm,
  setProviderForm,
  planForm,
  setPlanForm,
  procedureForm,
  setProcedureForm,
  eligibilityForm,
  setEligibilityForm,
  priceTableForm,
  setPriceTableForm,
  procedurePriceForm,
  setProcedurePriceForm,
  onCreateUnit,
  onCreateHour,
  onCreateProvider,
  onCreatePlan,
  onCreateProcedure,
  onCreateEligibility,
  onCreatePriceTable,
  onCreateProcedurePrice,
}: {
  data: AppData;
  unitForm: { name: string; code: string; phone: string; address_line_1: string; city: string; state: string; zipcode: string };
  setUnitForm: React.Dispatch<
    React.SetStateAction<{ name: string; code: string; phone: string; address_line_1: string; city: string; state: string; zipcode: string }>
  >;
  hourForm: { unit: string; weekday: string; open_time: string; close_time: string };
  setHourForm: React.Dispatch<React.SetStateAction<{ unit: string; weekday: string; open_time: string; close_time: string }>>;
  providerForm: { name: string };
  setProviderForm: React.Dispatch<React.SetStateAction<{ name: string }>>;
  planForm: { provider: string; name: string; code: string };
  setPlanForm: React.Dispatch<React.SetStateAction<{ provider: string; name: string; code: string }>>;
  procedureForm: { name: string; code: string; specialty: string; duration_minutes: string; base_price: string; pre_consultation_instructions: string };
  setProcedureForm: React.Dispatch<
    React.SetStateAction<{ name: string; code: string; specialty: string; duration_minutes: string; base_price: string; pre_consultation_instructions: string }>
  >;
  eligibilityForm: { procedure: string; professional: string };
  setEligibilityForm: React.Dispatch<React.SetStateAction<{ procedure: string; professional: string }>>;
  priceTableForm: { name: string; scope_type: string; unit: string; professional: string; insurance_plan: string };
  setPriceTableForm: React.Dispatch<
    React.SetStateAction<{ name: string; scope_type: string; unit: string; professional: string; insurance_plan: string }>
  >;
  procedurePriceForm: { price_table: string; procedure: string; price: string; duration_minutes: string };
  setProcedurePriceForm: React.Dispatch<React.SetStateAction<{ price_table: string; procedure: string; price: string; duration_minutes: string }>>;
  onCreateUnit: () => void;
  onCreateHour: () => void;
  onCreateProvider: () => void;
  onCreatePlan: () => void;
  onCreateProcedure: () => void;
  onCreateEligibility: () => void;
  onCreatePriceTable: () => void;
  onCreateProcedurePrice: () => void;
}) {
  return (
    <div className="space-y-6">
      <ShellCard title="Unidades e funcionamento" subtitle="Cadastre unidades, endereços e horários-base da clínica.">
        <div className="grid gap-6 xl:grid-cols-2">
          <section className="space-y-4">
            <SectionTitle title="Nova unidade" caption="As unidades organizam a operação física da clínica." />
            <div className="grid gap-4 md:grid-cols-2">
              <Label>
                Nome
                <Input value={unitForm.name} onChange={(e) => setUnitForm((c) => ({ ...c, name: e.target.value }))} />
              </Label>
              <Label>
                Código
                <Input value={unitForm.code} onChange={(e) => setUnitForm((c) => ({ ...c, code: e.target.value }))} />
              </Label>
              <Label>
                Telefone
                <Input value={unitForm.phone} onChange={(e) => setUnitForm((c) => ({ ...c, phone: e.target.value }))} />
              </Label>
              <Label>
                CEP
                <Input value={unitForm.zipcode} onChange={(e) => setUnitForm((c) => ({ ...c, zipcode: e.target.value }))} />
              </Label>
              <Label className="md:col-span-2">
                Endereço
                <Input value={unitForm.address_line_1} onChange={(e) => setUnitForm((c) => ({ ...c, address_line_1: e.target.value }))} />
              </Label>
              <Label>
                Cidade
                <Input value={unitForm.city} onChange={(e) => setUnitForm((c) => ({ ...c, city: e.target.value }))} />
              </Label>
              <Label>
                Estado
                <Input value={unitForm.state} onChange={(e) => setUnitForm((c) => ({ ...c, state: e.target.value }))} />
              </Label>
            </div>
            <ActionButton onClick={onCreateUnit}>Salvar unidade</ActionButton>
          </section>

          <section className="space-y-4">
            <SectionTitle title="Horário da unidade" caption="Configure o funcionamento por dia da semana." />
            <div className="grid gap-4 md:grid-cols-2">
              <Label>
                Unidade
                <Select value={hourForm.unit} onChange={(e) => setHourForm((c) => ({ ...c, unit: e.target.value }))}>
                  <option value="">Selecione</option>
                  {data.units.map((unit) => (
                    <option key={unit.id} value={unit.id}>
                      {unit.name}
                    </option>
                  ))}
                </Select>
              </Label>
              <Label>
                Dia
                <Select value={hourForm.weekday} onChange={(e) => setHourForm((c) => ({ ...c, weekday: e.target.value }))}>
                  {weekdayOptions.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </Select>
              </Label>
              <Label>
                Abertura
                <Input type="time" value={hourForm.open_time} onChange={(e) => setHourForm((c) => ({ ...c, open_time: e.target.value }))} />
              </Label>
              <Label>
                Fechamento
                <Input type="time" value={hourForm.close_time} onChange={(e) => setHourForm((c) => ({ ...c, close_time: e.target.value }))} />
              </Label>
            </div>
            <ActionButton variant="secondary" onClick={onCreateHour}>
              Salvar horário
            </ActionButton>
          </section>
        </div>
      </ShellCard>

      <ShellCard title="Convênios, procedimentos e preços" subtitle="Monte o catálogo de atendimento da clínica.">
        <div className="grid gap-6 xl:grid-cols-2">
          <section className="space-y-5">
            <SectionTitle title="Convênios" caption="Cadastre operadora e plano." />
            <div className="grid gap-4 md:grid-cols-2">
              <Label>
                Operadora
                <Input value={providerForm.name} onChange={(e) => setProviderForm({ name: e.target.value })} />
              </Label>
              <div className="flex items-end">
                <ActionButton variant="secondary" onClick={onCreateProvider}>
                  Salvar operadora
                </ActionButton>
              </div>
              <Label>
                Operadora
                <Select value={planForm.provider} onChange={(e) => setPlanForm((c) => ({ ...c, provider: e.target.value }))}>
                  <option value="">Selecione</option>
                  {data.insuranceProviders.map((provider) => (
                    <option key={provider.id} value={provider.id}>
                      {provider.name}
                    </option>
                  ))}
                </Select>
              </Label>
              <Label>
                Plano
                <Input value={planForm.name} onChange={(e) => setPlanForm((c) => ({ ...c, name: e.target.value }))} />
              </Label>
              <Label>
                Código
                <Input value={planForm.code} onChange={(e) => setPlanForm((c) => ({ ...c, code: e.target.value }))} />
              </Label>
            </div>
            <ActionButton variant="secondary" onClick={onCreatePlan}>
              Salvar plano
            </ActionButton>
          </section>

          <section className="space-y-5">
            <SectionTitle title="Procedimento" caption="Defina duração, preço-base e instruções pré-consulta." />
            <div className="grid gap-4 md:grid-cols-2">
              <Label>
                Nome
                <Input value={procedureForm.name} onChange={(e) => setProcedureForm((c) => ({ ...c, name: e.target.value }))} />
              </Label>
              <Label>
                Código
                <Input value={procedureForm.code} onChange={(e) => setProcedureForm((c) => ({ ...c, code: e.target.value }))} />
              </Label>
              <Label>
                Especialidade
                <Select value={procedureForm.specialty} onChange={(e) => setProcedureForm((c) => ({ ...c, specialty: e.target.value }))}>
                  <option value="">Selecione</option>
                  {data.specialties.map((specialty) => (
                    <option key={specialty.id} value={specialty.id}>
                      {specialty.name}
                    </option>
                  ))}
                </Select>
              </Label>
              <Label>
                Duração
                <Input type="number" value={procedureForm.duration_minutes} onChange={(e) => setProcedureForm((c) => ({ ...c, duration_minutes: e.target.value }))} />
              </Label>
              <Label>
                Preco base
                <Input value={procedureForm.base_price} onChange={(e) => setProcedureForm((c) => ({ ...c, base_price: e.target.value }))} />
              </Label>
              <Label className="md:col-span-2">
                Instrucoes
                <Textarea
                  value={procedureForm.pre_consultation_instructions}
                  onChange={(e) => setProcedureForm((c) => ({ ...c, pre_consultation_instructions: e.target.value }))}
                />
              </Label>
            </div>
            <ActionButton onClick={onCreateProcedure}>Salvar procedimento</ActionButton>
          </section>
        </div>

        <div className="mt-8 grid gap-6 xl:grid-cols-3">
          <section className="space-y-4">
            <SectionTitle title="Elegibilidade" caption="Quem pode realizar cada procedimento." />
            <Label>
              Procedimento
              <Select value={eligibilityForm.procedure} onChange={(e) => setEligibilityForm((c) => ({ ...c, procedure: e.target.value }))}>
                <option value="">Selecione</option>
                {data.procedures.map((procedure) => (
                  <option key={procedure.id} value={procedure.id}>
                    {procedure.name}
                  </option>
                ))}
              </Select>
            </Label>
            <Label>
              Profissional
              <Select value={eligibilityForm.professional} onChange={(e) => setEligibilityForm((c) => ({ ...c, professional: e.target.value }))}>
                <option value="">Selecione</option>
                {data.professionals.map((professional) => (
                  <option key={professional.id} value={professional.id}>
                    {professional.first_name} {professional.last_name}
                  </option>
                ))}
              </Select>
            </Label>
            <ActionButton variant="secondary" onClick={onCreateEligibility}>
              Salvar elegibilidade
            </ActionButton>
          </section>

          <section className="space-y-4">
            <SectionTitle title="Tabela de preço" caption="Defina a aplicação por clínica, unidade, profissional ou convênio." />
            <Label>
              Nome
              <Input value={priceTableForm.name} onChange={(e) => setPriceTableForm((c) => ({ ...c, name: e.target.value }))} />
            </Label>
            <Label>
              Escopo
              <Select value={priceTableForm.scope_type} onChange={(e) => setPriceTableForm((c) => ({ ...c, scope_type: e.target.value }))}>
                <option value="tenant">Clínica</option>
                <option value="unit">Unidade</option>
                <option value="professional">Profissional</option>
                <option value="insurance">Convênio</option>
              </Select>
            </Label>
            <Label>
              Unidade
              <Select value={priceTableForm.unit} onChange={(e) => setPriceTableForm((c) => ({ ...c, unit: e.target.value }))}>
                <option value="">Opcional</option>
                {data.units.map((unit) => (
                  <option key={unit.id} value={unit.id}>
                    {unit.name}
                  </option>
                ))}
              </Select>
            </Label>
            <Label>
              Profissional
              <Select value={priceTableForm.professional} onChange={(e) => setPriceTableForm((c) => ({ ...c, professional: e.target.value }))}>
                <option value="">Opcional</option>
                {data.professionals.map((professional) => (
                  <option key={professional.id} value={professional.id}>
                    {professional.first_name} {professional.last_name}
                  </option>
                ))}
              </Select>
            </Label>
            <Label>
              Convênio
              <Select value={priceTableForm.insurance_plan} onChange={(e) => setPriceTableForm((c) => ({ ...c, insurance_plan: e.target.value }))}>
                <option value="">Opcional</option>
                {data.insurancePlans.map((plan) => (
                  <option key={plan.id} value={plan.id}>
                    {plan.provider_name} - {plan.name}
                  </option>
                ))}
              </Select>
            </Label>
            <ActionButton variant="secondary" onClick={onCreatePriceTable}>
              Salvar tabela
            </ActionButton>
          </section>

          <section className="space-y-4">
            <SectionTitle title="Preço por procedimento" caption="Vincule o valor final de um procedimento a uma tabela." />
            <Label>
              Tabela
              <Select value={procedurePriceForm.price_table} onChange={(e) => setProcedurePriceForm((c) => ({ ...c, price_table: e.target.value }))}>
                <option value="">Selecione</option>
                {data.priceTables.map((table) => (
                  <option key={table.id} value={table.id}>
                    {table.name}
                  </option>
                ))}
              </Select>
            </Label>
            <Label>
              Procedimento
              <Select value={procedurePriceForm.procedure} onChange={(e) => setProcedurePriceForm((c) => ({ ...c, procedure: e.target.value }))}>
                <option value="">Selecione</option>
                {data.procedures.map((procedure) => (
                  <option key={procedure.id} value={procedure.id}>
                    {procedure.name}
                  </option>
                ))}
              </Select>
            </Label>
            <Label>
              Preco
              <Input value={procedurePriceForm.price} onChange={(e) => setProcedurePriceForm((c) => ({ ...c, price: e.target.value }))} />
            </Label>
            <Label>
              Duração opcional
              <Input type="number" value={procedurePriceForm.duration_minutes} onChange={(e) => setProcedurePriceForm((c) => ({ ...c, duration_minutes: e.target.value }))} />
            </Label>
            <ActionButton onClick={onCreateProcedurePrice}>Salvar preco</ActionButton>
          </section>
        </div>
      </ShellCard>
    </div>
  );
}
