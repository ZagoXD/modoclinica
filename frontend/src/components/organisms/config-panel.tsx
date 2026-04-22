import { AppData } from "@/lib/api";
import { ActionButton } from "@/components/atoms/action-button";
import { Input } from "@/components/atoms/input";
import { Label } from "@/components/atoms/label";
import { Textarea } from "@/components/atoms/textarea";
import { NotificationCard } from "@/components/molecules/notification-card";
import { ShellCard } from "@/components/molecules/shell-card";

export function ConfigPanel({
  data,
  settingsForm,
  setSettingsForm,
  onUpdateSettings,
  canManageTenant,
}: {
  data: AppData;
  settingsForm: {
    public_description: string;
    booking_instructions: string;
    cancellation_policy: string;
    address_line_1: string;
    city: string;
    state: string;
    zipcode: string;
    appointment_slot_minutes: string;
    default_buffer_before: string;
    default_buffer_after: string;
  };
  setSettingsForm: React.Dispatch<
    React.SetStateAction<{
      public_description: string;
      booking_instructions: string;
      cancellation_policy: string;
      address_line_1: string;
      city: string;
      state: string;
      zipcode: string;
      appointment_slot_minutes: string;
      default_buffer_before: string;
      default_buffer_after: string;
    }>
  >;
  onUpdateSettings: () => void;
  canManageTenant: boolean;
}) {
  return (
    <div className="space-y-6">
      <ShellCard title="Configurações da clínica" subtitle="Informações públicas, políticas e parâmetros operacionais.">
        <form className="grid gap-4 xl:grid-cols-2">
          <Label>
            Descrição pública
            <Textarea value={settingsForm.public_description} onChange={(e) => setSettingsForm((c) => ({ ...c, public_description: e.target.value }))} />
          </Label>
          <Label>
            Instrucoes de agendamento
            <Textarea value={settingsForm.booking_instructions} onChange={(e) => setSettingsForm((c) => ({ ...c, booking_instructions: e.target.value }))} />
          </Label>
          <Label className="xl:col-span-2">
            Política de cancelamento
            <Textarea value={settingsForm.cancellation_policy} onChange={(e) => setSettingsForm((c) => ({ ...c, cancellation_policy: e.target.value }))} />
          </Label>
          <Label>
            Endereço principal
            <Input value={settingsForm.address_line_1} onChange={(e) => setSettingsForm((c) => ({ ...c, address_line_1: e.target.value }))} />
          </Label>
          <Label>
            Cidade
            <Input value={settingsForm.city} onChange={(e) => setSettingsForm((c) => ({ ...c, city: e.target.value }))} />
          </Label>
          <Label>
            Estado
            <Input value={settingsForm.state} onChange={(e) => setSettingsForm((c) => ({ ...c, state: e.target.value }))} />
          </Label>
          <Label>
            CEP
            <Input value={settingsForm.zipcode} onChange={(e) => setSettingsForm((c) => ({ ...c, zipcode: e.target.value }))} />
          </Label>
          <Label>
            Duração padrão do slot
            <Input type="number" value={settingsForm.appointment_slot_minutes} onChange={(e) => setSettingsForm((c) => ({ ...c, appointment_slot_minutes: e.target.value }))} />
          </Label>
          <Label>
            Buffer antes
            <Input type="number" value={settingsForm.default_buffer_before} onChange={(e) => setSettingsForm((c) => ({ ...c, default_buffer_before: e.target.value }))} />
          </Label>
          <Label>
            Buffer depois
            <Input type="number" value={settingsForm.default_buffer_after} onChange={(e) => setSettingsForm((c) => ({ ...c, default_buffer_after: e.target.value }))} />
          </Label>
        </form>
        {canManageTenant ? (
          <div className="mt-4">
            <ActionButton onClick={onUpdateSettings}>Atualizar configurações</ActionButton>
          </div>
        ) : (
          <p className="mt-4 text-sm text-[var(--muted)]">
            Seu perfil pode consultar estas configurações, mas não pode alterá-las.
          </p>
        )}
      </ShellCard>

      <ShellCard title="Eventos internos" subtitle="Notificações da clínica e fila de atenção da recepção.">
        <section className="grid gap-4 md:grid-cols-2 xl:grid-cols-3" aria-label="Notificações da clínica">
          {data.notifications.map((notification) => (
            <NotificationCard key={notification.id} notification={notification} />
          ))}
        </section>
      </ShellCard>
    </div>
  );
}
