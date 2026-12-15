import { useEffect, useMemo, useState } from "react";
import { ActivityIndicator, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { DateField, Field, SelectField } from "@/components/form-fields";
import { IconSymbol } from "@/components/ui/icon-symbol";
import { useColors } from "@/hooks/use-colors";
import type { CaseRow } from "@/lib/office-lists";
import { queueNewCase, queueSession } from "@/lib/office-actions";
import { todayKey, tomorrowKey } from "@/lib/office-roll";

const SESSION_STATUSES = ["أول جلسة", "مؤجلة", "حجز للحكم", "مشطوبة", "موقوفة"];

export function RollEntryModal({
  visible,
  onClose,
  officeId,
  initialDate,
  cases,
  onAdded,
}: {
  visible: boolean;
  onClose: () => void;
  officeId: string;
  initialDate: string;
  cases: CaseRow[];
  onAdded: () => void;
}) {
  const colors = useColors();
  const [mode, setMode] = useState<"existing" | "new">("existing");
  const [sessionDate, setSessionDate] = useState(initialDate || todayKey());
  const [caseSearch, setCaseSearch] = useState("");
  const [selectedCase, setSelectedCase] = useState<CaseRow | null>(null);

  // حقول القضية الجديدة
  const [clientName, setClientName] = useState("");
  const [clientPhone, setClientPhone] = useState("");
  const [opponentName, setOpponentName] = useState("");
  const [caseNumber, setCaseNumber] = useState("");
  const [caseYear, setCaseYear] = useState(String(new Date().getFullYear()));
  const [caseSubject, setCaseSubject] = useState("");

  // حقول الجلسة
  const [courtName, setCourtName] = useState("");
  const [circuit, setCircuit] = useState("");
  const [caseStatus, setCaseStatus] = useState("مؤجلة");
  const [requiredAction, setRequiredAction] = useState("");
  const [notes, setNotes] = useState("");

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [addedCount, setAddedCount] = useState(0);
  const [batchMsg, setBatchMsg] = useState("");

  useEffect(() => {
    if (visible) {
      setMode("existing");
      setSessionDate(initialDate || todayKey());
      setCaseSearch("");
      setSelectedCase(null);
      setClientName("");
      setClientPhone("");
      setOpponentName("");
      setCaseNumber("");
      setCaseYear(String(new Date().getFullYear()));
      setCaseSubject("");
      setCourtName("");
      setCircuit("");
      setCaseStatus("مؤجلة");
      setRequiredAction("");
      setNotes("");
      setError("");
      setAddedCount(0);
      setBatchMsg("");
    }
  }, [visible, initialDate]);

  const filteredCases = useMemo(() => {
    const q = caseSearch.trim().toLowerCase();
    return cases
      .filter((c) => `${c.client_name ?? ""} ${c.opponent_name ?? ""} ${c.case_number ?? ""} ${c.case_code ?? ""} ${c.main_file_code ?? ""}`.toLowerCase().includes(q))
      .slice(0, 7);
  }, [cases, caseSearch]);

  const handleChooseCase = (c: CaseRow) => {
    setSelectedCase(c);
    setCaseSearch(`${c.client_name || "بدون اسم"} · ${c.case_number || c.case_code || ""}`);
    if (c.court_name) setCourtName(c.court_name);
    if (c.circuit) setCircuit(c.circuit);
  };

  const resetForNext = () => {
    setSelectedCase(null);
    setCaseSearch("");
    setClientName("");
    setClientPhone("");
    setOpponentName("");
    setCaseNumber("");
    setCaseSubject("");
    setRequiredAction("");
    setNotes("");
    // نبقي التاريخ والمحكمة والدائرة كما هي لتسريع إدخال رول نفس الدائرة
  };

  const handleSave = async (keepOpen: boolean) => {
    if (!sessionDate) return setError("اختر تاريخ الجلسة.");

    let targetCaseId = selectedCase?.id ?? "";
    if (mode === "existing") {
      if (!targetCaseId) return setError("اختر القضية من القائمة أولاً أو انتقل لتبويب «قضية جديدة».");
    } else {
      if (!clientName.trim()) return setError("أدخل اسم العميل.");
    }

    setSaving(true);
    setError("");
    setBatchMsg("");
    try {
      if (mode === "new") {
        const created = await queueNewCase(officeId, {
          clientName,
          clientPhone,
          opponentName,
          caseNumber,
          caseYear,
          courtName,
          circuit,
          caseSubject,
        });
        targetCaseId = created.id;
      }

      await queueSession(officeId, {
        caseId: targetCaseId,
        sessionDate,
        caseStatus,
        requiredAction: requiredAction.trim(),
        courtName: courtName.trim() || null,
        circuit: circuit.trim() || null,
        notes: notes.trim(),
      });

      const nextCount = addedCount + 1;
      setAddedCount(nextCount);
      onAdded();

      if (keepOpen) {
        setBatchMsg(`تمت إضافة الجلسة #${nextCount} للرول ✓ — يمكنك إضافة التالية`);
        resetForNext();
      } else {
        onClose();
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "تعذر إضافة الجلسة للرول.");
    } finally {
      setSaving(false);
    }
  };

  const today = todayKey();
  const tomorrow = tomorrowKey();

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1, backgroundColor: "#0009", justifyContent: "flex-end" }}>
        <View style={{ maxHeight: "94%", backgroundColor: colors.background, borderTopLeftRadius: 28, borderTopRightRadius: 28, padding: 20, direction: "rtl" }}>
          <View className="flex-row items-center justify-between mb-3">
            <View>
              <Text className="text-xl font-bold text-foreground">إدخال في الرول</Text>
              {addedCount > 0 ? (
                <Text className="text-xs font-bold mt-0.5" style={{ color: colors.success }}>تمت إضافة {addedCount} جلسة في هذه الجلسة</Text>
              ) : null}
            </View>
            <Pressable onPress={onClose} style={{ padding: 6 }}>
              <IconSymbol name="xmark" size={22} color={colors.muted} />
            </Pressable>
          </View>

          <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 14 }}>
            <DateField label="تاريخ الرول *" value={sessionDate} onChange={setSessionDate} />
            <View className="flex-row mb-4" style={{ gap: 8 }}>
              {[
                { key: today, label: "اليوم" },
                { key: tomorrow, label: "غداً" },
              ].map((d) => {
                const active = sessionDate === d.key;
                return (
                  <Pressable
                    key={d.key}
                    onPress={() => setSessionDate(d.key)}
                    style={{
                      flex: 1,
                      paddingVertical: 8,
                      borderRadius: 10,
                      alignItems: "center",
                      backgroundColor: active ? colors.primary : colors.surface,
                      borderWidth: 1,
                      borderColor: active ? colors.primary : colors.border,
                    }}
                  >
                    <Text className="text-xs font-bold" style={{ color: active ? colors.background : colors.foreground }}>{d.label}</Text>
                  </Pressable>
                );
              })}
            </View>

            {/* محوّل قضية مسجلة / قضية جديدة */}
            <View className="flex-row mb-4" style={{ gap: 8 }}>
              {([
                ["existing", "قضية مسجلة"],
                ["new", "قضية جديدة"],
              ] as const).map(([key, label]) => {
                const active = mode === key;
                return (
                  <Pressable
                    key={key}
                    onPress={() => { setMode(key); setError(""); }}
                    style={{
                      flex: 1,
                      paddingVertical: 10,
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

            {mode === "existing" ? (
              <View className="mb-4">
                <Text className="text-sm font-bold text-foreground mb-2">ابحث عن القضية *</Text>
                <TextInput
                  value={caseSearch}
                  onChangeText={(t) => {
                    setCaseSearch(t);
                    if (selectedCase) setSelectedCase(null);
                  }}
                  placeholder="اسم العميل أو الخصم أو رقم الدعوى أو الكود..."
                  placeholderTextColor={colors.muted}
                  style={{
                    backgroundColor: colors.surface,
                    borderWidth: 1,
                    borderColor: colors.border,
                    borderRadius: 12,
                    paddingHorizontal: 12,
                    paddingVertical: 11,
                    color: colors.foreground,
                    textAlign: "right",
                    marginBottom: 8,
                  }}
                />
                {filteredCases.map((c) => {
                  const chosen = selectedCase?.id === c.id;
                  return (
                    <Pressable
                      key={c.id}
                      onPress={() => handleChooseCase(c)}
                      style={{
                        padding: 10,
                        borderRadius: 10,
                        marginBottom: 6,
                        backgroundColor: chosen ? `${colors.primary}20` : colors.surface,
                        borderWidth: 1,
                        borderColor: chosen ? colors.primary : colors.border,
                      }}
                    >
                      <Text className="text-xs font-bold text-foreground">{c.client_name || "بدون اسم"}</Text>
                      <Text className="text-xs text-muted mt-0.5">
                        دعوى: {c.case_number || "—"}{c.case_year ? `/${c.case_year}` : ""} · {c.court_name || "محكمة غير مسجلة"}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            ) : (
              <View className="rounded-2xl p-3 mb-4" style={{ backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border }}>
                <Field label="اسم العميل *" value={clientName} onChangeText={setClientName} placeholder="اسم الموكل" />
                <Field label="هاتف العميل" value={clientPhone} onChangeText={setClientPhone} placeholder="01XXXXXXXXX" keyboardType="numeric" />
                <Field label="اسم الخصم" value={opponentName} onChangeText={setOpponentName} placeholder="اختياري" />
                <View className="flex-row" style={{ gap: 8 }}>
                  <View style={{ flex: 2 }}>
                    <Field label="رقم الدعوى" value={caseNumber} onChangeText={setCaseNumber} placeholder="مثال: 1420" keyboardType="numeric" />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Field label="السنة" value={caseYear} onChangeText={setCaseYear} placeholder="2026" keyboardType="numeric" />
                  </View>
                </View>
                <Field label="الموضوع" value={caseSubject} onChangeText={setCaseSubject} placeholder="موضوع الدعوى (اختياري)" />
              </View>
            )}

            <Field label="المحكمة" value={courtName} onChangeText={setCourtName} placeholder="مثال: محكمة شمال القاهرة الابتدائية" />
            <Field label="الدائرة" value={circuit} onChangeText={setCircuit} placeholder="مثال: الدائرة الثالثة مدني" />
            <SelectField label="حالة الجلسة" value={caseStatus} options={SESSION_STATUSES} onChange={setCaseStatus} />
            <Field label="المطلوب في الجلسة" value={requiredAction} onChangeText={setRequiredAction} placeholder="مثال: تقديم حافظة مستندات / إعلان" />
            <Field label="ملاحظات" value={notes} onChangeText={setNotes} placeholder="اختياري" />

            {error ? <Text className="text-sm mb-3" style={{ color: colors.error }}>{error}</Text> : null}
            {batchMsg ? <Text className="text-sm font-bold mb-3" style={{ color: colors.success }}>{batchMsg}</Text> : null}
          </ScrollView>

          <View style={{ gap: 8 }}>
            <Pressable
              onPress={() => handleSave(true)}
              disabled={saving}
              style={{ backgroundColor: colors.primary, borderRadius: 14, paddingVertical: 13, alignItems: "center", opacity: saving ? 0.6 : 1 }}
            >
              {saving ? <ActivityIndicator color={colors.background} /> : <Text className="text-sm font-bold" style={{ color: colors.background }}>حفظ وإضافة جلسة أخرى للرول</Text>}
            </Pressable>
            <Pressable
              onPress={() => handleSave(false)}
              disabled={saving}
              style={{ backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: 14, paddingVertical: 12, alignItems: "center", opacity: saving ? 0.6 : 1 }}
            >
              <Text className="text-sm font-bold text-foreground">حفظ وإغلاق</Text>
            </Pressable>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}
