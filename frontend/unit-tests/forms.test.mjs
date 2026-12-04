import assert from "node:assert/strict";
import {
  email as loginEmail,
  password,
} from "../src/modules/autenticacao/model/fields.ts";
import {
  contactFields,
  contactPayload,
} from "../src/modules/clinica/model/contact.ts";
import { roleLabels } from "../src/shared/auth/roles.ts";
import {
  choices,
  email,
  field,
  options,
  required,
} from "../src/shared/forms/fields.ts";
import {
  checked,
  nullable,
  number,
  selected,
  text,
} from "../src/shared/forms/form-data.ts";
import {
  formatTime,
  numeric,
  range,
  rangePayload,
  weekdays,
} from "../src/shared/forms/schedule.ts";
import { statuses } from "../src/shared/lib/labels.ts";
import { timeToMinutes } from "../src/shared/lib/time.ts";
import { test } from "./support.mjs";

const form = (entries) => {
  const data = new FormData();
  for (const [key, value] of entries) data.append(key, value);
  return data;
};

test("CP-06 campos herdam nome, rótulo, obrigatoriedade e tipo", () => {
  assert.deepEqual(field("name", "Nome"), { name: "name", label: "Nome" });
  assert.deepEqual(field("age", "Idade", { type: "number", min: 0 }), {
    name: "age",
    label: "Idade",
    type: "number",
    min: 0,
  });
  assert.deepEqual(required("name", "Nome"), {
    name: "name",
    label: "Nome",
    required: true,
  });
  assert.deepEqual(email("email", "E-mail"), {
    name: "email",
    label: "E-mail",
    type: "email",
    required: true,
  });
  assert.deepEqual(loginEmail, {
    name: "email",
    label: "E-mail",
    type: "email",
    required: true,
  });
  assert.deepEqual(password, {
    name: "password",
    label: "Senha",
    type: "password",
    required: true,
  });
});

test("CP-06 opções vêm dos registros ou dos rótulos na mesma ordem", () => {
  assert.deepEqual(options(), []);
  assert.deepEqual(
    options([
      { id: "unit-a", name: "Unidade A", active: true },
      { id: "unit-b", name: "Unidade B" },
    ]),
    [
      { value: "unit-a", label: "Unidade A" },
      { value: "unit-b", label: "Unidade B" },
    ],
  );
  assert.deepEqual(choices({ admin: "Administração", reception: "Recepção" }), [
    { value: "admin", label: "Administração" },
    { value: "reception", label: "Recepção" },
  ]);
});

test("CP-06 leitura do formulário trata ausência, vazio, número e seleção múltipla", () => {
  const data = form([
    ["name", "Paciente Sintético"],
    ["blank", ""],
    ["price", "150.5"],
    ["notes", "on"],
    ["units", "unit-a"],
    ["units", "unit-b"],
  ]);
  assert.equal(text(data, "name"), "Paciente Sintético");
  assert.equal(text(data, "missing"), "");
  assert.equal(nullable(data, "blank"), null);
  assert.equal(nullable(data, "missing"), null);
  assert.equal(nullable(data, "name"), "Paciente Sintético");
  assert.equal(number(data, "price"), 150.5);
  assert.equal(checked(data, "notes"), true);
  assert.equal(checked(data, "missing"), false);
  assert.deepEqual(selected(data, "units"), ["unit-a", "unit-b"]);
  assert.deepEqual(selected(data, "missing"), []);
});

test("CP-06 expediente converte horários e mostra o dia fechado", () => {
  assert.equal(timeToMinutes("00:00"), 0);
  assert.equal(timeToMinutes("07:30"), 450);
  assert.equal(timeToMinutes("23:59"), 1439);
  assert.equal(formatTime(null), "Fechado");
  assert.equal(formatTime(0), "00:00");
  assert.equal(formatTime(545), "09:05");
  assert.equal(formatTime(1439), "23:59");
  assert.deepEqual(
    rangePayload(
      form([
        ["opens", "08:00"],
        ["closes", "18:30"],
      ]),
    ),
    { opens: 480, closes: 1110 },
  );
  assert.deepEqual(
    rangePayload(
      form([
        ["opens", ""],
        ["closes", ""],
      ]),
    ),
    {
      opens: null,
      closes: null,
    },
  );
  assert.deepEqual(
    range.map(({ name, type }) => [name, type]),
    [
      ["opens", "time"],
      ["closes", "time"],
    ],
  );
});

test("CP-06 semana começa na segunda e campos numéricos exigem valor", () => {
  assert.deepEqual(
    weekdays.map(({ value }) => value),
    ["1", "2", "3", "4", "5", "6", "7"],
  );
  assert.equal(weekdays[0].label, "Segunda");
  assert.equal(weekdays[6].label, "Domingo");
  assert.deepEqual(numeric("slot", "Intervalo", 15), {
    name: "slot",
    label: "Intervalo",
    type: "number",
    required: true,
    initial: 15,
    min: 0,
  });
  assert.equal(numeric("slot", "Intervalo", 15, 5).min, 5);
});

test("CP-06 contato preenche, exige endereço quando pedido e envia vazio como nulo", () => {
  const empty = contactFields();
  assert.deepEqual(
    empty.map(({ name, initial, required }) => [name, initial, required]),
    [
      ["address", undefined, false],
      ["city", undefined, false],
      ["uf", undefined, false],
      ["postalCode", undefined, undefined],
      ["phone", undefined, undefined],
    ],
  );
  const filled = contactFields(
    {
      address: "Rua Sintética, 100",
      city: "Cidade Teste",
      uf: "SP",
      postalCode: "01000-000",
      phone: "11 90000-0000",
    },
    true,
  );
  assert.deepEqual(
    filled.map(({ initial, required }) => [initial, required]),
    [
      ["Rua Sintética, 100", true],
      ["Cidade Teste", true],
      ["SP", true],
      ["01000-000", undefined],
      ["11 90000-0000", undefined],
    ],
  );
  assert.equal(filled.at(-1).type, "tel");
  assert.deepEqual(
    contactPayload(
      form([
        ["address", "Rua Sintética, 100"],
        ["city", ""],
      ]),
    ),
    {
      address: "Rua Sintética, 100",
      city: null,
      uf: null,
      postalCode: null,
      phone: null,
    },
  );
});

test("CP-06 rótulos de estado e de papel ficam em português", () => {
  assert.equal(statuses.scheduled, "Agendada");
  assert.equal(statuses.absent, "Falta");
  assert.equal(statuses.grace, "Em carência");
  assert.deepEqual(Object.keys(roleLabels), [
    "admin",
    "reception",
    "dentist",
    "operator",
  ]);
  assert.equal(roleLabels.reception, "Recepção");
});
