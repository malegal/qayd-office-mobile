import { readCachedJson, cacheJson } from "@/lib/offline-store";
import { supabase } from "@/lib/supabase";

export type CaseRow = {
  id: string;
  office_id?: string;
  case_code: string | null;
  main_file_code?: string | null;
  legal_file_id?: string | null;
  client_name: string | null;
  client_phone?: string | null;
  client_email?: string | null;
  client_address?: string | null;
  client_role?: string | null;
  case_number?: string | null;
  case_year?: string | null;
  case_subject: string | null;
  court_name: string | null;
  circuit?: string | null;
  case_type?: string | null;
  opponent_name?: string | null;
  opponent_phone?: string | null;
  opponent_email?: string | null;
  opponent_address?: string | null;
  opponent_role?: string | null;
  notes?: string | null;
  alert_notes?: string | null;
  updated_at?: string | null;
  archived: number;
};

export type OfficeFileRow = { id: string; file_code: string | null; title: string | null; client_name: string | null; status: string | null; file_type: string | null };
export type SessionRow = { id: string; case_id: string; session_date: string; case_status: string | null; decision: string | null; court_name?: string | null; circuit?: string | null; city?: string | null; required_action?: string | null; responsible_name?: string | null; followup_date?: string | null; notes?: string | null; updated_at?: string | null };
export type TaskRow = { id: string; description: string; date: string; completed: boolean };
export type ExpenseRow = { id: string; case_id: string | null; office_file_id: string | null; amount: number; expense_date: string; category: string; description: string | null };
export type FeeRow = { case_id: string; total: number; paid: number; remaining: number; notes: string | null };
export type PaymentRow = { id: number; case_id: string; amount: number; date: string; note: string | null };
export type FinancialTransaction = { id: string; office_id: string; transaction_type: "income" | "expense"; transaction_scope: "office" | "case" | "file"; case_id: string | null; office_file_id: string | null; amount: number; transaction_date: string; category: string; description: string | null; payment_method: string | null; paid_from: string | null };

export type AppointmentRow = {
  id: string;
  office_id: string;
  title: string;
  appointment_date: string;
  appointment_time?: string | null;
  client_name?: string | null;
  client_phone?: string | null;
  case_id?: string | null;
  location?: string | null;
  notes?: string | null;
  status: "scheduled" | "completed" | "cancelled";
  created_at?: string;
  updated_at?: string;
};

export type DeadlineRow = {
  id: string;
  office_id: string;
  case_id?: string | null;
  legal_file_id?: string | null;
  label: string;
  due_date: string;
  note?: string | null;
  completed?: boolean;
  cancelled?: boolean;
};

export type PortalSubmissionRow = {
  id: string;
  reference_code: string;
  office_id?: string | null;
  file_type: string;
  file_id: string;
  file_code: string;
  client_name: string;
  client_phone: string;
  client_email?: string | null;
  category: string;
  subject: string;
  message: string;
  attachment_name?: string | null;
  attachment_path?: string | null;
  status: string;
  office_reply?: string | null;
  replied_at?: string | null;
  created_at: string;
  updated_at?: string;
};

export type CaseDetails = {
  case: CaseRow;
  sessions: SessionRow[];
  fees: FeeRow | null;
  payments: PaymentRow[];
  transactions: FinancialTransaction[];
  totals: { income: number; expenses: number; net: number; paid: number; remaining: number };
};

const CASE_SELECT = "id, office_id, case_code, main_file_code, legal_file_id, client_name, client_phone, client_email, client_address, client_role, case_number, case_year, case_subject, court_name, circuit, case_type, opponent_name, opponent_phone, opponent_email, opponent_address, opponent_role, notes, alert_notes, updated_at, archived";

async function list<T>(table: string, officeId: string, select: string, cacheKey: string, configure?: (query: any) => any): Promise<T[]> {
  try {
    let query = supabase.from(table).select(select).limit(500);
    query = configure ? configure(query) : query.eq("office_id", officeId);
    const { data, error } = await query;
    if (error) throw error;
    const rows = (data ?? []) as T[];
    await cacheJson(`${cacheKey}:${officeId}`, rows);
    return rows;
  } catch (error) {
    const cached = await readCachedJson<T[]>(`${cacheKey}:${officeId}`);
    if (cached) return cached;
    throw error;
  }
}

export const getCases = (officeId: string) =>
  list<CaseRow>("cases", officeId, CASE_SELECT, "cases", (q) => q.eq("office_id", officeId).eq("archived", 0).order("created_at", { ascending: false }));

export const getOfficeFiles = (officeId: string) =>
  list<OfficeFileRow>("office_files", officeId, "id, file_code, title, client_name, status, file_type", "office-files", (q) => q.eq("office_id", officeId).eq("archived", false).order("updated_at", { ascending: false }));

export const getSessions = (officeId: string) =>
  list<SessionRow>("sessions", officeId, "id, case_id, session_date, case_status, decision, court_name, circuit, required_action, notes, updated_at", "sessions", (q) => q.eq("office_id", officeId).order("session_date", { ascending: true }));

export const getTasks = (officeId: string) =>
  list<TaskRow>("tasks", officeId, "id, description, date, completed", "tasks", (q) => q.eq("office_id", officeId).eq("completed", false).order("date", { ascending: true }));

export const getExpenses = (officeId: string) =>
  list<ExpenseRow>("expenses", officeId, "id, case_id, office_file_id, amount, expense_date, category, description", "expenses", (q) => q.eq("office_id", officeId).order("expense_date", { ascending: false }));

export const getFees = (officeId: string, caseIds: string[]) =>
  list<FeeRow>("fees", officeId, "case_id, total, paid, remaining, notes", "fees", (q) => q.in("case_id", caseIds));

export const getPayments = (officeId: string, caseIds: string[]) =>
  list<PaymentRow>("payments", officeId, "id, case_id, amount, date, note", "payments", (q) => q.in("case_id", caseIds).order("date", { ascending: false }));

export const getFinancialTransactions = (officeId: string) =>
  list<FinancialTransaction>("financial_transactions", officeId, "id, office_id, transaction_type, transaction_scope, case_id, office_file_id, amount, transaction_date, category, description, payment_method, paid_from", "financial-transactions", (q) => q.eq("office_id", officeId).order("transaction_date", { ascending: false }));

export async function getAppointments(officeId: string): Promise<{ rows: AppointmentRow[]; tableMissing: boolean }> {
  try {
    const { data, error } = await supabase
      .from("office_appointments")
      .select("id, office_id, title, appointment_date, appointment_time, client_name, client_phone, case_id, location, notes, status, created_at, updated_at")
      .eq("office_id", officeId)
      .order("appointment_date", { ascending: true })
      .order("appointment_time", { ascending: true })
      .limit(300);
    if (error) {
      const code = (error as { code?: string }).code;
      if (code === "42P01" || code === "PGRST205") {
        const cached = (await readCachedJson<AppointmentRow[]>(`appointments:${officeId}`)) ?? [];
        return { rows: cached, tableMissing: true };
      }
      throw error;
    }
    const rows = (data ?? []) as AppointmentRow[];
    await cacheJson(`appointments:${officeId}`, rows);
    return { rows, tableMissing: false };
  } catch (error) {
    const cached = await readCachedJson<AppointmentRow[]>(`appointments:${officeId}`);
    if (cached) return { rows: cached, tableMissing: false };
    throw error;
  }
}

export async function getDeadlines(officeId: string): Promise<DeadlineRow[]> {
  try {
    const { data, error } = await supabase
      .from("deadlines")
      .select("id, office_id, case_id, legal_file_id, label, due_date, note, completed, cancelled")
      .eq("office_id", officeId)
      .eq("completed", false)
      .eq("cancelled", false)
      .order("due_date", { ascending: true })
      .limit(200);
    if (error) {
      const code = (error as { code?: string }).code;
      if (code === "42P01" || code === "PGRST205") return [];
      throw error;
    }
    const rows = (data ?? []) as DeadlineRow[];
    await cacheJson(`deadlines:${officeId}`, rows);
    return rows;
  } catch {
    return (await readCachedJson<DeadlineRow[]>(`deadlines:${officeId}`)) ?? [];
  }
}

export async function getPortalSubmissions(): Promise<PortalSubmissionRow[]> {
  try {
    const { data, error } = await supabase
      .from("portal_submissions")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(100);
    if (error) throw error;
    const rows = (data ?? []) as PortalSubmissionRow[];
    await cacheJson("portal-submissions", rows);
    return rows;
  } catch (error) {
    const cached = await readCachedJson<PortalSubmissionRow[]>("portal-submissions");
    if (cached) return cached;
    throw error;
  }
}

export async function replyPortalSubmission(
  id: string,
  replyText: string,
  status: "replied" | "in_review" | "closed",
): Promise<PortalSubmissionRow> {
  const now = new Date().toISOString();
  const { data, error } = await supabase
    .from("portal_submissions")
    .update({
      office_reply: replyText.trim(),
      status,
      replied_at: status === "replied" ? now : null,
      updated_at: now,
    })
    .eq("id", id)
    .select("*")
    .single();
  if (error) throw error;
  return data as PortalSubmissionRow;
}

export async function getPortalAttachmentUrl(attachmentPath: string): Promise<string> {
  const { data, error } = await supabase.storage
    .from("portal-attachments")
    .createSignedUrl(attachmentPath, 300);
  if (error || !data?.signedUrl) throw error || new Error("تعذر إنشاء رابط المرفق");
  return data.signedUrl;
}

export async function getCaseDetails(officeId: string, caseId: string, includeFinance = true): Promise<CaseDetails> {
  const { data: caseRow, error: caseError } = await supabase.from("cases").select(CASE_SELECT).eq("office_id", officeId).eq("id", caseId).single();
  if (caseError) throw caseError;
  const [sessions, feesRows, payments, transactions] = await Promise.all([
    getSessions(officeId).then((rows) => rows.filter((row) => row.case_id === caseId)),
    includeFinance ? getFees(officeId, [caseId]) : Promise.resolve([]),
    includeFinance ? getPayments(officeId, [caseId]) : Promise.resolve([]),
    includeFinance ? getFinancialTransactions(officeId).then((rows) => rows.filter((row) => row.case_id === caseId)) : Promise.resolve([]),
  ]);
  const income = transactions.filter((x) => x.transaction_type === "income").reduce((sum, x) => sum + Number(x.amount), 0);
  const expenses = transactions.filter((x) => x.transaction_type === "expense").reduce((sum, x) => sum + Number(x.amount), 0);
  const fees = feesRows[0] ?? null;
  const paid = fees ? Number(fees.paid ?? 0) : income;
  const remaining = fees ? Math.max(Number(fees.total ?? 0) - paid, 0) : 0;
  return { case: caseRow as CaseRow, sessions, fees, payments, transactions, totals: { income, expenses, net: income - expenses, paid, remaining } };
}
