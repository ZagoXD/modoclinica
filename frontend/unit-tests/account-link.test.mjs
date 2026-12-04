import assert from "node:assert/strict";
import { test } from "vitest";
import {
  accountLinks,
  accountToken,
} from "../src/modules/autenticacao/model/account-link";

test("ID-12 e ID-13 vinculam cada link à finalidade correta", () => {
  assert.equal(accountLinks.reset.endpoint, "/auth/reset");
  assert.equal(accountLinks.invite.endpoint, "/auth/accept-invite");
  assert.equal(
    accountToken("https://local.example.test/redefinir-senha?token=QA"),
    "QA",
  );
  assert.throws(
    () => accountToken("https://local.example.test/redefinir-senha?token="),
    /Abra o link/,
  );
});
