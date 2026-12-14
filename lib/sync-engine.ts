import { supabase } from "@/lib/supabase";
import { listPendingOperations, removeOperation, updateOperation, type OutboxItem } from "@/lib/offline-store";

let activeSync: Promise<SyncSummary> | null = null;
export type SyncSummary = { synced: number; conflicts: number; failed: number; pending: number };
async function online() {
  try {
    const Network = await import("expo-network");
    const state = await Network.getNetworkStateAsync();
    return Boolean(state.isConnected && state.isInternetReachable !== false);
  } catch {
    return true;
  }
}

function approvalAction(operation: string): "create" | "update" | "delete" | "reschedule" | "archive" {
  if (operation === "update" || operation === "delete" || operation === "reschedule" || operation === "archive") return operation;
  return "create";
}

const ENTITY_TYPE_MAP: Record<string, string> = {
  sessions: "session",
  tasks: "task",
  fees: "fee",
  payments: "payment",
  expenses: "expense",
  financial_transactions: "financial_transaction",
  legal_files: "legal_file",
  service_actions: "service_action",
  proceedings: "proceeding",
  cases: "case",
  notes: "note",
  office_appointments: "appointment",
};

const TABLES_WITHOUT_OFFICE_ID = new Set(["fees", "payments"]);

export function approvalEntityType(entityType: string) {
  return ENTITY_TYPE_MAP[entityType] ?? entityType;
}

async function isManagerForOffice(userId: string, officeId: string): Promise<boolean> {
  try {
    const { data } = await supabase
      .from("office_members")
      .select("role")
      .eq("user_id", userId)
      .eq("office_id", officeId)
      .limit(1)
      .maybeSingle();
    return data?.role === "manager";
  } catch {
    return false;
  }
}

async function pushDirectAsOwner(item: OutboxItem) {
  const table = item.entityType;
  const now = new Date().toISOString();
  const rawPayload: Record<string, unknown> = { ...(item.payload as Record<string, unknown>) };

  if (table === "sessions") {
    if (rawPayload.reason && !rawPayload.notes) {
      rawPayload.notes = rawPayload.reason;
    }
    delete rawPayload.reason;
  }

  if (item.operation === "update") {
    const { error } = await supabase
      .from(table)
      .update({ ...rawPayload, updated_at: now })
      .eq(table === "fees" ? "case_id" : "id", item.entityId);
    if (error) throw error;
    return { status: "applied" as const };
  }

  if (item.operation === "delete") {
    const { error } = await supabase
      .from(table)
      .delete()
      .eq(table === "fees" ? "case_id" : "id", item.entityId);
    if (error) throw error;
    return { status: "applied" as const };
  }

  const row: Record<string, unknown> = { ...rawPayload, updated_at: now };
  if (table === "fees") {
    row.case_id = row.case_id || item.entityId;
  } else {
    row.id = row.id || item.entityId;
  }
  if (!TABLES_WITHOUT_OFFICE_ID.has(table)) {
    row.office_id = item.officeId;
  }

  const conflictCol = table === "fees" ? "case_id" : "id";
  const { error } = await supabase.from(table).upsert(row, { onConflict: conflictCol });
  if (error) throw error;
  return { status: "applied" as const };
}

async function push(item: OutboxItem, ownerDirect: boolean) {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error("يجب تسجيل الدخول للمزامنة");

  if (ownerDirect) {
    return pushDirectAsOwner(item);
  }

  const baseRow = {
    id: item.operationId,
    office_id: item.officeId,
    requested_by: user.id,
    entity_type: approvalEntityType(item.entityType),
    entity_id: item.entityId,
    action: approvalAction(item.operation),
    payload: item.payload,
    base_updated_at: item.baseUpdatedAt,
    reason: (item.payload as Record<string, unknown>).reason ?? "طلب مقدم من تطبيق الهاتف",
    status: "pending",
  };

  const attachment = item.attachment ?? null;
  if (attachment) {
    const { error } = await supabase.from("approval_requests").upsert({ ...baseRow, attachment_url: attachment }, { onConflict: "id" });
    if (!error) return { status: "applied" };
    const { error: retryError } = await supabase.from("approval_requests").upsert(
      { ...baseRow, reason: `${baseRow.reason} · مرفق صورة رول` },
      { onConflict: "id" },
    );
    if (retryError) throw retryError;
    return { status: "applied" };
  }

  const { error } = await supabase.from("approval_requests").upsert(baseRow, { onConflict: "id" });
  if (error) throw error;
  return { status: "applied" };
}

export async function syncPendingOperations(officeId?: string): Promise<SyncSummary> {
  if (activeSync) return activeSync;
  activeSync = (async () => {
    if (!(await online())) return { synced: 0, conflicts: 0, failed: 0, pending: (await listPendingOperations(officeId)).length };
    const items = await listPendingOperations(officeId);
    if (!items.length) return { synced: 0, conflicts: 0, failed: 0, pending: 0 };

    const { data: { user } } = await supabase.auth.getUser();
    const ownerCache = new Map<string, boolean>();
    let synced = 0, conflicts = 0, failed = 0;

    for (const item of items) {
      try {
        await updateOperation(item.operationId, { attempts: item.attempts + 1, lastError: null });
        let isOwner = false;
        if (user) {
          if (!ownerCache.has(item.officeId)) {
            ownerCache.set(item.officeId, await isManagerForOffice(user.id, item.officeId));
          }
          isOwner = ownerCache.get(item.officeId) ?? false;
        }

        const result = await push(item, isOwner);
        if (result.status === "conflict") {
          conflicts++;
          await updateOperation(item.operationId, { status: "conflict", lastError: "طلب الاعتماد تعارض مع عملية أخرى" });
        } else if (result.status === "rejected") {
          failed++;
          await updateOperation(item.operationId, { status: "error", lastError: "رفض الخادم طلب الاعتماد" });
        } else {
          synced++;
          await removeOperation(item.operationId);
        }
      } catch (error) {
        failed++;
        await updateOperation(item.operationId, { lastError: error instanceof Error ? error.message : "تعذر تنفيذ المزامنة" });
      }
    }
    return { synced, conflicts, failed, pending: (await listPendingOperations(officeId)).length };
  })();
  try { return await activeSync; } finally { activeSync = null; }
}
