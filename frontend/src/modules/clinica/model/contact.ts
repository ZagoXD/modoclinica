import type { Contact } from "@/shared/api";
import { field, nullable } from "@/shared/forms";

export const contactFields = (row?: Contact, required = false) => [
  field("address", "Endereço", { initial: row?.address, required }),
  field("city", "Cidade", { initial: row?.city, required }),
  field("uf", "UF", { initial: row?.uf, required }),
  field("postalCode", "CEP", { initial: row?.postalCode }),
  field("phone", "Telefone", { initial: row?.phone, type: "tel" }),
];
export const contactPayload = (data: FormData) => ({
  address: nullable(data, "address"),
  city: nullable(data, "city"),
  uf: nullable(data, "uf"),
  postalCode: nullable(data, "postalCode"),
  phone: nullable(data, "phone"),
});
