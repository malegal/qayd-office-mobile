import { enqueueOperation, makeOfflineId } from "@/lib/offline-store";
import { syncPendingOperations } from "@/lib/sync-engine";
import { todayKey } from "@/lib/office-roll";

function uuid() {
  const candidate = makeOfflineId();
  if (/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(candidate)) return candidate;
  const bytes = Array.from({ length: 16 }, () => Math.floor(Math.random() * 256));
  bytes[6] = (bytes[6] & 15) | 64;
  bytes[8] = (bytes[8] & 63) | 128;
  const h = bytes.map((b) => b.toString(16).padStart(2, "0")).join("");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

async function queue(officeId: string, input: Parameters<typeof enqueueOperation>[0]) {
  const item = await enqueueOperation(input);
  await syncPendingOperations(officeId);
  return item;
}

export function queueSession(officeId: string, input: { caseId: string; sessionDate: string; caseStatus?: string; decision?: string; requiredAction?: string; courtName?: string | null; circuit?: string | null; notes?: string }) {
  const finalDate = input.sessionDate.slice(0, 10);
  return queue(officeId, {
    officeId,
    entityType: "sessions",
    entityId: uuid(),
    operation: "insert",
    baseUpdatedAt: null,
    payload: {
      case_id: input.caseId,
      session_date: finalDate,
      case_status: input.caseStatus ?? "مؤجلة",
      decision: input.decision ?? "",
      required_action: input.requiredAction ?? "",
      court_name: input.courtName ?? null,
      circuit: input.circuit ?? null,
      notes: input.notes ?? "",
    },
  });
}

export async function queueSessionDecision(officeId: string, input: {
  sessionId: string;
  decision: string;
  caseStatus: string;
  nextDate: string;
  caseId: string;
  requiredAction?: string;
  courtName?: string | null;
  circuit?: string | null;
  notes?: string;
  attachment?: string | null;
}) {
  const decisionItem = await queue(officeId, {
    officeId,
    entityType: "sessions",
    entityId: input.sessionId,
    operation: "update",
    baseUpdatedAt: null,
    payload: { decision: input.decision, case_status: input.caseStatus },
    attachment: input.attachment ?? null,
  });

  const nextSessionDate = input.nextDate.slice(0, 10);

  const nextItem = await queue(officeId, {
    officeId,
    entityType: "sessions",
    entityId: uuid(),
    operation: "insert",
    baseUpdatedAt: null,
    payload: {
      case_id: input.caseId,
      session_date: nextSessionDate,
      case_status: "مؤجلة",
      decision: "",
      required_action: input.requiredAction ?? "",
      court_name: input.courtName ?? null,
      circuit: input.circuit ?? null,
      responsible_name: null,
      followup_date: null,
      notes: input.notes ? `ترحيل من الرول · ${input.notes}` : "ترحيل من الرول",
    },
  });
  return { decisionItem, nextItem };
}

export function queueTask(officeId: string, input: { description: string; date: string }) {
  return queue(officeId, {
    officeId,
    entityType: "tasks",
    entityId: uuid(),
    operation: "insert",
    baseUpdatedAt: null,
    payload: { description: input.description, date: input.date, completed: false },
  });
}

export function queueTaskComplete(officeId: string, taskId: string, completed = true) {
  return queue(officeId, {
    officeId,
    entityType: "tasks",
    entityId: taskId,
    operation: "update",
    baseUpdatedAt: null,
    payload: { completed },
  });
}

export async function queueCaseNote(officeId: string, input: {
  caseId: string;
  legalFileId?: string | null;
  note: string;
  existingCaseNotes?: string | null;
}) {
  const stamp = todayKey();
  const entry = `[${stamp}] ${input.note.trim()}`;
  const combined = input.existingCaseNotes?.trim()
    ? `${entry}\n${input.existingCaseNotes.trim()}`
    : entry;

  await queue(officeId, {
    officeId,
    entityType: "cases",
    entityId: input.caseId,
    operation: "update",
    baseUpdatedAt: null,
    payload: { notes: combined },
  });

  if (input.legalFileId) {
    await queue(officeId, {
      officeId,
      entityType: "legal_files",
      entityId: input.legalFileId,
      operation: "update",
      baseUpdatedAt: null,
      payload: { alert_notes: entry },
    });
  }

  return combined;
}

export function queueAppointment(officeId: string, input: {
  title: string;
  appointmentDate: string;
  appointmentTime?: string;
  clientName?: string;
  clientPhone?: string;
  caseId?: string;
  location?: string;
  notes?: string;
}) {
  return queue(officeId, {
    officeId,
    entityType: "office_appointments",
    entityId: uuid(),
    operation: "insert",
    baseUpdatedAt: null,
    payload: {
      title: input.title.trim(),
      appointment_date: input.appointmentDate.slice(0, 10),
      appointment_time: input.appointmentTime?.trim() || null,
      client_name: input.clientName?.trim() || null,
      client_phone: input.clientPhone?.trim() || null,
      case_id: input.caseId || null,
      location: input.location?.trim() || null,
      notes: input.notes?.trim() || null,
      status: "scheduled",
    },
  });
}

export function queueAppointmentStatus(officeId: string, appointmentId: string, status: "scheduled" | "completed" | "cancelled") {
  return queue(officeId, {
    officeId,
    entityType: "office_appointments",
    entityId: appointmentId,
    operation: "update",
    baseUpdatedAt: null,
    payload: { status },
  });
}

export function queueExpense(officeId: string, input: { amount: number; expenseDate: string; category: string; description?: string; caseId?: string; officeFileId?: string; scope?: "office" | "case" | "file"; paymentMethod?: string; paidFrom?: string }) {
  if (!(input.amount > 0)) throw new Error("يجب أن يكون مبلغ المصروف أكبر من صفر");
  const scope = input.scope ?? (input.caseId ? "case" : input.officeFileId ? "file" : "office");
  if (scope === "case" && !input.caseId) throw new Error("اختر القضية المرتبط بها المصروف");
  if (scope === "file" && !input.officeFileId) throw new Error("اختر الملف المرتبط به المصروف");
  return queue(officeId, {
    officeId,
    entityType: "financial_transactions",
    entityId: uuid(),
    operation: "insert",
    baseUpdatedAt: null,
    payload: {
      transaction_type: "expense",
      transaction_scope: scope,
      case_id: scope === "case" ? input.caseId : null,
      office_file_id: scope === "file" ? input.officeFileId : null,
      amount: input.amount,
      transaction_date: input.expenseDate,
      category: input.category,
      description: input.description ?? "",
      payment_method: input.paymentMethod ?? null,
      paid_from: input.paidFrom ?? null,
    },
  });
}

export function queueIncome(officeId: string, input: { amount: number; transactionDate: string; category: string; description?: string; caseId?: string; officeFileId?: string; scope?: "office" | "case" | "file"; paymentMethod?: string; paidFrom?: string }) {
  if (!(input.amount > 0)) throw new Error("يجب أن يكون مبلغ القبض أكبر من صفر");
  const scope = input.scope ?? (input.caseId ? "case" : input.officeFileId ? "file" : "office");
  if (scope === "case" && !input.caseId) throw new Error("اختر القضية المرتبط بها المتحصل");
  if (scope === "file" && !input.officeFileId) throw new Error("اختر الملف المرتبط به المتحصل");
  return queue(officeId, {
    officeId,
    entityType: "financial_transactions",
    entityId: uuid(),
    operation: "insert",
    baseUpdatedAt: null,
    payload: {
      transaction_type: "income",
      transaction_scope: scope,
      case_id: scope === "case" ? input.caseId : null,
      office_file_id: scope === "file" ? input.officeFileId : null,
      amount: input.amount,
      transaction_date: input.transactionDate,
      category: input.category,
      description: input.description ?? "",
      payment_method: input.paymentMethod ?? null,
      paid_from: input.paidFrom ?? null,
    },
  });
}

export function queueFee(officeId: string, input: { caseId: string; total: number; notes?: string }) {
  return queue(officeId, { officeId, entityType: "fees", entityId: input.caseId, operation: "insert", baseUpdatedAt: null, payload: { total: input.total, paid: 0, notes: input.notes ?? "" } });
}

export async function queuePayment(officeId: string, input: { caseId: string; amount: number; date: string; note?: string }) {
  await queue(officeId, { officeId, entityType: "payments", entityId: uuid(), operation: "insert", baseUpdatedAt: null, payload: { case_id: input.caseId, amount: input.amount, date: input.date, note: input.note ?? "" } });
  return queueIncome(officeId, { caseId: input.caseId, amount: input.amount, transactionDate: input.date, category: "دفعة أتعاب", description: input.note, scope: "case" });
}


const CASE_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

function generateUnguessableCaseCode(prefix = "MJ"): string {
  const bytes = new Uint32Array(8);
  if (typeof globalThis.crypto !== "undefined" && typeof globalThis.crypto.getRandomValues === "function") {
    globalThis.crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < 8; i++) bytes[i] = Math.floor(Math.random() * 0xffffffff);
  }
  let suffix = "";
  for (let i = 0; i < 8; i++) suffix += CASE_CODE_ALPHABET.charAt(bytes[i] % CASE_CODE_ALPHABET.length);
  return `${prefix}-${suffix}`;
}

export async function queueNewCase(
  officeId: string,
  input: {
    clientName: string;
    clientPhone?: string;
    opponentName?: string;
    caseNumber?: string;
    caseYear?: string;
    courtName?: string;
    circuit?: string;
    caseSubject?: string;
  },
) {
  const caseId = uuid();
  const code = generateUnguessableCaseCode("MJ");
  await queue(officeId, {
    officeId,
    entityType: "cases",
    entityId: caseId,
    operation: "insert",
    baseUpdatedAt: null,
    payload: {
      client_name: input.clientName.trim(),
      client_phone: input.clientPhone?.trim() || null,
      opponent_name: input.opponentName?.trim() || null,
      case_number: input.caseNumber?.trim() || null,
      case_year: input.caseYear?.trim() || String(new Date().getFullYear()),
      court_name: input.courtName?.trim() || null,
      circuit: input.circuit?.trim() || null,
      case_subject: input.caseSubject?.trim() || null,
      case_code: code,
      main_file_code: code,
      proceeding_type: "first_instance",
      importance: "normal",
      archived: 0,
    },
  });
  return { id: caseId, case_code: code };
}
