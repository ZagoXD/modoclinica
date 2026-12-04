export type Id = string;
export type Role = "admin" | "reception" | "dentist" | "operator";
export type Actor = {
  id: Id;
  role: Role;
  clinicId: Id | null;
  dentistId: Id | null;
  notesAccess: boolean;
};
export type Entity = { id: Id; name: string; active?: boolean; state?: string };
export type Plan = {
  code: string;
  name: string;
  monthlyBrl: number;
  dentists: number;
  units: number;
  logins: number;
};
export type Billing = {
  code: string;
  daysOverdue: number;
  canOperate: boolean;
  showNotice: boolean;
};
export type Dashboard = {
  clinic: string;
  timeZone: string;
  billing: Billing;
  metrics: {
    patients: number;
    dentists: number;
    procedures: number;
    today: number;
    pending: number;
  };
  setup: {
    units: boolean;
    unitHours: boolean;
    dentists: boolean;
    procedures: boolean;
  } | null;
  appointments: {
    id: Id;
    patient: string;
    dentist: string;
    unit: string;
    start: string;
    status: string;
  }[];
};
export type Slot = { start: string; end: string };
export type Quote = {
  key: string;
  amount: number;
  duration: number;
  source: string;
  planName: string | null;
  tableName: string | null;
};
export type VisitContext = {
  patientId: Id;
  dentistId: Id;
  unitId: Id;
  procedureId: Id;
  mode: string;
};
export type Visit = VisitContext &
  Slot & {
    id: Id;
    patientName: string;
    dentistName: string;
    procedureName: string;
    unitName: string;
    amount: number;
    status: string;
    source: string;
    notes: string | null;
  };
export type Contact = {
  address?: string;
  city?: string;
  uf?: string;
  postalCode?: string;
  phone?: string;
};
export type Unit = Entity & Contact & { code: string; active: boolean };
