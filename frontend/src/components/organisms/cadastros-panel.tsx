import { AppData } from "@/lib/api";
import { ActionButton } from "@/components/atoms/action-button";
import { Input } from "@/components/atoms/input";
import { Label } from "@/components/atoms/label";
import { Select } from "@/components/atoms/select";
import { Textarea } from "@/components/atoms/textarea";
import { SectionTitle } from "@/components/molecules/section-title";
import { ShellCard } from "@/components/molecules/shell-card";
import { getRoleNameByCode } from "@/lib/presentation";
import { weekdayOptions } from "@/lib/utils";

export function CadastrosPanel({
  data,
  filteredPatients,
  patientQuery,
  setPatientQuery,
  patientForm,
  setPatientForm,
  responsibleForm,
  setResponsibleForm,
  noteForm,
  setNoteForm,
  specialtyForm,
  setSpecialtyForm,
  professionalForm,
  setProfessionalForm,
  assignmentForm,
  setAssignmentForm,
  scheduleForm,
  setScheduleForm,
  userForm,
  setUserForm,
  onCreatePatient,
  onCreateResponsibleParty,
  onCreatePatientNote,
  onCreateSpecialty,
  onCreateProfessional,
  onCreateAssignment,
  onCreateSchedule,
  onCreateUser,
  canManageUsers,
}: {
  data: AppData;
  filteredPatients: AppData["patients"];
  patientQuery: string;
  setPatientQuery: (value: string) => void;
  patientForm: { full_name: string; cpf: string; phone: string; whatsapp: string; email: string; insurance_plan: string };
  setPatientForm: React.Dispatch<React.SetStateAction<{ full_name: string; cpf: string; phone: string; whatsapp: string; email: string; insurance_plan: string }>>;
  responsibleForm: { patient: string; full_name: string; relation: string; phone: string };
  setResponsibleForm: React.Dispatch<React.SetStateAction<{ patient: string; full_name: string; relation: string; phone: string }>>;
  noteForm: { patient: string; body: string };
  setNoteForm: React.Dispatch<React.SetStateAction<{ patient: string; body: string }>>;
  specialtyForm: { name: string };
  setSpecialtyForm: React.Dispatch<React.SetStateAction<{ name: string }>>;
  professionalForm: { first_name: string; last_name: string; email: string; phone: string; license_number: string; specialty_ids: number[] };
  setProfessionalForm: React.Dispatch<
    React.SetStateAction<{ first_name: string; last_name: string; email: string; phone: string; license_number: string; specialty_ids: number[] }>
  >;
  assignmentForm: { professional: string; unit: string; room_name: string };
  setAssignmentForm: React.Dispatch<React.SetStateAction<{ professional: string; unit: string; room_name: string }>>;
  scheduleForm: { professional: string; unit: string; weekday: string; start_time: string; end_time: string; slot_minutes: string };
  setScheduleForm: React.Dispatch<
    React.SetStateAction<{ professional: string; unit: string; weekday: string; start_time: string; end_time: string; slot_minutes: string }>
  >;
  userForm: { email: string; username: string; first_name: string; last_name: string; phone: string; role: string; unit: string; password: string };
  setUserForm: React.Dispatch<
    React.SetStateAction<{ email: string; username: string; first_name: string; last_name: string; phone: string; role: string; unit: string; password: string }>
  >;
  onCreatePatient: () => void;
  onCreateResponsibleParty: () => void;
  onCreatePatientNote: () => void;
  onCreateSpecialty: () => void;
  onCreateProfessional: () => void;
  onCreateAssignment: () => void;
  onCreateSchedule: () => void;
  onCreateUser: () => void;
  canManageUsers: boolean;
}) {
  return (
    <div className="space-y-6">
      <ShellCard title="Pacientes" subtitle="Cadastre pacientes, responsáveis e observações clínicas.">
        <div className="grid gap-6 xl:grid-cols-2">
          <section className="space-y-4">
            <SectionTitle title="Novo paciente" caption="Com deduplicação por CPF e telefone dentro da clínica." />
            <div className="grid gap-4 md:grid-cols-2">
              <Label>
                Nome completo
                <Input value={patientForm.full_name} onChange={(e) => setPatientForm((c) => ({ ...c, full_name: e.target.value }))} />
              </Label>
              <Label>
                CPF
                <Input value={patientForm.cpf} onChange={(e) => setPatientForm((c) => ({ ...c, cpf: e.target.value }))} />
              </Label>
              <Label>
                Telefone
                <Input value={patientForm.phone} onChange={(e) => setPatientForm((c) => ({ ...c, phone: e.target.value }))} />
              </Label>
              <Label>
                WhatsApp
                <Input value={patientForm.whatsapp} onChange={(e) => setPatientForm((c) => ({ ...c, whatsapp: e.target.value }))} />
              </Label>
              <Label>
                Email
                <Input value={patientForm.email} onChange={(e) => setPatientForm((c) => ({ ...c, email: e.target.value }))} />
              </Label>
              <Label>
                Convênio
                <Select value={patientForm.insurance_plan} onChange={(e) => setPatientForm((c) => ({ ...c, insurance_plan: e.target.value }))}>
                  <option value="">Sem convênio</option>
                  {data.insurancePlans.map((plan) => (
                    <option key={plan.id} value={plan.id}>
                      {plan.provider_name} - {plan.name}
                    </option>
                  ))}
                </Select>
              </Label>
            </div>
            <ActionButton onClick={onCreatePatient}>Salvar paciente</ActionButton>
          </section>

          <section className="space-y-4">
            <SectionTitle title="Buscar pacientes" caption="Filtre por nome, CPF, telefone ou email." />
            <Input placeholder="Buscar paciente" value={patientQuery} onChange={(event) => setPatientQuery(event.target.value)} />
            <div className="max-h-96 space-y-3 overflow-auto pr-1">
              {filteredPatients.map((patient) => (
                <article key={patient.id} className="rounded-[22px] border border-[var(--line)] bg-white/70 p-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <h3 className="font-semibold">{patient.full_name}</h3>
                      <p className="text-xs text-[var(--muted)]">
                        {patient.phone ?? "Sem telefone"} · {patient.insurance_plan_name ?? "Particular"}
                      </p>
                    </div>
                      <p className="text-xs text-[var(--muted)]">CPF {patient.cpf ?? "não informado"}</p>
                  </div>
                </article>
              ))}
            </div>
          </section>
        </div>

        <div className="mt-8 grid gap-6 xl:grid-cols-2">
          <section className="space-y-4">
            <SectionTitle title="Responsavel" caption="Vincule responsaveis a pacientes menores ou dependentes." />
            <div className="grid gap-4 md:grid-cols-2">
              <Label>
                Paciente
                <Select value={responsibleForm.patient} onChange={(e) => setResponsibleForm((c) => ({ ...c, patient: e.target.value }))}>
                  <option value="">Selecione</option>
                  {data.patients.map((patient) => (
                    <option key={patient.id} value={patient.id}>
                      {patient.full_name}
                    </option>
                  ))}
                </Select>
              </Label>
              <Label>
                Nome
                <Input value={responsibleForm.full_name} onChange={(e) => setResponsibleForm((c) => ({ ...c, full_name: e.target.value }))} />
              </Label>
              <Label>
                Relação
                <Input value={responsibleForm.relation} onChange={(e) => setResponsibleForm((c) => ({ ...c, relation: e.target.value }))} />
              </Label>
              <Label>
                Telefone
                <Input value={responsibleForm.phone} onChange={(e) => setResponsibleForm((c) => ({ ...c, phone: e.target.value }))} />
              </Label>
            </div>
            <ActionButton variant="secondary" onClick={onCreateResponsibleParty}>
              Salvar responsavel
            </ActionButton>
          </section>

          <section className="space-y-4">
            <SectionTitle title="Nota do paciente" caption="Registre observações internas e contexto de atendimento." />
            <Label>
              Paciente
              <Select value={noteForm.patient} onChange={(e) => setNoteForm((c) => ({ ...c, patient: e.target.value }))}>
                <option value="">Selecione</option>
                {data.patients.map((patient) => (
                  <option key={patient.id} value={patient.id}>
                    {patient.full_name}
                  </option>
                ))}
              </Select>
            </Label>
            <Label>
              Conteudo
              <Textarea value={noteForm.body} onChange={(e) => setNoteForm((c) => ({ ...c, body: e.target.value }))} />
            </Label>
            <ActionButton variant="secondary" onClick={onCreatePatientNote}>
              Salvar nota
            </ActionButton>
          </section>
        </div>
      </ShellCard>

      <ShellCard title="Equipe clínica" subtitle="Especialidades, profissionais, vínculo por unidade e horários de atendimento.">
        <div className="grid gap-6 xl:grid-cols-2">
          <section className="space-y-5">
            <SectionTitle title="Especialidade e profissional" caption="Base do corpo clínico da operação." />
            <div className="grid gap-4 md:grid-cols-2">
              <Label>
                Nova especialidade
                <Input value={specialtyForm.name} onChange={(e) => setSpecialtyForm({ name: e.target.value })} />
              </Label>
              <div className="flex items-end">
                <ActionButton variant="secondary" onClick={onCreateSpecialty}>
                  Salvar especialidade
                </ActionButton>
              </div>
            </div>
            <div className="grid gap-4 md:grid-cols-2">
              <Label>
                Nome
                <Input value={professionalForm.first_name} onChange={(e) => setProfessionalForm((c) => ({ ...c, first_name: e.target.value }))} />
              </Label>
              <Label>
                Sobrenome
                <Input value={professionalForm.last_name} onChange={(e) => setProfessionalForm((c) => ({ ...c, last_name: e.target.value }))} />
              </Label>
              <Label>
                Email
                <Input value={professionalForm.email} onChange={(e) => setProfessionalForm((c) => ({ ...c, email: e.target.value }))} />
              </Label>
              <Label>
                Telefone
                <Input value={professionalForm.phone} onChange={(e) => setProfessionalForm((c) => ({ ...c, phone: e.target.value }))} />
              </Label>
              <Label>
                CRO
                <Input value={professionalForm.license_number} onChange={(e) => setProfessionalForm((c) => ({ ...c, license_number: e.target.value }))} />
              </Label>
              <Label>
                Especialidades
                <Select
                  multiple
                  value={professionalForm.specialty_ids.map(String)}
                  onChange={(event) =>
                    setProfessionalForm((current) => ({
                      ...current,
                      specialty_ids: Array.from(event.target.selectedOptions).map((option) => Number(option.value)),
                    }))
                  }
                  className="min-h-32"
                >
                  {data.specialties.map((specialty) => (
                    <option key={specialty.id} value={specialty.id}>
                      {specialty.name}
                    </option>
                  ))}
                </Select>
              </Label>
            </div>
            <ActionButton onClick={onCreateProfessional}>Salvar profissional</ActionButton>
          </section>

          <section className="space-y-5">
            <SectionTitle title="Vínculos e horários" caption="Vincule o profissional à unidade, sala e agenda semanal." />
            <div className="grid gap-4 md:grid-cols-3">
              <Label>
                Profissional
                <Select value={assignmentForm.professional} onChange={(e) => setAssignmentForm((c) => ({ ...c, professional: e.target.value }))}>
                  <option value="">Selecione</option>
                  {data.professionals.map((professional) => (
                    <option key={professional.id} value={professional.id}>
                      {professional.first_name} {professional.last_name}
                    </option>
                  ))}
                </Select>
              </Label>
              <Label>
                Unidade
                <Select value={assignmentForm.unit} onChange={(e) => setAssignmentForm((c) => ({ ...c, unit: e.target.value }))}>
                  <option value="">Selecione</option>
                  {data.units.map((unit) => (
                    <option key={unit.id} value={unit.id}>
                      {unit.name}
                    </option>
                  ))}
                </Select>
              </Label>
              <Label>
                Sala
                <Input value={assignmentForm.room_name} onChange={(e) => setAssignmentForm((c) => ({ ...c, room_name: e.target.value }))} />
              </Label>
            </div>
            <ActionButton variant="secondary" onClick={onCreateAssignment}>
              Salvar vinculo
            </ActionButton>
            <div className="grid gap-4 md:grid-cols-3">
              <Label>
                Profissional
                <Select value={scheduleForm.professional} onChange={(e) => setScheduleForm((c) => ({ ...c, professional: e.target.value }))}>
                  <option value="">Selecione</option>
                  {data.professionals.map((professional) => (
                    <option key={professional.id} value={professional.id}>
                      {professional.first_name} {professional.last_name}
                    </option>
                  ))}
                </Select>
              </Label>
              <Label>
                Unidade
                <Select value={scheduleForm.unit} onChange={(e) => setScheduleForm((c) => ({ ...c, unit: e.target.value }))}>
                  <option value="">Selecione</option>
                  {data.units.map((unit) => (
                    <option key={unit.id} value={unit.id}>
                      {unit.name}
                    </option>
                  ))}
                </Select>
              </Label>
              <Label>
                Dia da semana
                <Select value={scheduleForm.weekday} onChange={(e) => setScheduleForm((c) => ({ ...c, weekday: e.target.value }))}>
                  {weekdayOptions.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </Select>
              </Label>
              <Label>
                Inicio
                <Input type="time" value={scheduleForm.start_time} onChange={(e) => setScheduleForm((c) => ({ ...c, start_time: e.target.value }))} />
              </Label>
              <Label>
                Fim
                <Input type="time" value={scheduleForm.end_time} onChange={(e) => setScheduleForm((c) => ({ ...c, end_time: e.target.value }))} />
              </Label>
              <Label>
                Slot
                <Input type="number" value={scheduleForm.slot_minutes} onChange={(e) => setScheduleForm((c) => ({ ...c, slot_minutes: e.target.value }))} />
              </Label>
            </div>
            <ActionButton variant="secondary" onClick={onCreateSchedule}>
              Salvar horário
            </ActionButton>
          </section>
        </div>
      </ShellCard>

      {canManageUsers ? (
        <ShellCard title="Usuários internos" subtitle="Crie perfis com papel e unidade padrão para a operação.">
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
          <Label>
            Email
            <Input value={userForm.email} onChange={(e) => setUserForm((c) => ({ ...c, email: e.target.value }))} />
          </Label>
          <Label>
            Username
            <Input value={userForm.username} onChange={(e) => setUserForm((c) => ({ ...c, username: e.target.value }))} />
          </Label>
          <Label>
            Nome
            <Input value={userForm.first_name} onChange={(e) => setUserForm((c) => ({ ...c, first_name: e.target.value }))} />
          </Label>
          <Label>
            Sobrenome
            <Input value={userForm.last_name} onChange={(e) => setUserForm((c) => ({ ...c, last_name: e.target.value }))} />
          </Label>
          <Label>
            Telefone
            <Input value={userForm.phone} onChange={(e) => setUserForm((c) => ({ ...c, phone: e.target.value }))} />
          </Label>
          <Label>
            Papel
            <Select value={userForm.role} onChange={(e) => setUserForm((c) => ({ ...c, role: e.target.value }))}>
              <option value="">Selecione</option>
              {data.roles.map((role) => (
                <option key={role.id} value={role.id}>
                  {role.name}
                </option>
              ))}
            </Select>
          </Label>
          <Label>
            Unidade
            <Select value={userForm.unit} onChange={(e) => setUserForm((c) => ({ ...c, unit: e.target.value }))}>
              <option value="">Selecione</option>
              {data.units.map((unit) => (
                <option key={unit.id} value={unit.id}>
                  {unit.name}
                </option>
              ))}
            </Select>
          </Label>
          <Label>
            Senha
            <Input value={userForm.password} onChange={(e) => setUserForm((c) => ({ ...c, password: e.target.value }))} />
          </Label>
        </div>
        <div className="mt-4 flex flex-wrap gap-3">
          <ActionButton onClick={onCreateUser}>Criar usuario</ActionButton>
        </div>
        <div className="mt-6 overflow-hidden rounded-[24px] border border-[var(--line)] bg-white/70">
          <table className="w-full border-collapse">
            <thead className="border-b border-[var(--line)] bg-white/55">
              <tr className="text-left text-xs font-semibold uppercase tracking-[0.16em] text-[var(--muted)]">
                <th className="px-5 py-3">Nome</th>
                <th className="px-5 py-3">Email</th>
                <th className="px-5 py-3">Papel</th>
                <th className="px-5 py-3">Unidade</th>
              </tr>
            </thead>
            <tbody>
              {data.users.map((user) => (
                <tr key={user.id} className="border-b border-[var(--line)] text-sm last:border-b-0">
                  <td className="px-5 py-3">
                    {user.first_name} {user.last_name}
                  </td>
                  <td className="px-5 py-3">{user.email}</td>
                  <td className="px-5 py-3">{getRoleNameByCode(user.role_code, user.role_name)}</td>
                  <td className="px-5 py-3">{data.units.find((unit) => unit.id === user.unit)?.name ?? "Sem unidade"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        </ShellCard>
      ) : null}
    </div>
  );
}
