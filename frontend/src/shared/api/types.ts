import type { components } from "./openapi.generated";

// The C# JSON reader accepts numeric strings. The API writes JSON numbers.
type Response<T> = number extends T
  ? Exclude<T, string>
  : T extends object
    ? { [Key in keyof T]: Response<T[Key]> }
    : T;

export type ApiSchema<Name extends keyof components["schemas"]> = Response<
  components["schemas"][Name]
>;

export type Role = "admin" | "reception" | "dentist" | "operator";
export type Actor = Omit<ApiSchema<"Actor">, "role"> & { role: Role };
export type Id = Actor["id"];
export type Entity = Pick<ApiSchema<"Dentist">, "id" | "name"> &
  Partial<
    Pick<ApiSchema<"Dentist">, "state"> & Pick<ApiSchema<"Insurer">, "active">
  >;
export type Plan = ApiSchema<"Plan">;
export type Billing = ApiSchema<"BillingState">;
export type Dashboard = ApiSchema<"Dashboard">;
export type Slot = ApiSchema<"Slot">;
export type Quote = ApiSchema<"Quote">;
export type VisitContext = Omit<ApiSchema<"QuoteInput">, "mode"> & {
  mode: NonNullable<ApiSchema<"QuoteInput">["mode"]>;
};
export type Visit = ApiSchema<"Appointment">;
export type Contact = Partial<
  Pick<
    ApiSchema<"ClinicSettingsView">,
    "address" | "city" | "uf" | "postalCode" | "phone"
  >
>;
export type Unit = ApiSchema<"UnitView">;
