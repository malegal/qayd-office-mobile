import { useCallback, useEffect, useMemo, useState } from "react";
import { ActivityIndicator, KeyboardAvoidingView, Linking, Modal, Platform, Pressable, RefreshControl, ScrollView, Text, View } from "react-native";
import { ScreenContainer } from "@/components/screen-container";
import { IconSymbol } from "@/components/ui/icon-symbol";
import { Field, DateField } from "@/components/form-fields";
import { useColors } from "@/hooks/use-colors";
import { useOfflineSync } from "@/hooks/use-offline-sync";
import {
  getAppointments,
  getCases,
  getDeadlines,
  getSessions,
  getTasks,
  type AppointmentRow,
  type CaseRow,
  type DeadlineRow,
  type SessionRow,
  type TaskRow,
} from "@/lib/office-lists";
import { getCurrentMembership, type OfficeMembership } from "@/lib/office-data";
import { queueAppointment, queueAppointmentStatus, queueTask, queueTaskComplete } from "@/lib/office-actions";
import { formatArabicDate, todayKey, tomorrowKey, toDateKey } from "@/lib/office-roll";
import { buildWhatsAppUrl } from "@/lib/client-notify";

type SectionTab = "appointments" | "tasks";
type TaskFilter = "all" | "today" | "overdue";
type AgendaFilter = "all" | "today" | "tomorrow" | "upcoming";

type AgendaItem = {
  key: string;
  kind: "appointment" | "session" | "deadline";
  date: string;
  time?: string | null;
  title: string;
  subtitle: string;
  phone?: string | null;
  appointmentId?: string;
  status?: string;
};

export default function TasksAndAgendaScreen() {
  const colors = useColors();
  const [membership, setMembership] = useState<OfficeMembership | null>(null);
  const [section, setSection] = useState<SectionTab>("appointments");
  const [tasks, setTasks] = useState<TaskRow[]>([]);
  const [appointments, setAppointments] = useState<AppointmentRow[]>([]);
  const [sessions, setSessions] = useState<SessionRow[]>([]);
  const [cases, setCases] = useState<CaseRow[]>([]);
  const [deadlines, setDeadlines] = useState<DeadlineRow[]>([]);
  const [tableMissing, setTableMissing] = useState(false);

  const [taskFilter, setTaskFilter] = useState<TaskFilter>("all");
  const [agendaFilter, setAgendaFilter] = useState<AgendaFilter>("all");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [toast, setToast] = useState("");
  const [taskModalOpen, setTaskModalOpen] = useState(false);
  const [apptModalOpen, setApptModalOpen] = useState(false);
  const offline = useOfflineSync(membership?.office_id);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(""), 2800);
  };

  const load = useCallback(async (officeId: string) => {
    setError("");
    try {
      const [taskRows, apptRes, sessionRows, caseRows, deadlineRows] = await Promise.all([
        getTasks(officeId),
        getAppointments(officeId),
        getSessions(officeId),
        getCases(officeId),
        getDeadlines(officeId),
      ]);
      setTasks(taskRows);
      setAppointments(apptRes.rows);
      setTableMissing(apptRes.tableMissing);
      setSessions(sessionRows);
      setCases(caseRows);
      setDeadlines(deadlineRows);
    } catch (e) {
      setError(e instanceof Error ? e.message : "تعذر تحميل المواعيد والمهام.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    getCurrentMembership()
      .then((m) => {
        setMembership(m);
        if (m) load(m.office_id);
        else setLoading(false);
      })
      .catch((e) => {
        setError(e instanceof Error ? e.message : "تعذر معرفة المكتب.");
        setLoading(false);
      });
  }, [load]);

  const refresh = () => {
    if (membership) {
      setRefreshing(true);
      load(membership.office_id);
    }
  };

  const today = todayKey();
  const tomorrow = tomorrowKey();
  const caseMap = useMemo(() => new Map(cases.map((c) => [c.id, c])), [cases]);

  const agendaItems = useMemo<AgendaItem[]>(() => {
    const items: AgendaItem[] = [];

    for (const a of appointments) {
      if (a.status !== "scheduled") continue;
      items.push({
        key: `appt-${a.id}`,
        kind: "appointment",
        date: toDateKey(a.appointment_date),
        time: a.appointment_time,
        title: a.title,
        subtitle: [a.client_name, a.location, a.notes].filter(Boolean).join(" · ") || "موعد بالمكتب",
        phone: a.client_phone,
        appointmentId: a.id,
        status: a.status,
      });
    }

    for (const s of sessions) {
      const d = toDateKey(s.session_date);
      if (d < today) continue;
      const c = caseMap.get(s.case_id);
      items.push({
        key: `sess-${s.id}`,
        kind: "session",
        date: d,
        title: `جلسة: ${c?.client_name || "قضية"}`,
        subtitle: [s.court_name || c?.court_name, c?.case_number ? `دعوى ${c.case_number}` : null, s.required_action].filter(Boolean).join(" · "),
        phone: c?.client_phone,
      });
    }

    for (const dl of deadlines) {
      const d = toDateKey(dl.due_date);
      if (d < today) continue;
      const c = dl.case_id ? caseMap.get(dl.case_id) : undefined;
      items.push({
        key: `dl-${dl.id}`,
        kind: "deadline",
        date: d,
        title: `ميعاد قانوني: ${dl.label}`,
        subtitle: [c?.client_name, dl.note].filter(Boolean).join(" · ") || "موعد قانوني",
        phone: c?.client_phone,
      });
    }

    return items.sort((a, b) => {
      if (a.date !== b.date) return a.date.localeCompare(b.date);
      return (a.time || "99:99").localeCompare(b.time || "99:99");
    });
  }, [appointments, sessions, deadlines, caseMap, today]);

  const visibleAgenda = useMemo(() => {
    if (agendaFilter === "today") return agendaItems.filter((i) => i.date === today);
    if (agendaFilter === "tomorrow") return agendaItems.filter((i) => i.date === tomorrow);
    if (agendaFilter === "upcoming") return agendaItems.filter((i) => i.date >= today);
    return agendaItems;
  }, [agendaItems, agendaFilter, today, tomorrow]);

  const taskCounts = useMemo(
    () => ({
      all: tasks.length,
      today: tasks.filter((t) => t.date === today).length,
      overdue: tasks.filter((t) => t.date && t.date < today).length,
    }),
    [tasks, today],
  );

  const visibleTasks = useMemo(() => {
    if (taskFilter === "today") return tasks.filter((t) => t.date === today);
    if (taskFilter === "overdue") return tasks.filter((t) => t.date && t.date < today);
    return tasks;
  }, [tasks, taskFilter, today]);

  const completeTask = async (taskId: string) => {
    if (!membership) return;
    setTasks((prev) => prev.filter((t) => t.id !== taskId));
    try {
      await queueTaskComplete(membership.office_id, taskId, true);
      showToast("تم تنفيذ وإتمام المهمة ✓");
    } catch {
      load(membership.office_id);
      setError("تعذر تحديث حالة المهمة.");
    }
  };

  const markAppointment = async (appointmentId: string, status: "completed" | "cancelled") => {
    if (!membership) return;
    setAppointments((prev) => prev.map((a) => (a.id === appointmentId ? { ...a, status } : a)));
    try {
      await queueAppointmentStatus(membership.office_id, appointmentId, status);
      showToast(status === "completed" ? "تم إتمام الموعد ✓" : "تم إلغاء الموعد");
    } catch {
      load(membership.office_id);
      setError("تعذر تحديث الموعد.");
    }
  };

  if (loading) {
    return (
      <ScreenContainer className="items-center justify-center">
        <ActivityIndicator color={colors.primary} />
        <Text className="text-sm text-muted mt-3">جارٍ تحميل المواعيد والمهام...</Text>
      </ScreenContainer>
    );
  }

  return (
    <ScreenContainer className="px-5" safeAreaClassName="bg-background">
      <View className="flex-row items-center justify-between mt-5 mb-4" style={{ direction: "rtl" }}>
        <View>
          <Text className="text-2xl font-bold text-foreground">المواعيد والمهام</Text>
          <Text className="text-sm text-muted mt-1">منظم المواعيد والمقابلات وتنفيذ المهام اليومية.</Text>
        </View>
        <Pressable
          onPress={() => (section === "appointments" ? setApptModalOpen(true) : setTaskModalOpen(true))}
          style={({ pressed }) => [{ backgroundColor: colors.primary, borderRadius: 14, padding: 12, opacity: pressed ? 0.8 : 1 }]}
        >
          <IconSymbol name="plus" size={22} color={colors.background} />
        </Pressable>
      </View>

      {/* محوّل منظم المواعيد / المهام */}
      <View className="flex-row mb-3" style={{ gap: 8, direction: "rtl" }}>
        <Pressable
          onPress={() => setSection("appointments")}
          style={{
            flex: 1,
            paddingVertical: 10,
            borderRadius: 12,
            alignItems: "center",
            backgroundColor: section === "appointments" ? colors.primary : colors.surface,
            borderWidth: 1,
            borderColor: section === "appointments" ? colors.primary : colors.border,
          }}
        >
          <Text className="text-xs font-bold" style={{ color: section === "appointments" ? colors.background : colors.foreground }}>
            منظم المواعيد ({agendaItems.length})
          </Text>
        </Pressable>
        <Pressable
          onPress={() => setSection("tasks")}
          style={{
            flex: 1,
            paddingVertical: 10,
            borderRadius: 12,
            alignItems: "center",
            backgroundColor: section === "tasks" ? colors.primary : colors.surface,
            borderWidth: 1,
            borderColor: section === "tasks" ? colors.primary : colors.border,
          }}
        >
          <Text className="text-xs font-bold" style={{ color: section === "tasks" ? colors.background : colors.foreground }}>
            المهام ({tasks.length})
          </Text>
        </Pressable>
      </View>

      <View className="rounded-2xl px-4 py-2.5 mb-3 flex-row items-center justify-between" style={{ backgroundColor: offline.isOnline ? `${colors.success}18` : `${colors.warning}22`, direction: "rtl" }}>
        <Text className="text-xs font-bold" style={{ color: offline.isOnline ? colors.success : colors.warning }}>
          {offline.isOnline ? "متصل" : "غير متصل"}
        </Text>
        <Text className="text-xs text-muted">
          {section === "appointments" ? `${visibleAgenda.length} موعد وجلسة` : `${tasks.length} مهمة مفتوحة`}
        </Text>
      </View>

      {tableMissing && section === "appointments" ? (
        <View className="rounded-2xl p-3 mb-3" style={{ backgroundColor: `${colors.warning}22`, borderWidth: 1, borderColor: `${colors.warning}55`, direction: "rtl" }}>
          <Text className="text-xs font-bold" style={{ color: colors.warning }}>
            جدول المواعيد (office_appointments) غير منشأ في Supabase بعد — نفّذ ملف SQL المرفق لمزامنة المواعيد الشخصية.
          </Text>
        </View>
      ) : null}

      {section === "appointments" ? (
        <View className="flex-row mb-4" style={{ gap: 6, direction: "rtl" }}>
          {([
            ["all", "الكل"],
            ["today", "اليوم"],
            ["tomorrow", "غداً"],
            ["upcoming", "القادمة"],
          ] as const).map(([key, label]) => {
            const active = agendaFilter === key;
            return (
              <Pressable
                key={key}
                onPress={() => setAgendaFilter(key)}
                style={{
                  flex: 1,
                  paddingVertical: 8,
                  borderRadius: 10,
                  alignItems: "center",
                  backgroundColor: active ? colors.foreground : colors.surface,
                  borderWidth: 1,
                  borderColor: active ? colors.foreground : colors.border,
                }}
              >
                <Text className="text-xs font-bold" style={{ color: active ? colors.background : colors.foreground }}>{label}</Text>
              </Pressable>
            );
          })}
        </View>
      ) : (
        <View className="flex-row mb-4" style={{ gap: 8, direction: "rtl" }}>
          {([
            ["all", `الكل (${taskCounts.all})`],
            ["today", `اليوم (${taskCounts.today})`],
            ["overdue", `متأخرة (${taskCounts.overdue})`],
          ] as const).map(([key, label]) => {
            const active = taskFilter === key;
            return (
              <Pressable
                key={key}
                onPress={() => setTaskFilter(key)}
                style={{
                  flex: 1,
                  paddingVertical: 9,
                  borderRadius: 12,
                  alignItems: "center",
                  backgroundColor: active ? colors.foreground : colors.surface,
                  borderWidth: 1,
                  borderColor: active ? colors.foreground : colors.border,
                }}
              >
                <Text className="text-xs font-bold" style={{ color: active ? colors.background : colors.foreground }}>{label}</Text>
              </Pressable>
            );
          })}
        </View>
      )}

      {error ? <Text className="text-xs mb-3" style={{ color: colors.error, textAlign: "right" }}>{error}</Text> : null}

      <ScrollView
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.primary} />}
        contentContainerStyle={{ paddingBottom: 48 }}
      >
        {section === "appointments" ? (
          visibleAgenda.length ? (
            visibleAgenda.map((item) => {
              const badgeLabel = item.kind === "appointment" ? "موعد" : item.kind === "session" ? "جلسة" : "ميعاد قانوني";
              const badgeColor = item.kind === "appointment" ? colors.primary : item.kind === "session" ? colors.success : colors.warning;
              const waUrl = item.phone ? buildWhatsAppUrl(item.phone, `تحية طيبة، تذكير بموعدنا (${item.title}) بتاريخ ${item.date}${item.time ? ` الساعة ${item.time}` : ""}.`) : null;
              return (
                <View key={item.key} className="rounded-2xl p-4 mb-3" style={{ backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, direction: "rtl" }}>
                  <View className="flex-row items-center justify-between mb-1">
                    <Text className="text-xs font-bold px-2 py-0.5 rounded-md" style={{ backgroundColor: `${badgeColor}20`, color: badgeColor }}>
                      {badgeLabel}
                    </Text>
                    <Text className="text-xs text-muted">
                      {item.date === today ? "اليوم" : item.date === tomorrow ? "غداً" : formatArabicDate(item.date)}
                      {item.time ? ` · ${item.time}` : ""}
                    </Text>
                  </View>
                  <Text className="text-base font-bold text-foreground mt-1">{item.title}</Text>
                  <Text className="text-xs text-muted mt-1">{item.subtitle}</Text>

                  {(item.appointmentId || waUrl) ? (
                    <View className="flex-row mt-3" style={{ gap: 8 }}>
                      {item.appointmentId ? (
                        <>
                          <Pressable
                            onPress={() => markAppointment(item.appointmentId!, "completed")}
                            style={{ flex: 1, backgroundColor: `${colors.success}18`, borderWidth: 1, borderColor: `${colors.success}55`, borderRadius: 10, paddingVertical: 8, alignItems: "center" }}
                          >
                            <Text className="text-xs font-bold" style={{ color: colors.success }}>تم الموعد</Text>
                          </Pressable>
                          <Pressable
                            onPress={() => markAppointment(item.appointmentId!, "cancelled")}
                            style={{ paddingHorizontal: 12, backgroundColor: colors.background, borderWidth: 1, borderColor: colors.border, borderRadius: 10, paddingVertical: 8, alignItems: "center" }}
                          >
                            <Text className="text-xs font-bold text-muted">إلغاء</Text>
                          </Pressable>
                        </>
                      ) : null}
                      {waUrl ? (
                        <Pressable
                          onPress={() => Linking.openURL(waUrl)}
                          style={{ paddingHorizontal: 12, backgroundColor: "#16A34A", borderRadius: 10, paddingVertical: 8, alignItems: "center", flexDirection: "row", gap: 4 }}
                        >
                          <IconSymbol name="message.fill" size={14} color="#fff" />
                          <Text className="text-xs font-bold" style={{ color: "#fff" }}>واتساب</Text>
                        </Pressable>
                      ) : null}
                    </View>
                  ) : null}
                </View>
              );
            })
          ) : (
            <View className="rounded-3xl p-8 items-center" style={{ backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border }}>
              <IconSymbol name="calendar" size={36} color={colors.primary} />
              <Text className="text-sm text-muted mt-3">لا توجد مواعيد مسجلة في هذا التصنيف.</Text>
            </View>
          )
        ) : visibleTasks.length ? (
          visibleTasks.map((task) => {
            const overdue = Boolean(task.date && task.date < today);
            return (
              <View key={task.id} className="rounded-2xl p-4 mb-3 flex-row items-center" style={{ backgroundColor: colors.surface, borderWidth: 1, borderColor: overdue ? `${colors.error}66` : colors.border, direction: "rtl" }}>
                <Pressable
                  onPress={() => completeTask(task.id)}
                  className="w-10 h-10 rounded-xl items-center justify-center ml-3"
                  style={{ backgroundColor: `${colors.success}18`, borderWidth: 1, borderColor: `${colors.success}55` }}
                >
                  <IconSymbol name="checkmark.circle.fill" size={22} color={colors.success} />
                </Pressable>
                <View className="flex-1">
                  <Text className="text-sm font-bold text-foreground">{task.description}</Text>
                  <Text className="text-xs mt-1" style={{ color: overdue ? colors.error : colors.muted }}>
                    الاستحقاق: {task.date}
                    {overdue ? " · متأخرة" : ""}
                  </Text>
                </View>
              </View>
            );
          })
        ) : (
          <View className="rounded-3xl p-8 items-center" style={{ backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border }}>
            <IconSymbol name="checklist" size={36} color={colors.primary} />
            <Text className="text-sm text-muted mt-3">لا توجد مهام في هذا التصنيف.</Text>
          </View>
        )}
      </ScrollView>

      {toast ? (
        <View style={{ position: "absolute", bottom: 18, left: 20, right: 20, backgroundColor: colors.success, borderRadius: 14, paddingVertical: 12, paddingHorizontal: 16, alignItems: "center" }}>
          <Text className="text-sm font-bold" style={{ color: "#fff" }}>{toast}</Text>
        </View>
      ) : null}

      {membership ? (
        <>
          <TaskModal
            visible={taskModalOpen}
            onClose={() => setTaskModalOpen(false)}
            officeId={membership.office_id}
            onSaved={() => {
              setTaskModalOpen(false);
              load(membership.office_id);
              showToast("تم حفظ المهمة بنجاح ✓");
            }}
          />
          <AppointmentModal
            visible={apptModalOpen}
            onClose={() => setApptModalOpen(false)}
            officeId={membership.office_id}
            onSaved={() => {
              setApptModalOpen(false);
              load(membership.office_id);
              showToast("تم حفظ الموعد بنجاح ✓");
            }}
          />
        </>
      ) : null}
    </ScreenContainer>
  );
}

function TaskModal({ visible, onClose, officeId, onSaved }: { visible: boolean; onClose: () => void; officeId: string; onSaved: () => void }) {
  const colors = useColors();
  const [description, setDescription] = useState("");
  const [date, setDate] = useState(todayKey());
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (visible) {
      setDescription("");
      setDate(todayKey());
      setError("");
    }
  }, [visible]);

  const submit = async () => {
    if (!description.trim()) return setError("أدخل وصف المهمة.");
    setSaving(true);
    setError("");
    try {
      await queueTask(officeId, { description: description.trim(), date });
      onSaved();
    } catch (e) {
      setError(e instanceof Error ? e.message : "تعذر حفظ المهمة.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1, backgroundColor: "#0009", justifyContent: "flex-end" }}>
        <View style={{ maxHeight: "92%", backgroundColor: colors.background, borderTopLeftRadius: 28, borderTopRightRadius: 28, padding: 20, direction: "rtl" }}>
          <View className="flex-row items-center justify-between mb-4">
            <Text className="text-xl font-bold text-foreground">مهمة جديدة</Text>
            <Pressable onPress={onClose} style={{ padding: 6 }}>
              <IconSymbol name="xmark" size={22} color={colors.muted} />
            </Pressable>
          </View>
          <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 12 }}>
            <Field label="وصف المهمة *" value={description} onChangeText={setDescription} placeholder="مثال: تسليم ورقة للمحضرين" multiline />
            <DateField label="تاريخ الاستحقاق" value={date} onChange={setDate} />
            {error ? <Text className="text-sm mb-3" style={{ color: colors.error }}>{error}</Text> : null}
          </ScrollView>
          <Pressable onPress={submit} disabled={saving} style={{ backgroundColor: colors.primary, borderRadius: 16, paddingVertical: 15, alignItems: "center", opacity: saving ? 0.6 : 1 }}>
            {saving ? <ActivityIndicator color={colors.background} /> : <Text className="text-base font-bold" style={{ color: colors.background }}>حفظ المهمة</Text>}
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

function AppointmentModal({ visible, onClose, officeId, onSaved }: { visible: boolean; onClose: () => void; officeId: string; onSaved: () => void }) {
  const colors = useColors();
  const [title, setTitle] = useState("");
  const [appointmentDate, setAppointmentDate] = useState(todayKey());
  const [appointmentTime, setAppointmentTime] = useState("");
  const [clientName, setClientName] = useState("");
  const [clientPhone, setClientPhone] = useState("");
  const [location, setLocation] = useState("");
  const [notes, setNotes] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (visible) {
      setTitle("");
      setAppointmentDate(todayKey());
      setAppointmentTime("");
      setClientName("");
      setClientPhone("");
      setLocation("");
      setNotes("");
      setError("");
    }
  }, [visible]);

  const submit = async () => {
    if (!title.trim()) return setError("أدخل عنوان الموعد.");
    setSaving(true);
    setError("");
    try {
      await queueAppointment(officeId, {
        title,
        appointmentDate,
        appointmentTime,
        clientName,
        clientPhone,
        location,
        notes,
      });
      onSaved();
    } catch (e) {
      setError(e instanceof Error ? e.message : "تعذر حفظ الموعد.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1, backgroundColor: "#0009", justifyContent: "flex-end" }}>
        <View style={{ maxHeight: "92%", backgroundColor: colors.background, borderTopLeftRadius: 28, borderTopRightRadius: 28, padding: 20, direction: "rtl" }}>
          <View className="flex-row items-center justify-between mb-4">
            <Text className="text-xl font-bold text-foreground">موعد جديد</Text>
            <Pressable onPress={onClose} style={{ padding: 6 }}>
              <IconSymbol name="xmark" size={22} color={colors.muted} />
            </Pressable>
          </View>
          <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 12 }}>
            <Field label="عنوان الموعد *" value={title} onChangeText={setTitle} placeholder="مثال: مقابلة موكل / اجتماع شهر عقاري" />
            <DateField label="تاريخ الموعد *" value={appointmentDate} onChange={setAppointmentDate} />
            <Field label="الساعة (اختياري)" value={appointmentTime} onChangeText={setAppointmentTime} placeholder="مثال: 18:30 أو 6:30 م" />
            <Field label="اسم العميل / الشخص" value={clientName} onChangeText={setClientName} placeholder="اختياري" />
            <Field label="رقم الهاتف" value={clientPhone} onChangeText={setClientPhone} placeholder="01XXXXXXXXX" keyboardType="numeric" />
            <Field label="المكان" value={location} onChangeText={setLocation} placeholder="مقر المكتب / المحكمة" />
            <Field label="ملاحظات" value={notes} onChangeText={setNotes} placeholder="اختياري" multiline />
            {error ? <Text className="text-sm mb-3" style={{ color: colors.error }}>{error}</Text> : null}
          </ScrollView>
          <Pressable onPress={submit} disabled={saving} style={{ backgroundColor: colors.primary, borderRadius: 16, paddingVertical: 15, alignItems: "center", opacity: saving ? 0.6 : 1 }}>
            {saving ? <ActivityIndicator color={colors.background} /> : <Text className="text-base font-bold" style={{ color: colors.background }}>حفظ الموعد</Text>}
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}
