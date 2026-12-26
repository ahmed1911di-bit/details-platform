import * as admin from "./admin";
import {
  confirmDevice,
  forgotCheck,
  forgotSave,
  forgotSend,
  linkContact,
  linkSend,
  login,
  loginCode,
  loginSend,
  logout,
  passwordSave,
  register,
  registerSend,
} from "./auth";
import * as bank from "./bank";
import * as bankAdmin from "./bank-admin";
import * as content from "./content";
import * as student from "./student";

const { STATUS_AR: _s, BULK_COLS: _b, parseStamps: _p, ...contentActions } = content;
/** كل العمليات متاحة من POST /api/a/<name>، وكل وحدة تفحص الصلاحية بنفسها */
export const registry = {
  ...student,
  ...bank,
  ...bankAdmin,
  ...contentActions,
  ...admin,
  registerSend,
  register,
  login,
  loginSend,
  loginCode,
  confirmDevice,
  forgotSend,
  forgotCheck,
  forgotSave,
  passwordSave,
  linkSend,
  linkContact,
  logout,
};
export type Registry = typeof registry;
