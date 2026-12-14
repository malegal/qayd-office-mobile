import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, FlatList, Linking, Modal, Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { ScreenContainer } from "@/components/screen-container";
import { IconSymbol } from "@/components/ui/icon-symbol";
import { DateField, Field, SelectField } from "@/components/form-fields";
import { useColors } from "@/hooks/use-colors";
import { useOfflineSync } from "@/hooks/use-offline-sync";
import { getCaseDetails, getCases, type CaseDetails, type CaseRow } from "@/lib/office-lists";
import { getCurrentMembership, type OfficeMembership } from "@/lib/office-data";
import { canViewCaseCount, canViewFinancials } from "@/lib/office-permissions";
import { queueCaseNote, queueSession } from "@/lib/office-actions";
import { buildCaseUpdateWhatsAppMessage, buildSessionWhatsAppMessage, buildWhatsAppUrl } from "@/lib/client-notify";
import { shiftDateKey, todayKey } from "@/lib/office-roll";

export default function CasesScreen() {
  const colors = useColors();
  const [membership, setMembership] = useState<OfficeMembership | null>(null);
  const [cases, setCases] = useState<CaseRow[]>([]);
  const [selected, setSelected] = useState<CaseDetails | null>(null);
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [toast, setToast] = useState("");
  const offline = useOfflineSync(membership?.office_id);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(""), 2800);
  };

  const load = useCallback(async () => {
    if (!membership) return;
    setLoading(true);
    setError("");
    try {
      setCases(await getCases(membership.office_id));
    } catch (e) {
      setError(e instanceof Error ? e.message : "تعذر تحميل القضايا");
    } finally {
      setLoading(false);
    }
  }, [membership]);

  useEffect(() => {
    getCurrentMembership()
      .then(setMembership)
      .catch((e) => setError(e instanceof Error ? e.message : "تعذر معرفة المكتب"));
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const open = async (item: CaseRow) => {
    if (!membership) return;
    try {
      setError("");
      setSelected(await getCaseDetails(membership.office_id, item.id, canViewFinancials(membership.role)));
    } catch (e) {
      setError(e instanceof Error ? e.message : "تعذر تحميل تفاصيل القضية");
    }
  };

  const refreshSelected = async () => {
    if (!membership || !selected) return;
    try {
      const updated = await getCaseDetails(membership.office_id, selected.case.id, canViewFinancials(membership.role));
      setSelected(updated);
      load();
    } catch {
      // ignore
    }
  };

  const q = query.trim().toLowerCase();
  const visibleCases = cases.filter((item) => {
    if (!q) return true;
    const value = `${item.case_code ?? ""} ${item.main_file_code ?? ""} ${item.case_number ?? ""} ${item.case_year ?? ""} ${item.client_name ?? ""} ${item.opponent_name ?? ""} ${item.client_phone ?? ""} ${item.court_name ?? ""} ${item.case_subject ?? ""}`.toLowerCase();
    return value.includes(q);
  });

  if (loading && !cases.length) {
    return (
      <ScreenContainer className="items-center justify-center">
        <ActivityIndicator color={colors.primary} />
        <Text className="text-sm text-muted mt-3">جاري تحميل القضايا...</Text>
      </ScreenContainer>
    );
  }

  return (
    <ScreenContainer className="px-5" safeAreaClassName="bg-background">
      <View className="mt-5 mb-4" style={{ direction: "rtl" }}>
        <Text className="text-2xl font-bold text-foreground">القضايا والملفات</Text>
        <Text className="text-sm text-muted mt-1">ابحث بالاسم أو رقم الدعوى أو الكود لمتابعة الملف وتحديثه.</Text>
      </View>

      <View className="rounded-2xl px-4 py-3 mb-4 flex-row items-center justify-between" style={{ backgroundColor: offline.isOnline ? `${colors.success}18` : `${colors.warning}22`, direction: "rtl" }}>
        <Text className="text-xs font-bold" style={{ color: offline.isOnline ? colors.success : colors.warning }}>
          {offline.isOnline ? "متصل" : "غير متصل"}
        </Text>
        {canViewCaseCount(membership?.role) ? (
          <Text className="text-xs text-muted">{visibleCases.length} / {cases.length} قضية</Text>
        ) : (
          <Text className="text-xs text-muted">بحث ومتابعة العمل</Text>
        )}
      </View>

      {error ? <Text className="text-xs mb-3" style={{ color: colors.error, textAlign: "right" }}>{error}</Text> : null}

      {selected && membership ? (
        <CaseDetailsCard
          details={selected}
          officeId={membership.office_id}
          colors={colors}
          showFinance={canViewFinancials(membership.role)}
          onClose={() => setSelected(null)}
          onUpdated={(msg) => {
            refreshSelected();
            showToast(msg);
          }}
        />
      ) : (
        <>
          <View className="flex-row items-center mb-3" style={{ backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: 14, paddingHorizontal: 12, direction: "rtl" }}>
            <IconSymbol name="magnifyingglass" size={20} color={colors.muted} />
            <TextInput
              value={query}
              onChangeText={setQuery}
              placeholder="اسم العميل أو الخصم أو رقم الدعوى أو كود الملف..."
              placeholderTextColor={colors.muted}
              style={{ flex: 1, paddingHorizontal: 10, paddingVertical: 12, color: colors.foreground, textAlign: "right" }}
            />
            {query ? (
              <Pressable onPress={() => setQuery("")} style={{ padding: 4 }}>
                <IconSymbol name="xmark" size={18} color={colors.muted} />
              </Pressable>
            ) : null}
          </View>

          <FlatList
            data={visibleCases}
            keyExtractor={(item) => item.id}
            contentContainerStyle={{ paddingBottom: 30 }}
            renderItem={({ item }) => (
              <Pressable
                onPress={() => open(item)}
                style={({ pressed }) => [{ backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: 16, padding: 16, marginBottom: 12, opacity: pressed ? 0.7 : 1, direction: "rtl" }]}
              >
                <View className="flex-row items-center justify-between">
                  <Text className="text-base font-bold text-foreground">{item.client_name || "بدون اسم عميل"}</Text>
                  <Text className="text-xs font-bold px-2 py-1 rounded-lg" style={{ backgroundColor: `${colors.primary}18`, color: colors.primary }}>
                    {item.main_file_code || item.case_code || "ملف"}
                  </Text>
                </View>
                <Text className="text-xs text-muted mt-2">
                  {item.case_number ? `دعوى رقم: ${item.case_number}${item.case_year ? ` / ${item.case_year}` : ""}` : "بدون رقم دعوى"}
                  {item.court_name ? ` · ${item.court_name}` : ""}
                </Text>
                <Text className="text-xs text-muted mt-1">
                  {item.opponent_name ? `الخصم: ${item.opponent_name}` : item.case_subject || "بدون وصف"}
                </Text>
              </Pressable>
            )}
            ListEmptyComponent={<Text className="text-sm text-muted text-center py-8">لا توجد قضايا مطابقة.</Text>}
          />
        </>
      )}

      {toast ? (
        <View style={{ position: "absolute", bottom: 18, left: 20, right: 20, backgroundColor: colors.success, borderRadius: 14, paddingVertical: 12, paddingHorizontal: 16, alignItems: "center" }}>
          <Text className="text-sm font-bold" style={{ color: "#fff" }}>{toast}</Text>
        </View>
      ) : null}
    </ScreenContainer>
  );
}

function CaseDetailsCard({
  details,
  officeId,
  colors,
  showFinance,
  onClose,
  onUpdated,
}: {
  details: CaseDetails;
  officeId: string;
  colors: ReturnType<typeof useColors>;
  showFinance: boolean;
  onClose: () => void;
  onUpdated: (msg: string) => void;
}) {
  const c = details.case;
  const [noteText, setNoteText] = useState("");
  const [localNotes, setLocalNotes] = useState(c.notes || "");
  const [savingNote, setSavingNote] = useState(false);
  const [sessionModalOpen, setSessionModalOpen] = useState(false);
  const [nextSessionDate, setNextSessionDate] = useState(shiftDateKey(todayKey(), 30));
  const [sessionStatus, setSessionStatus] = useState("مؤجلة");
  const [sessionDecision, setSessionDecision] = useState("");
  const [sessionAction, setSessionAction] = useState("");
  const [savingSession, setSavingSession] = useState(false);

  useEffect(() => {
    setLocalNotes(c.notes || "");
  }, [c.id, c.notes]);

  const fileCode = c.main_file_code || c.case_code;
  const caseNumberFull = c.case_number ? `${c.case_number}${c.case_year ? `/${c.case_year}` : ""}` : null;
  const latestSession = details.sessions.slice().sort((a, b) => b.session_date.localeCompare(a.session_date))[0];

  const handleSaveNote = async (alsoWhatsApp: boolean) => {
    if (!noteText.trim()) return;
    setSavingNote(true);
    try {
      const updated = await queueCaseNote(officeId, {
        caseId: c.id,
        legalFileId: c.legal_file_id,
        note: noteText.trim(),
        existingCaseNotes: localNotes,
      });
      setLocalNotes(updated);
      const sentText = noteText.trim();
      setNoteText("");
      onUpdated("تم حفظ الملاحظة في الملف ✓");
      if (alsoWhatsApp && c.client_phone) {
        const msg = buildCaseUpdateWhatsAppMessage({
          clientName: c.client_name,
          fileCode,
          caseNumber: caseNumberFull,
          updateText: sentText,
        });
        const url = buildWhatsAppUrl(c.client_phone, msg);
        if (url) Linking.openURL(url);
      }
    } finally {
      setSavingNote(false);
    }
  };

  const handleNotifyLatestSession = () => {
    const msg = buildSessionWhatsAppMessage({
      clientName: c.client_name,
      fileCode,
      caseNumber: caseNumberFull,
      courtName: c.court_name,
      decision: latestSession?.decision,
      nextDate: latestSession?.session_date,
      requiredAction: latestSession?.required_action,
    });
    const url = buildWhatsAppUrl(c.client_phone, msg);
    if (url) Linking.openURL(url);
  };

  const handleAddSession = async () => {
    if (!nextSessionDate) return;
    setSavingSession(true);
    try {
      await queueSession(officeId, {
        caseId: c.id,
        sessionDate: nextSessionDate,
        caseStatus: sessionStatus,
        decision: sessionDecision.trim(),
        requiredAction: sessionAction.trim(),
        courtName: c.court_name,
        circuit: c.circuit,
      });
      setSessionModalOpen(false);
      setSessionDecision("");
      setSessionAction("");
      onUpdated("تمت إضافة / ترحيل الجلسة ✓");
    } finally {
      setSavingSession(false);
    }
  };

  return (
    <>
      <FlatList
        data={details.sessions}
        keyExtractor={(item) => item.id}
        contentContainerStyle={{ paddingBottom: 40 }}
        ListHeaderComponent={
          <View style={{ direction: "rtl" }}>
            <Pressable onPress={onClose} style={{ alignSelf: "flex-start", paddingVertical: 8, flexDirection: "row", alignItems: "center", gap: 4 }}>
              <IconSymbol name="chevron.right" size={18} color={colors.primary} />
              <Text style={{ color: colors.primary, fontWeight: "700" }}>العودة للقضايا</Text>
            </Pressable>

            <View className="rounded-2xl p-4 mt-2 mb-4" style={{ backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border }}>
              <View className="flex-row items-center justify-between">
                <Text className="text-xl font-bold text-foreground flex-1">{c.client_name || "بدون اسم عميل"}</Text>
                <Text className="text-xs font-bold px-2 py-1 rounded-lg" style={{ backgroundColor: `${colors.primary}20`, color: colors.primary }}>
                  {fileCode || c.id.slice(0, 8)}
                </Text>
              </View>
              {caseNumberFull ? <Text className="text-sm text-muted mt-1">رقم الدعوى: {caseNumberFull}</Text> : null}
              <Text className="text-xs text-muted mt-1">{c.court_name || "محكمة غير مسجلة"}{c.circuit ? ` · ${c.circuit}` : ""}</Text>
              {c.case_subject ? <Text className="text-xs text-muted mt-1">الموضوع: {c.case_subject}</Text> : null}

              <View className="flex-row mt-4" style={{ gap: 8 }}>
                {c.client_phone ? (
                  <>
                    <Pressable
                      onPress={() => Linking.openURL(`tel:${c.client_phone}`)}
                      style={{ flex: 1, backgroundColor: colors.background, borderWidth: 1, borderColor: colors.border, borderRadius: 12, paddingVertical: 10, alignItems: "center", flexDirection: "row", justifyContent: "center", gap: 6 }}
                    >
                      <IconSymbol name="phone.fill" size={16} color={colors.primary} />
                      <Text className="text-xs font-bold text-foreground">اتصال</Text>
                    </Pressable>
                    <Pressable
                      onPress={handleNotifyLatestSession}
                      style={{ flex: 2, backgroundColor: "#16A34A", borderRadius: 12, paddingVertical: 10, alignItems: "center", flexDirection: "row", justifyContent: "center", gap: 6 }}
                    >
                      <IconSymbol name="message.fill" size={16} color="#fff" />
                      <Text className="text-xs font-bold" style={{ color: "#fff" }}>تنبيه العميل بآخر تحديث</Text>
                    </Pressable>
                  </>
                ) : (
                  <Text className="text-xs text-muted">لا يوجد رقم هاتف مسجل للعميل</Text>
                )}
              </View>
            </View>

            <View className="rounded-2xl p-4 mb-4" style={{ backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border }}>
              <Text className="text-sm font-bold text-foreground">الخصم: {c.opponent_name || "غير مسجل"}</Text>
              {c.opponent_phone ? <Text className="text-xs text-muted mt-1">هاتف الخصم: {c.opponent_phone}</Text> : null}
              {showFinance ? (
                <View className="mt-3 pt-3" style={{ borderTopWidth: 1, borderTopColor: colors.border }}>
                  <Text className="text-sm font-bold text-foreground">الحساب المالي</Text>
                  <Text className="text-xs text-muted mt-1">الأتعاب: {details.fees?.total ?? 0} · المدفوع: {details.totals.paid} · المتبقي: {details.totals.remaining}</Text>
                  <Text className="text-xs text-muted mt-1">المقبوضات: {details.totals.income} · المصروفات: {details.totals.expenses} · الصافي: {details.totals.net}</Text>
                </View>
              ) : null}
            </View>

            {/* إضافة ملاحظة للملف */}
            <View className="rounded-2xl p-4 mb-4" style={{ backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border }}>
              <View className="flex-row items-center mb-2">
                <IconSymbol name="note.text" size={18} color={colors.primary} />
                <Text className="text-base font-bold text-foreground mr-2">ملاحظات الملف والتحديثات</Text>
              </View>
              {localNotes ? (
                <View className="rounded-xl p-3 mb-3" style={{ backgroundColor: colors.background, borderWidth: 1, borderColor: colors.border }}>
                  <Text className="text-xs text-foreground leading-5">{localNotes}</Text>
                </View>
              ) : (
                <Text className="text-xs text-muted mb-3">لا توجد ملاحظات مسجلة على الملف بعد.</Text>
              )}
              <TextInput
                value={noteText}
                onChangeText={setNoteText}
                placeholder="أضف ملاحظة للملف أو تحديثاً للعميل..."
                placeholderTextColor={colors.muted}
                multiline
                style={{
                  backgroundColor: colors.background,
                  borderWidth: 1,
                  borderColor: colors.border,
                  borderRadius: 12,
                  padding: 12,
                  minHeight: 72,
                  color: colors.foreground,
                  textAlign: "right",
                  marginBottom: 10,
                }}
              />
              <View className="flex-row" style={{ gap: 8 }}>
                <Pressable
                  onPress={() => handleSaveNote(false)}
                  disabled={savingNote || !noteText.trim()}
                  style={{ flex: 1, backgroundColor: colors.primary, borderRadius: 12, paddingVertical: 11, alignItems: "center", opacity: savingNote || !noteText.trim() ? 0.5 : 1 }}
                >
                  <Text className="text-xs font-bold" style={{ color: colors.background }}>حفظ الملاحظة</Text>
                </Pressable>
                {c.client_phone ? (
                  <Pressable
                    onPress={() => handleSaveNote(true)}
                    disabled={savingNote || !noteText.trim()}
                    style={{ flex: 1, backgroundColor: "#16A34A", borderRadius: 12, paddingVertical: 11, alignItems: "center", opacity: savingNote || !noteText.trim() ? 0.5 : 1 }}
                  >
                    <Text className="text-xs font-bold" style={{ color: "#fff" }}>حفظ + تنبيه واتساب</Text>
                  </Pressable>
                ) : null}
              </View>
            </View>

            <View className="flex-row items-center justify-between mb-3">
              <Text className="text-base font-bold text-foreground">الجلسات ({details.sessions.length})</Text>
              <Pressable
                onPress={() => setSessionModalOpen(true)}
                style={{ backgroundColor: colors.primary, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 7, flexDirection: "row", alignItems: "center", gap: 4 }}
              >
                <IconSymbol name="plus" size={16} color={colors.background} />
                <Text className="text-xs font-bold" style={{ color: colors.background }}>ترحيل / إضافة جلسة</Text>
              </Pressable>
            </View>
          </View>
        }
        renderItem={({ item }) => (
          <View style={{ backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: 14, padding: 13, marginBottom: 9, direction: "rtl" }}>
            <Text className="text-sm font-bold text-foreground">{item.session_date}</Text>
            <Text className="text-xs text-muted mt-1">{item.case_status || "بدون حالة"} {item.decision ? `· ${item.decision}` : ""}</Text>
            {item.required_action ? <Text className="text-xs mt-1" style={{ color: colors.primary }}>المطلوب: {item.required_action}</Text> : null}
          </View>
        )}
        ListEmptyComponent={<Text className="text-sm text-muted text-center py-5">لا توجد جلسات مسجلة.</Text>}
      />

      <Modal visible={sessionModalOpen} transparent animationType="slide" onRequestClose={() => setSessionModalOpen(false)}>
        <View style={{ flex: 1, backgroundColor: "#0009", justifyContent: "flex-end" }}>
          <View style={{ maxHeight: "90%", backgroundColor: colors.background, borderTopLeftRadius: 28, borderTopRightRadius: 28, padding: 20, direction: "rtl" }}>
            <View className="flex-row items-center justify-between mb-4">
              <Text className="text-xl font-bold text-foreground">إضافة / ترحيل جلسة</Text>
              <Pressable onPress={() => setSessionModalOpen(false)} style={{ padding: 6 }}>
                <IconSymbol name="xmark" size={22} color={colors.muted} />
              </Pressable>
            </View>
            <ScrollView showsVerticalScrollIndicator={false}>
              <DateField label="تاريخ الجلسة *" value={nextSessionDate} onChange={setNextSessionDate} />
              <SelectField label="الحالة" value={sessionStatus} options={["مؤجلة", "أول جلسة", "حكم", "حجز للحكم", "مشطوبة", "موقوفة"]} onChange={setSessionStatus} />
              <Field label="القرار / السبب" value={sessionDecision} onChangeText={setSessionDecision} placeholder="اختياري" />
              <Field label="المطلوب في الجلسة" value={sessionAction} onChangeText={setSessionAction} placeholder="اختياري" />
            </ScrollView>
            <Pressable
              onPress={handleAddSession}
              disabled={savingSession}
              style={{ backgroundColor: colors.primary, borderRadius: 16, paddingVertical: 15, alignItems: "center", opacity: savingSession ? 0.6 : 1 }}
            >
              {savingSession ? <ActivityIndicator color={colors.background} /> : <Text className="text-base font-bold" style={{ color: colors.background }}>حفظ الجلسة</Text>}
            </Pressable>
          </View>
        </View>
      </Modal>
    </>
  );
}
